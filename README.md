# Bluebook Citation Generator

A web application for generating, converting, and saving **Bluebook v21** legal citations. It supports 8 source types, 3 input modes (URL fetch, manual builder, format converter), and a citation history backed by SQLite.

## What it does

Three modes of operation:

**Generate from URL** — paste a URL and the server fetches the page, extracts metadata (title, author, site name, publication date) from meta tags, and pre-fills a form. Review and edit the fields, then generate a Bluebook Rule 18 website citation.

**Manual Builder** — select one of 8 source types and fill in the fields. The backend applies Bluebook formatting rules and returns the citation with a rule reference note.

Supported source types:

| Source | Rule | Example format |
|---|---|---|
| Court Case | Rule 10 | `Party v. Party, Vol. Rep. Page (Court Year).` |
| Statute | Rule 12 | `Title Code § Section (Publisher Year).` |
| Regulation | Rule 14 | `Vol. C.F.R. § Section (Year).` |
| Constitution | Rule 11 | `U.S. Const. art. I, § 8, cl. 3.` |
| Book / Treatise | Rule 15 | `Author, Title Page (Edition Year).` |
| Journal Article | Rule 16 | `Author, Title, Vol. Journal Page (Year).` |
| Newspaper | Rule 16.6 | `Author, Title, Paper, Date, at Page.` |
| Website | Rule 18 | `Author, Title, Site (Date), URL.` |

**Convert Format** — paste an existing citation in MLA 9th, APA 7th, or Chicago 17th format and the app converts it to Bluebook. Supports books, journal articles, and websites. Conversion runs client-side with regex parsing. An optional source-type hint improves accuracy.

All generated citations can be saved to a local history, copied as formatted text or plain text, and deleted individually or in bulk.

## Project structure

```
app.py                Flask backend (URL fetch, citation generation,
                      history CRUD, page routes)
requirements.txt      Python dependencies (Flask, python-dateutil)
citations.db          SQLite database (auto-created on first run)
templates/
  base.html           Shared layout (header, nav, footer)
  index.html          Main generator page (URL, Manual, Convert panels)
  history.html        Citation history page
static/
  style.css           Dark theme stylesheet
  app.js              Client-side logic (mode switching, API calls,
                      format conversion parsers, clipboard)
index.html            Original single-file version (standalone backup)
```

## Requirements

- Python 3.10+
- Flask, python-dateutil (listed in `requirements.txt`)

## Run it

1. Install dependencies:

   ```bash
   py -m pip install -r requirements.txt
   ```

2. Run the app:

   ```bash
   py app.py
   ```

3. Open <http://localhost:5000> in your browser.

The SQLite database (`citations.db`) is created automatically on first run. No external database server is needed.

## API endpoints

**Pages**

- `GET /` — main generator page
- `GET /history` — citation history page

**URL fetch**

- `POST /api/fetch-url` — body `{ "url": "https://..." }`, returns `{ title, author, site, pubdate, url }`

**Citation generation**

- `POST /api/generate` — body `{ "type": "case", "fields": { ... }, "save": true }`, returns `{ citation (HTML), plain (text), note, id }`

Field keys per source type:

```
case          caseName, volume, reporter, firstPage, pinpoint, court, year
statute       title, code, section, publisher, year
regulation    volume, code, section, year
constitution  abbreviation, article, section, clause
book          author, editor, title, page, edition, year
journal       author, title, volume, journal, firstPage, pinpoint, year
newspaper     author, title, newspaper, date, page
website       author, title, site, pubdate, visited, url
```

**History**

- `GET /api/citations` — list all saved citations
- `DELETE /api/citations/{id}` — delete one citation
- `POST /api/citations/clear` — delete all citations

## Bluebook quick reference

| Type | Example |
|---|---|
| Case | `Brown v. Bd. of Educ., 347 U.S. 483 (1954).` |
| Statute | `42 U.S.C. § 1983 (2018).` |
| Regulation | `17 C.F.R. § 240.10b-5 (2023).` |
| Constitution | `U.S. Const. amend. XIV, § 1.` |
| Book | `Bryan A. Garner, Black's Law Dictionary 487 (10th ed. 2014).` |
| Journal | `John C. Smith, The Future of Tort Law, 45 Harv. L. Rev. 100 (2020).` |
| Newspaper | `Jane Doe, Court Rules on Climate, N.Y. Times, Mar. 1, 2024, at A1.` |
| Website | `David Lat, Movie Night with Justice Breyer, Above the Law (Oct. 27, 2014), http://abovethelaw.com/...` |

## Limitations

- Format conversion (MLA/APA/Chicago to Bluebook) uses regex pattern matching. Non-standard formatting may not parse correctly — always verify converted citations against the official Bluebook.
- URL metadata extraction depends on the target site having standard meta tags (Open Graph, `article:author`, etc.). JavaScript-rendered sites will return incomplete metadata.
