// ══════════════════════════════════════════════
//  STATE
// ══════════════════════════════════════════════
let currentMode = 'url';
let currentManualType = 'case';
let convertFromFormat = 'mla';

// ══════════════════════════════════════════════
//  HELPERS
// ══════════════════════════════════════════════
const v = id => (document.getElementById(id)?.value || '').trim();
const todayDate = () => new Date().toISOString().split('T')[0];

function setStatus(id, msg, type) {
  const el = document.getElementById(id);
  el.className = `status-msg ${type}`;
  el.textContent = msg;
}
function clearStatus(id) {
  const el = document.getElementById(id);
  el.className = 'status-msg';
  el.textContent = '';
}
function showOutput(prefix, html, note) {
  document.getElementById(`${prefix}-citation-text`).innerHTML = html;
  document.getElementById(`${prefix}-output`).classList.add('visible');
  if (note) document.getElementById(`${prefix}-format-note`).innerHTML = note;
}
function clearOutput(prefix) {
  document.getElementById(`${prefix}-output`).classList.remove('visible');
  document.getElementById(`${prefix}-citation-text`).innerHTML = '';
}

function copyText(id, btn) {
  const text = document.getElementById(id).innerText;
  navigator.clipboard.writeText(text).then(() => {
    btn.classList.add('copied');
    const orig = btn.innerHTML;
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><polyline points="20 6 9 17 4 12"/></svg> Copied!';
    setTimeout(() => { btn.classList.remove('copied'); btn.innerHTML = orig; }, 2000);
  });
}
function copyPlain(id, btn) { copyText(id, btn); }

