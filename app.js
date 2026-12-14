// UI for the invoice intake demo. Static: extraction comes from engine.js; in production the
// same steps run in n8n with Claude or OpenAI (see n8n/invoice-intake.json).
{
const $ = s => document.querySelector(s), esc = E.esc;
const TAG = { Ready: ['ready', 'Posted as draft'], Posted: ['posted', 'Approved and posted'], 'Needs review': ['review', 'Needs review'], Duplicate: ['dup', 'Duplicate'], Skipped: ['skip', 'Not an invoice'], Rejected: ['skip', 'Rejected'] };
const tag = st => st ? `<i class="tag ${TAG[st][0]}">${TAG[st][1]}</i>` : '<i class="tag wait">Waiting</i>';
const S = { items: [], res: {}, log: [], sel: null, tab: 'xero', clock: 0 };
const now = () => { S.clock++; const d = new Date(2026, 11, 14, 9, 14 + S.clock * 3); return d.toTimeString().slice(0, 5); };
const init = () => { S.items = E.SAMPLES.map((s, i) => ({ ...s, id: i })); S.res = {}; S.log = []; S.sel = null; S.clock = 0; render(); };

const render = () => { renderInbox(); renderDetail(); renderLog(); renderStats(); };
const renderInbox = () => {
  $('#inbox').innerHTML = S.items.map(it => {
    const r = S.res[it.id], ic = it.src === 'Gmail' ? ['gm', 'M'] : it.src === 'Google Drive' ? ['dr', 'D'] : ['up', 'U'];
    return `<li data-id="${it.id}" class="${S.sel === it.id ? 'sel' : ''}" tabindex="0" role="button" aria-label="${esc(it.subj)}"><span class="ic ${ic[0]}" aria-hidden="true">${ic[1]}</span><b>${esc(it.subj)}</b><span class="st">${tag(r && r.status)}</span><span class="meta">${esc(it.src)} · ${esc(it.from)} · ${esc(it.at)}</span></li>`;
  }).join('');
};
const renderStats = () => {
  const v = Object.values(S.res), c = st => v.filter(r => st.includes(r.status)).length;
  $('#s-all').textContent = v.length; $('#s-ready').textContent = c(['Ready', 'Posted']); $('#s-review').textContent = c(['Needs review']); $('#s-dup').textContent = c(['Duplicate']); $('#s-skip').textContent = c(['Skipped']);
};
const renderLog = () => {
  const cls = { Duplicate: 'r-dup', Skipped: 'r-skip', Rejected: 'r-skip' };
  $('#log').innerHTML = S.log.length ? S.log.map(r => `<tr class="${cls[r.status] || ''}"><td>${esc(r.loggedAt)}</td><td>${esc(r.source)}</td><td>${esc(r.vendor || '—')}</td><td>${esc(r.number || '—')}</td><td>${esc(r.date || '—')}</td><td>${esc(r.total != null ? E.money(r.total, r.currency) : '—')}</td><td>${esc(r.account || '—')}</td><td>${tag(r.status)}</td></tr>`).join('') : '<tr><td colspan="8" class="mute">Empty</td></tr>';
};
// highlight the values the engine picked up inside the document
const marked = (doc, f) => {
  let h = esc(doc);
  const vals = [f.number, f.vendorTaxId].filter(Boolean).map(esc);
  for (const v of vals) h = h.split(v).join(`<mark>${v}</mark>`);
  h = h.replace(/^(.*(?:subtotal|total|tva|vat|tax\b|suma|de plat).*)$/gim, m => /mark/.test(m) || /tax id|n° tva|vat reg/i.test(m) ? m : `<mark>${m}</mark>`);
  return h;
};
const renderDetail = () => {
  const it = S.items.find(x => x.id === S.sel);
  if (!it) { $('#d-title').textContent = 'Pick a document'; $('#d-tag').innerHTML = ''; $('#detail').innerHTML = '<p class="mute">Process the inbox, then open any document to see what the AI read, which checks ran and what was sent to the accounting system.</p>'; return; }
  const r = S.res[it.id];
  $('#d-title').textContent = it.subj; $('#d-tag').innerHTML = tag(r && r.status);
  const paper = `<p class="fname">${it.file ? '📎 ' + esc(it.file) : 'Email body'} · ${esc(it.src)}</p><div class="paper" tabindex="0" aria-label="Document text">${r ? marked(it.doc, r.f) : esc(it.doc)}</div>`;
  if (!r) { $('#detail').innerHTML = paper + '<p class="mute">Not processed yet. Press Process inbox.</p>'; return; }
  if (r.status === 'Skipped') { $('#detail').innerHTML = `<div class="decision"><b>Skipped, not an invoice</b>${esc(r.why.join('. '))}. The email stays in the inbox and nothing is posted.</div>` + paper; return; }
  const f = r.f;
  const rows = [['Vendor', f.vendor], ['Vendor tax ID', f.vendorTaxId], ['Invoice number', f.number], ['Invoice date', f.date], ['Due date', f.due], ['Currency', f.currency], ['Subtotal', E.money(f.subtotal, f.currency)], ['Tax', f.tax != null ? E.money(f.tax, f.currency) + (f.taxRate != null ? ` (${f.taxRate}%)` : '') : null], ['Total', E.money(f.total, f.currency)], ['Expense account', `${r.acct.code} ${r.acct.name}`], ['Read confidence', f.confidence + '%']];
  const lines = f.lines.length ? `<div class="scroll"><table><thead><tr><th>Line</th><th>Qty</th><th>Unit</th><th>Amount</th></tr></thead><tbody>${f.lines.map(l => `<tr><td>${esc(l.description)}</td><td>${l.qty}</td><td>${esc(E.money(l.unitPrice))}</td><td>${esc(E.money(l.amount))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mute">No line items found.</p>';
  const checks = `<ul class="checks">${r.v.checks.map(c => `<li><span class="${c.ok ? 'ok' : 'bad'}" aria-label="${c.ok ? 'passed' : 'failed'}">${c.ok ? '✓' : '!'}</span>${esc(c.label)}${c.detail ? `<span class="d">${esc(c.detail)}</span>` : ''}</li>`).join('')}<li><span class="${r.v.dup ? 'bad' : 'ok'}">${r.v.dup ? '!' : '✓'}</span>Not already in the invoice log${r.v.dup ? `<span class="d">${esc(r.v.dup.kind)}: ${esc(r.v.dup.of.vendor)} ${esc(r.v.dup.of.number)}</span>` : ''}</li></ul>`;
  const what = {
    Ready: 'Posted to the accounting system as a draft bill and logged. The bookkeeper approves draft bills in one batch.',
    Posted: 'Approved by a person, then posted as a draft bill and logged.',
    'Needs review': 'Held. The approver gets a message with the reasons and two buttons: approve or reject.',
    Duplicate: 'Archived with a "duplicate" label. Nothing is posted, so it can\'t be paid twice.',
    Rejected: 'Rejected by a person. Logged, nothing posted.'
  }[r.status];
  const btns = r.status === 'Needs review' ? `<div class="row"><button class="pri" data-act="approve">Approve and post</button><button data-act="reject">Reject</button></div>` : '';
  const showPayload = !['Duplicate', 'Rejected'].includes(r.status);
  const payload = showPayload ? `<div class="tabs" role="group" aria-label="Accounting system"><button data-tab="xero" aria-pressed="${S.tab === 'xero'}">Xero bill</button><button data-tab="qbo" aria-pressed="${S.tab === 'qbo'}">QuickBooks bill</button><button data-tab="json" aria-pressed="${S.tab === 'json'}">Extracted JSON</button></div><pre class="code">${esc(JSON.stringify(S.tab === 'xero' ? E.xeroBill(f, r.acct) : S.tab === 'qbo' ? E.qboBill(f, r.acct) : strip(f), null, 2))}</pre><small>${r.status === 'Needs review' ? 'Prepared, sent only after approval.' : 'This is the request body the workflow sends.'}</small>` : '';
  $('#detail').innerHTML = `<div class="decision"><b>${esc(r.why.join('. '))}</b>${esc(what)}${btns}</div><h3>What the AI read</h3><dl class="fields">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v ?? '—')}</dd>`).join('')}</dl><h3>Line items</h3>${lines}<h3>Checks</h3>${checks}${payload}<h3>Original document</h3>${paper}`;
};
const strip = f => { const { isInvoice, confidence, source, fileName, ...rest } = f; return rest; };

const processOne = it => {
  const f = E.extract(it.doc, it);
  const r = E.process(f, S.log.filter(x => !['Duplicate', 'Skipped', 'Rejected'].includes(x.status)), { ...E.SETTINGS, approvalLimit: +$('#limit').value || 0 });
  S.res[it.id] = r;
  const row = E.logRow(r, now()); r.row = row; S.log.push(row);
  if (S.sel === null) S.sel = it.id;
};
const run = async () => {
  const btn = $('#run'); btn.disabled = true;
  for (const it of S.items) {
    if (S.res[it.id]) continue;
    btn.textContent = `Reading ${it.subj.slice(0, 22)}…`;
    await new Promise(ok => setTimeout(ok, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 280));
    processOne(it); render();
  }
  btn.disabled = false; btn.textContent = 'Process inbox';
};

$('#inbox').addEventListener('click', e => { const li = e.target.closest('li'); if (!li) return; S.sel = +li.dataset.id; renderInbox(); renderDetail(); if (innerWidth < 860) $('#detail-card').scrollIntoView({ behavior: 'smooth' }); });
$('#inbox').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('li')) { e.preventDefault(); e.target.click(); } });
$('#detail').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.tab) { S.tab = t.dataset.tab; renderDetail(); return; }
  const r = S.res[S.sel]; if (!r) return;
  if (t.dataset.act === 'approve') { r.status = 'Posted'; r.why = ['Approved by a person']; r.row.status = 'Posted'; }
  if (t.dataset.act === 'reject') { r.status = 'Rejected'; r.why = ['Rejected by a person']; r.row.status = 'Rejected'; }
  render();
});
$('#run').addEventListener('click', run);
$('#reset').addEventListener('click', init);

/* your own invoice: pasted text or a PDF read with pdf.js in the browser */
let pdfjs = null;
const readPdf = async file => {
  if (!pdfjs) {
    pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
  }
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = [];
  for (let p = 1; p <= Math.min(pdf.numPages, 5); p++) pages.push(E.pdfItemsToText((await (await pdf.getPage(p)).getTextContent()).items));
  return pages.join('\n');
};
const loadFile = async file => {
  const msg = $('#own-msg'); msg.textContent = 'Reading ' + file.name + '…';
  try {
    const text = /\.pdf$/i.test(file.name) || file.type === 'application/pdf' ? await readPdf(file) : await file.text();
    if (!text.trim()) { msg.textContent = 'No text found. This looks like a scan; the production workflow runs OCR on these first.'; return; }
    $('#own').value = text; $('#own').dataset.file = file.name; msg.textContent = 'Text loaded. Press Read and process.';
  } catch (err) { msg.textContent = 'Could not read this file here. Paste the text instead.'; }
};
$('#file').addEventListener('change', e => e.target.files[0] && loadFile(e.target.files[0]));
const drop = $('#drop');
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('on'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('on'); }));
drop.addEventListener('drop', e => e.dataTransfer.files[0] && loadFile(e.dataTransfer.files[0]));
$('#own-go').addEventListener('click', () => {
  const doc = $('#own').value.trim(); if (!doc) { $('#own-msg').textContent = 'Paste an invoice first.'; return; }
  const fileName = $('#own').dataset.file || 'pasted text';
  const it = { src: 'Upload', from: 'You', subj: fileName === 'pasted text' ? 'Your pasted invoice' : fileName, at: 'now', file: fileName === 'pasted text' ? '' : fileName, doc, id: S.items.length };
  S.items.push(it); processOne(it); S.sel = it.id; render();
  $('#own-msg').textContent = 'Added to the inbox above.'; delete $('#own').dataset.file;
  $('#detail-card').scrollIntoView({ behavior: 'smooth' });
});
init();
}
