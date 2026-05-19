"""
Bluebook Citation Generator — Flask Backend
Run:  py app.py
Open: http://localhost:5000
"""

from flask import Flask, jsonify, request, render_template
import sqlite3, os, re, hashlib, json
from datetime import datetime
from urllib.request import urlopen, Request
from urllib.error import URLError
from html.parser import HTMLParser

app = Flask(__name__)
DB_PATH = os.path.join(os.path.dirname(__file__), "citations.db")


# ── Database ─────────────────────────────────────────────────────────────────

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    return conn

def init_db():
    with get_db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS citation (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                source_type TEXT NOT NULL,
                fields_json TEXT NOT NULL,
                citation    TEXT NOT NULL,
                plain_text  TEXT NOT NULL,
                note        TEXT,
                created_at  TEXT DEFAULT (datetime('now','localtime'))
            )
        """)

init_db()

@app.context_processor
def inject_year():
    return {"now": datetime.now().year}


# ── Pages ────────────────────────────────────────────────────────────────────

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/history")
def history_page():
    return render_template("history.html")


# ── URL Fetch ────────────────────────────────────────────────────────────────

class MetaExtractor(HTMLParser):
    """Lightweight HTML parser to pull <meta> and <title> tags."""
    def __init__(self):
        super().__init__()
        self.meta = {}
        self.title = ""
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        if tag == "title":
            self._in_title = True
        if tag == "meta":
            d = dict(attrs)
            key = d.get("property") or d.get("name", "")
            val = d.get("content", "")
            if key and val:
                self.meta[key.lower()] = val

    def handle_data(self, data):
        if self._in_title:
            self.title += data

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False


@app.route("/api/fetch-url", methods=["POST"])
def fetch_url():
    """Fetch a URL server-side and extract metadata for citation fields."""
    data = request.get_json(force=True)
    url = (data.get("url") or "").strip()
    if not url:
        return jsonify({"error": "URL is required"}), 400

    try:
        req = Request(url, headers={"User-Agent": "Mozilla/5.0 (BluebookCitationBot)"})
        with urlopen(req, timeout=10) as resp:
            raw = resp.read(200_000)
            html = raw.decode("utf-8", errors="replace")
    except Exception as e:
        return jsonify({"error": f"Could not fetch URL: {e}"}), 502

    p = MetaExtractor()
    try:
        p.feed(html)
    except Exception:
        pass

    def meta(*keys):
        for k in keys:
            v = p.meta.get(k, "")
            if v:
                return v
        return ""

    title  = meta("og:title", "twitter:title", "title") or p.title.strip()
    author = meta("author", "article:author", "og:article:author", "twitter:creator")
    site   = meta("og:site_name", "publisher", "application-name")
    pubdate = meta("article:published_time", "date", "pubdate", "og:updated_time")

    # Normalize date to YYYY-MM-DD
    pub_iso = ""
    if pubdate:
        try:
            from dateutil.parser import parse as dparse
            pub_iso = dparse(pubdate).strftime("%Y-%m-%d")
        except Exception:
            m = re.search(r"\d{4}-\d{2}-\d{2}", pubdate)
            if m:
                pub_iso = m.group(0)

    if not title:
        return jsonify({"error": "Page loaded but no metadata found"}), 422

    return jsonify({
        "title": title,
        "author": author,
        "site": site,
        "pubdate": pub_iso,
        "url": url,
    })


# ── Citation Generation ──────────────────────────────────────────────────────

MONTHS = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "June",
          "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."]

def fmt_date(iso):
    """YYYY-MM-DD → Bluebook 'Mon. DD, YYYY'."""
    if not iso:
        return ""
    try:
        d = datetime.strptime(iso, "%Y-%m-%d")
        return f"{MONTHS[d.month - 1]} {d.day}, {d.year}"
    except ValueError:
        return iso

def invert_name(name):
    """'Last, First' → 'First Last'."""
    if not name:
        return ""
    if "," in name:
        parts = name.split(",", 1)
        return f"{parts[1].strip()} {parts[0].strip()}"
    return name

def esc(s):
    return (s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

def strip_html(html_str):
    """Remove HTML tags for plain-text version."""
    return re.sub(r"<[^>]+>", "", html_str)


def gen_case(f):
    name  = f["caseName"]
    vol   = f["volume"]
    rep   = f["reporter"]
    page  = f["firstPage"]
    pin   = f.get("pinpoint", "")
    court = f.get("court", "")
    year  = f["year"]
    pages = f"{page}, {pin}" if pin else page
    paren = f"({court} {year})" if court else f"({year})"
    cit = f"<em>{esc(name)}</em>, {esc(vol)} {esc(rep)} {esc(pages)} {esc(paren)}."
    note = "Bluebook Rule 10 — Court cases."
    return cit, note

def gen_statute(f):
    title = f["title"]
    code  = f["code"]
    sec   = f["section"]
    pub   = f.get("publisher", "")
    year  = f["year"]
    paren = f"({pub} {year})" if pub else f"({year})"
    cit = f"{esc(title)} {esc(code)} \u00a7 {esc(sec)} {esc(paren)}."
    note = "Bluebook Rule 12 — Statutes."
    return cit, note

def gen_regulation(f):
    vol  = f["volume"]
    code = f.get("code", "C.F.R.")
    sec  = f["section"]
    year = f["year"]
    cit = f"{esc(vol)} {esc(code)} \u00a7 {esc(sec)} ({esc(year)})."
    note = "Bluebook Rule 14 — Code of Federal Regulations."
    return cit, note

def gen_constitution(f):
    con = f.get("abbreviation", "U.S. Const.")
    parts = [con]
    if f.get("article"):     parts.append(f["article"])
    if f.get("section"):     parts.append(f["section"])
    if f.get("clause"):      parts.append(f["clause"])
    cit = esc(", ".join(parts)) + "."
    note = "Bluebook Rule 11 — Constitutional provisions."
    return cit, note

def gen_book(f):
    author = f.get("author", "")
    editor = f.get("editor", "")
    title  = f["title"]
    page   = f.get("page", "")
    ed     = f.get("edition", "")
    year   = f["year"]

    if editor:
        paren = f"{esc(invert_name(editor))} ed., {esc(year)}"
    elif ed:
        paren = f"{esc(ed)} {esc(year)}"
    else:
        paren = esc(year)

    page_part = f" {esc(page)}" if page else ""

    if not author and editor:
        cit = f"<em>{esc(title)}</em>{page_part} ({paren})."
        note = "Bluebook Rule 15 — Books/treatises (editor, no named author)."
        return cit, note

    if not author:
        raise ValueError("Author is required (or provide an Editor).")

    cit = f"{esc(invert_name(author))}, <em>{esc(title)}</em>{page_part} ({paren})."
    note = "Bluebook Rule 15 — Books and treatises."
    return cit, note

def gen_journal(f):
    author  = f["author"]
    title   = f["title"]
    vol     = f["volume"]
    journal = f["journal"]
    page    = f["firstPage"]
    pin     = f.get("pinpoint", "")
    year    = f["year"]
    pages = f"{page}, {pin}" if pin else page
    cit = f"{esc(invert_name(author))}, <em>{esc(title)}</em>, {esc(vol)} {esc(journal)} {esc(pages)} ({esc(year)})."
    note = "Bluebook Rule 16 — Journal articles."
    return cit, note

def gen_newspaper(f):
    author = f.get("author", "")
    title  = f["title"]
    paper  = f["newspaper"]
    date   = f["date"]
    page   = f.get("page", "")
    parts = []
    if author: parts.append(f"{esc(invert_name(author))},")
    parts.append(f"<em>{esc(title)}</em>,")
    parts.append(f"{esc(paper)},")
    parts.append(fmt_date(date) + ("," if page else "."))
    if page: parts.append(f"at {esc(page)}.")
    cit = " ".join(parts)
    note = "Bluebook Rule 16.6 — Newspapers."
    return cit, note

def gen_website(f):
    author  = f.get("author", "")
    title   = f["title"]
    site    = f.get("site", "")
    pubdate = f.get("pubdate", "")
    visited = f.get("visited", datetime.now().strftime("%Y-%m-%d"))
    url     = f["url"]

    parts = []
    if author: parts.append(f"{esc(invert_name(author))},")
    parts.append(f"<em>{esc(title)}</em>,")

    if pubdate:
        site_str = f"{esc(site)} ({fmt_date(pubdate)})" if site else f"({fmt_date(pubdate)})"
        parts.append(f"{site_str},")
        parts.append(f"{esc(url)}.")
    else:
        if site: parts.append(f"{esc(site)},")
        parts.append(esc(url))
        parts.append(f"(last visited {fmt_date(visited)}).")

    cit = " ".join(parts)
    note = "Bluebook Rule 18 — Internet sources."
    return cit, note


GENERATORS = {
    "case": gen_case,
    "statute": gen_statute,
    "regulation": gen_regulation,
    "constitution": gen_constitution,
    "book": gen_book,
    "journal": gen_journal,
    "newspaper": gen_newspaper,
    "website": gen_website,
}


@app.route("/api/generate", methods=["POST"])
def generate():
    """Generate a Bluebook citation and optionally save it."""
    data = request.get_json(force=True)
    source_type = data.get("type", "")
    fields = data.get("fields", {})
    save = data.get("save", False)

    gen = GENERATORS.get(source_type)
    if not gen:
        return jsonify({"error": f"Unknown source type: {source_type}"}), 400

    try:
        cit_html, note = gen(fields)
    except (KeyError, ValueError) as e:
        return jsonify({"error": str(e)}), 400

    plain = strip_html(cit_html)

    result = {"citation": cit_html, "plain": plain, "note": note}

    if save:
        with get_db() as conn:
            cur = conn.execute(
                "INSERT INTO citation (source_type, fields_json, citation, plain_text, note) VALUES (?, ?, ?, ?, ?)",
                (source_type, json.dumps(fields), cit_html, plain, note),
            )
            result["id"] = cur.lastrowid

    return jsonify(result)


# ── Citation History ─────────────────────────────────────────────────────────

@app.route("/api/citations", methods=["GET"])
def list_citations():
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, source_type, citation, plain_text, note, created_at FROM citation ORDER BY created_at DESC"
        ).fetchall()
    return jsonify([dict(r) for r in rows])

@app.route("/api/citations/<int:cid>", methods=["DELETE"])
def delete_citation(cid):
    with get_db() as conn:
        conn.execute("DELETE FROM citation WHERE id = ?", (cid,))
    return jsonify({"success": True})

@app.route("/api/citations/clear", methods=["POST"])
def clear_citations():
    with get_db() as conn:
        conn.execute("DELETE FROM citation")
    return jsonify({"success": True})


# ── Entry point ──────────────────────────────────────────────────────────────

if __name__ == "__main__":
    print("\n  Bluebook Citation Generator")
    print("  http://localhost:5000\n")
    app.run(debug=True, port=5000)