// ══════════════════════════════════════════════
//  MODE / TYPE SWITCHING
// ══════════════════════════════════════════════
function setMode(mode) {
  currentMode = mode;
  document.querySelectorAll('.mode-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.getElementById(`tab-${mode}`).classList.add('active');
  document.getElementById(`panel-${mode}`).classList.add('active');
}

function setManualType(type, btn) {
  currentManualType = type;
  document.querySelectorAll('.type-pill').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  document.querySelectorAll('.manual-form').forEach(f => f.style.display = 'none');
  document.getElementById(`form-${type}`).style.display = 'block';
  clearOutput('manual');
  clearStatus('manual-status');
}

function setConvertFrom(format, btn) {
  convertFromFormat = format;
  document.querySelectorAll('.format-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

// Constitution custom toggle
document.getElementById('con-which')?.addEventListener('change', function () {
  document.getElementById('con-custom-wrap').style.display = this.value === 'custom' ? '' : 'none';
});

// ══════════════════════════════════════════════
//  API HELPER
// ══════════════════════════════════════════════
async function apiPost(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Server error');
  return data;
}

// ══════════════════════════════════════════════
//  URL FETCH (via backend)
// ══════════════════════════════════════════════
async function fetchUrl() {
  const url = v('url-input');
  if (!url) { setStatus('url-status', 'Please enter a URL.', 'error'); return; }

  clearStatus('url-status');
  const spinner = document.getElementById('url-spinner');
  spinner.style.display = 'block';

  document.getElementById('url-final').value = url;
  document.getElementById('url-visited').value = todayDate();

  try {
    const data = await apiPost('/api/fetch-url', { url });
    document.getElementById('url-title').value = data.title || '';
    document.getElementById('url-author').value = data.author || '';
    document.getElementById('url-site').value = data.site || '';
    if (data.pubdate) document.getElementById('url-pubdate').value = data.pubdate;
    setStatus('url-status', 'Metadata extracted — review and edit fields below, then generate.', 'success');
  } catch (e) {
    setStatus('url-status', 'Could not auto-fetch metadata. Fill in the fields manually, then click Generate.', 'error');
    document.getElementById('url-title').focus();
  } finally {
    spinner.style.display = 'none';
  }
}

async function generateUrlCitation() {
  const title = v('url-title');
  const url = v('url-final') || v('url-input');
  if (!title || !url) { setStatus('url-status', 'Title and URL are required.', 'error'); return; }
  clearStatus('url-status');

  try {
    const save = document.getElementById('url-save')?.checked || false;
    const data = await apiPost('/api/generate', {
      type: 'website',
      save,
      fields: {
        author: v('url-author'),
        title,
        site: v('url-site'),
        pubdate: document.getElementById('url-pubdate').value,
        visited: document.getElementById('url-visited').value || todayDate(),
        url,
      },
    });
    showOutput('url', data.citation, data.note);
  } catch (e) {
    setStatus('url-status', e.message, 'error');
  }
}

// ══════════════════════════════════════════════
//  MANUAL GENERATION (via backend)
// ══════════════════════════════════════════════
function getManualFields() {
  switch (currentManualType) {
    case 'case': return { caseName: v('case-name'), volume: v('case-vol'), reporter: v('case-reporter'), firstPage: v('case-page'), pinpoint: v('case-pin'), court: v('case-court'), year: v('case-year') };
    case 'statute': return { title: v('stat-title'), code: v('stat-code'), section: v('stat-sec'), publisher: v('stat-pub'), year: v('stat-year') };
    case 'regulation': return { volume: v('reg-vol'), code: v('reg-code'), section: v('reg-sec'), year: v('reg-year') };
    case 'constitution': {
      const which = document.getElementById('con-which').value;
      return { abbreviation: which === 'custom' ? v('con-custom') : 'U.S. Const.', article: v('con-art'), section: v('con-sec'), clause: v('con-cl') };
    }
    case 'book': return { author: v('book-author'), editor: v('book-editor'), title: v('book-title'), page: v('book-page'), edition: v('book-ed'), year: v('book-year') };
    case 'journal': return { author: v('jour-author'), title: v('jour-title'), volume: v('jour-vol'), journal: v('jour-journal'), firstPage: v('jour-page'), pinpoint: v('jour-pin'), year: v('jour-year') };
    case 'newspaper': return { author: v('news-author'), title: v('news-title'), newspaper: v('news-paper'), date: document.getElementById('news-date').value, page: v('news-page') };
    case 'website': return { author: v('web-author'), title: v('web-title'), site: v('web-site'), pubdate: document.getElementById('web-pubdate').value, visited: document.getElementById('web-visited').value, url: v('web-url') };
  }
}

async function generateManual() {
  clearStatus('manual-status');
  try {
    const save = document.getElementById('manual-save')?.checked || false;
    const data = await apiPost('/api/generate', {
      type: currentManualType,
      save,
      fields: getManualFields(),
    });
    showOutput('manual', data.citation, data.note);
  } catch (e) {
    setStatus('manual-status', e.message, 'error');
  }
}

// ══════════════════════════════════════════════
//  FORMAT CONVERSION (client-side)
// ══════════════════════════════════════════════
function escHtml(s) {
  if (!s) return '';
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function invertNameFromLast(name) {
  if (!name) return '';
  if (name.includes(',')) {
    const i = name.indexOf(',');
    return `${name.slice(i + 1).trim()} ${name.slice(0, i).trim()}`;
  }
  return name;
}

function expandInitial(name) { return invertNameFromLast(name); }

function convertCitation() {
  const input = v('convert-input');
  if (!input) { setStatus('convert-status', 'Please paste a citation to convert.', 'error'); return; }
  clearStatus('convert-status');

  const hint = v('convert-type');
  let result;

  if (convertFromFormat === 'mla') result = parseMLA(input, hint);
  else if (convertFromFormat === 'apa') result = parseAPA(input, hint);
  else result = parseChicago(input, hint);

  if (!result) {
    setStatus('convert-status', 'Could not parse the citation. Try the Manual Builder.', 'error');
    return;
  }

  showOutput('convert', result.cit,
    `<strong>Converted from ${convertFromFormat.toUpperCase()}</strong> → Bluebook. ${result.note || ''}<br>Please verify against official Bluebook rules.`);
}

// ── Parsers ──
function parseMLA(text, hint) {
  const isArticle = /[""\u201C\u201D]/.test(text) || hint === 'journal';
  const isWebsite = /https?:\/\//.test(text) || hint === 'website';
  if (isWebsite) return convertWebMLA(text);
  if (isArticle) return convertArticleMLA(text);
  return convertBookMLA(text);
}
function parseAPA(text, hint) {
  const isArticle = /\(\d{4}\).*Vol|[,\s]\d+\(\d+\)/.test(text) || hint === 'journal';
  const isWebsite = /https?:\/\//.test(text) || hint === 'website';
  if (isWebsite) return convertWebAPA(text);
  if (isArticle) return convertArticleAPA(text);
  return convertBookAPA(text);
}
function parseChicago(text, hint) {
  const isArticle = /[""\u201C\u201D]/.test(text) || hint === 'journal';
  const isWebsite = /https?:\/\//.test(text) || hint === 'website';
  if (isWebsite) return convertWebMLA(text);
  if (isArticle) return convertArticleChicago(text);
  return convertBookMLA(text);
}

function convertBookMLA(text) {
  const m = text.match(/^([^.]+)\.\s+([^.]+)\.\s+(?:(\d+(?:st|nd|rd|th))\s+ed\.,?\s+)?(.+?),\s+(\d{4})\.?/i);
  if (!m) return convertBookGeneric(text);
  const [, nameRaw, title, ed, , year] = m;
  const name = invertNameFromLast(nameRaw.trim());
  const paren = ed ? `${ed} ed. ${year}` : year;
  return { cit: `${escHtml(name)}, <em>${escHtml(title.trim())}</em> (${escHtml(paren)}).`, note: 'Book — Bluebook Rule 15.' };
}
function convertBookGeneric(text) {
  return { cit: `<em>${escHtml(text.replace(/\.$/, '').trim())}</em>.`, note: 'Could not fully parse. Manual review recommended.' };
}
function convertArticleMLA(text) {
  const m = text.match(/^([^.]+)\.\s+["\u201C]([^"\u201D]+)["\u201D][,.]?\s+([^,]+),\s+vol\.\s+(\d+).*?(\d{4}),\s+pp\.\s+([\d\u2013\-]+)/i);
  if (!m) return convertBookGeneric(text);
  const [, nameRaw, title, journal, vol, year, pages] = m;
  const name = invertNameFromLast(nameRaw.trim());
  const firstPage = pages.split(/[\u2013\-]/)[0];
  return { cit: `${escHtml(name)}, <em>${escHtml(title.trim())}</em>, ${escHtml(vol)} ${escHtml(journal.trim())} ${escHtml(firstPage)} (${escHtml(year)}).`, note: 'Journal Article — Bluebook Rule 16.' };
}
function convertWebMLA(text) {
  const m = text.match(/^([^.]*)\.\s+["\u201C]([^"\u201D]+)["\u201D][,.]?\s+([^,]+),\s+([^,]+),\s+(https?:\/\/\S+)/i);
  if (m) {
    const [, nameRaw, title, site, dateRaw, url] = m;
    const name = invertNameFromLast(nameRaw.trim());
    return { cit: `${name ? escHtml(name) + ', ' : ''}<em>${escHtml(title.trim())}</em>, ${escHtml(site.trim())} (${dateRaw.trim()}), ${escHtml(url.replace(/[,.]$/, ''))}.`, note: 'Website — Bluebook Rule 18.' };
  }
  return convertBookGeneric(text);
}
function convertBookAPA(text) {
  const m = text.match(/^([^(]+)\((\d{4})\)\.\s+([^.]+)\.\s+(.+?)\.?$/);
  if (!m) return convertBookGeneric(text);
  const [, nameRaw, year, title] = m;
  const name = expandInitial(nameRaw.trim());
  return { cit: `${escHtml(name)}, <em>${escHtml(title.trim())}</em> (${escHtml(year)}).`, note: 'Book — Bluebook Rule 15.' };
}
function convertArticleAPA(text) {
  const m = text.match(/^([^(]+)\((\d{4})\)\.\s+([^.]+)\.\s+([^,]+),\s+(\d+)(?:\([\d\-]+\))?,\s+([\d\u2013\-]+)/i);
  if (!m) return convertBookGeneric(text);
  const [, nameRaw, year, artTitle, journal, vol, pages] = m;
  const name = expandInitial(nameRaw.trim());
  const firstPage = pages.split(/[\u2013\-]/)[0];
  return { cit: `${escHtml(name)}, <em>${escHtml(artTitle.trim())}</em>, ${escHtml(vol)} ${escHtml(journal.trim())} ${escHtml(firstPage)} (${escHtml(year)}).`, note: 'Journal Article — Bluebook Rule 16.' };
}
function convertWebAPA(text) {
  const m = text.match(/^([^(]+)\(([^)]+)\)\.\s+([^.]+)\.\s+([^.]+)\.\s+(https?:\/\/\S+)/i);
  if (!m) return convertBookGeneric(text);
  const [, nameRaw, datePart, title, site, url] = m;
  const name = expandInitial(nameRaw.trim());
  return { cit: `${name ? escHtml(name) + ', ' : ''}<em>${escHtml(title.trim())}</em>, ${escHtml(site.trim())} (${datePart.trim()}), ${escHtml(url)}.`, note: 'Website — Bluebook Rule 18.' };
}
function convertArticleChicago(text) {
  const m = text.match(/^([^.]+)\.\s+"([^"]+)"\s+([^,\d]+)\s+(\d+).*?\((\d{4})\):\s*([\d\u2013\-]+)/i);
  if (!m) return convertArticleMLA(text);
  const [, nameRaw, title, journal, vol, year, pages] = m;
  const name = invertNameFromLast(nameRaw.trim());
  const firstPage = pages.split(/[\u2013\-]/)[0];
  return { cit: `${escHtml(name)}, <em>${escHtml(title.trim())}</em>, ${escHtml(vol)} ${escHtml(journal.trim())} ${escHtml(firstPage)} (${escHtml(year)}).`, note: 'Journal Article — Bluebook Rule 16.' };
}

// ══════════════════════════════════════════════
//  INIT
// ══════════════════════════════════════════════
if (document.getElementById('url-visited')) {
  document.getElementById('url-visited').value = todayDate();
}
