// Offline invoice engine for the demo: text extraction rules, validation, duplicate check,
// account coding and the payloads that the n8n workflow would send. Pure functions, no network calls.
// In production the extraction step is done by Claude or OpenAI with a JSON schema (see n8n/).
const E = {};
E.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- settings the business edits (a Google Sheet in production) ---------- */
E.SETTINGS = {
  company: 'Northwind Cafe Group',
  baseCurrency: 'EUR',
  approvalLimit: 2000, // in base currency; bills above it wait for a person
  // Demo exchange rates, fixed so the demo is repeatable. Production reads them from the accounting system.
  rates: { EUR: 1, USD: 0.92, GBP: 1.17, MDL: 0.051, RON: 0.2 },
  accounts: [
    { code: '6100', name: 'Software & hosting', kw: ['software', 'subscription', 'saas', 'cloud', 'hosting', 'licen', 'seats', 'storage'] },
    { code: '6200', name: 'Office supplies', kw: ['paper', 'toner', 'office', 'stationery', 'papeterie', 'cartouche', 'ramette', 'stylo', 'printer'] },
    { code: '6300', name: 'Telecom & internet', kw: ['telecom', 'internet', 'telefon', 'mobile', 'fibr', 'abonament', 'phone'] },
    { code: '5100', name: 'Freight & delivery', kw: ['freight', 'shipping', 'pallet', 'transport', 'courier', 'delivery', 'haulage'] },
    { code: '6400', name: 'Marketing & design', kw: ['design', 'branding', 'marketing', 'logo', 'campaign', 'menu layout', 'photo'] },
    { code: '5000', name: 'Food & beverage stock', kw: ['coffee', 'beans', 'milk', 'syrup', 'cups', 'arabica'] }
  ]
};

/* ---------- sample inbox: made-up vendors, made-up documents ---------- */
E.SAMPLES = [
  {
    src: 'Gmail', from: 'billing@cloudnest.example', subj: 'Your CloudNest invoice INV-2026-1187', at: 'Mon 09:12', file: 'INV-2026-1187.pdf',
    doc: `CloudNest Inc.
500 Market Street, San Francisco, CA
Tax ID: 94-3127745

INVOICE
Invoice number: INV-2026-1187
Invoice date: 2026-12-01
Due date: 2026-12-15
Bill to: Northwind Cafe Group

Description                         Qty    Unit price     Amount
Team plan, 10 seats (Dec 2026)       10        $18.00    $180.00
Extra storage 200 GB                  1        $60.00     $60.00

Subtotal                                                 $240.00
Tax (0%)                                                   $0.00
Total due                                            USD 240.00`
  },
  {
    src: 'Google Drive', from: 'Scans / Supplier invoices', subj: 'Scan_0412.pdf', at: 'Mon 10:03', file: 'Scan_0412.pdf',
    doc: `Papeterie Martin SARL
14 rue des Lilas, 69003 Lyon
N° TVA: FR 41 532 118 904

FACTURE
Facture N°: FA-2026-0318
Date: 02/12/2026
Échéance: 01/01/2027

Désignation                          Qté      P.U. HT     Total HT
Ramette papier A4 (500 f.)            20       4,50 €      90,00 €
Cartouche toner HP 59A                 2      68,00 €     136,00 €
Stylos gel bleus (boîte de 12)         5       7,20 €      36,00 €

Total HT                                                 262,00 €
TVA 20%                                                   52,40 €
Total TTC                                                314,40 €`
  },
  {
    src: 'Gmail', from: 'facturi@linia-verde.example', subj: 'Factura fiscala nr. 0045821, decembrie', at: 'Mon 11:40', file: 'factura_0045821.pdf',
    doc: `Linia Verde Telecom SRL
str. Ștefan cel Mare 71, Chișinău
Cod fiscal: 1015600024512

FACTURĂ FISCALĂ
Factura nr.: 0045821
Data: 05.12.2026
Scadența: 20.12.2026

Denumire                             Cant.     Preț       Suma
Abonament internet fibră 500 Mbps       1    850,00     850,00
Abonament telefonie mobilă business     3    150,00     450,00

Suma fără TVA                                         1 300,00 lei
TVA 20%                                                 260,00 lei
Total de plată                                        1 560,00 lei`
  },
  {
    src: 'Gmail', from: 'billing@cloudnest.example', subj: 'Reminder: invoice INV-2026-1187 is due soon', at: 'Mon 12:15', file: 'INV-2026-1187.pdf',
    doc: `CloudNest Inc.
500 Market Street, San Francisco, CA
Tax ID: 94-3127745

INVOICE
Invoice number: INV-2026-1187
Invoice date: 2026-12-01
Due date: 2026-12-15
Bill to: Northwind Cafe Group

Description                         Qty    Unit price     Amount
Team plan, 10 seats (Dec 2026)       10        $18.00    $180.00
Extra storage 200 GB                  1        $60.00     $60.00

Subtotal                                                 $240.00
Tax (0%)                                                   $0.00
Total due                                            USD 240.00`
  },
  {
    src: 'Gmail', from: 'accounts@northside-freight.example', subj: 'Invoice NF-7781 for pallet delivery', at: 'Mon 13:02', file: 'NF-7781.pdf',
    doc: `Northside Freight Ltd
Unit 4, Dock Road, Bristol BS1 6XN
VAT Reg No: GB 284 5521 90

TAX INVOICE
Invoice No: NF-7781
Date: 3 Dec 2026
Payment due: 2 Jan 2027

Description                          Qty    Unit price     Amount
Pallet delivery Bristol to Lyon        2     £450.00     £900.00
Refrigerated surcharge                 1     £350.00     £350.00

Subtotal                                                £1,250.00
VAT 20%                                                   £250.00
Total                                                   £1,520.00`
  },
  {
    src: 'Gmail', from: 'hello@brightpixel.example', subj: 'Invoice #742: menu redesign', at: 'Mon 14:26', file: 'brightpixel-742.pdf',
    doc: `Bright Pixel Studio
Calle Mayor 22, Valencia
CIF: B98765432

INVOICE
Invoice #742
Invoice date: December 4, 2026
Due date: December 18, 2026

Description                          Qty    Unit price     Amount
Menu redesign and layout, 4 menus      4      €550.00   €2,200.00
Brand photo session, half day          1      €900.00     €900.00

Subtotal                                                €3,100.00
VAT 21%                                                   €651.00
Total                                                   €3,751.00`
  },
  {
    src: 'Gmail', from: 'news@invoicepro.example', subj: 'Black Friday: 40% off invoicing software', at: 'Mon 15:01', file: '',
    doc: `InvoicePro
Black Friday is here! Get 40% off all annual plans until Sunday.
Send unlimited invoices, accept card payments and track expenses in one place.
Use code BF40 at checkout. Unsubscribe any time.`
  },
  {
    src: 'Google Drive', from: 'Scans / Supplier invoices', subj: 'scan_0413.pdf', at: 'Mon 16:20', file: 'scan_0413.pdf',
    doc: `Papeterie Martin SARL
14 rue des Lilas, 69003 Lyon
N° TVA: FR 41 532 118 904

FACTURE (DUPLICATA)
Facture N°: FA 2026 0318
Date: 02/12/2026
Échéance: 01/01/2027

Désignation                          Qté      P.U. HT     Total HT
Ramette papier A4 (500 f.)            20       4,50 €      90,00 €
Cartouche toner HP 59A                 2      68,00 €     136,00 €
Stylos gel bleus (boîte de 12)         5       7,20 €      36,00 €

Total HT                                                 262,00 €
TVA 20%                                                   52,40 €
Total TTC                                                314,40 €`
  }
];

/* ---------- parsing helpers ---------- */
// "1,250.00", "1 250,00", "1.250,00", "314,40", "240" -> number
E.num = s => {
  if (s == null) return null;
  let t = String(s).replace(/[^\d.,\-]/g, '');
  if (!/\d/.test(t)) return null;
  const lc = t.lastIndexOf(','), ld = t.lastIndexOf('.');
  if (lc > -1 && ld > -1) {
    if (lc > ld) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(/,/g, '');
  } else if (lc > -1) {
    t = (t.length - lc - 1 === 2 || t.length - lc - 1 === 1) ? t.replace(/,(?=\d{1,2}$)/, '.').replace(/,/g, '') : t.replace(/,/g, '');
  } else if (ld > -1 && (t.match(/\./g) || []).length > 1) {
    const last = t.length - ld - 1; t = last === 2 ? t.replace(/\.(?=.*\.)/g, '') : t.replace(/\./g, '');
  }
  const v = parseFloat(t); return Number.isFinite(v) ? v : null;
};
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11, ian: 0, febr: 1, mai: 4, iun: 5, iul: 6, sept: 8, noi: 10, janv: 0, fevr: 1, mars: 2, avr: 3, juin: 5, juil: 6, aout: 7, déc: 11, dece: 11 };
// returns ISO yyyy-mm-dd or null
E.date = s => {
  if (!s) return null;
  const t = String(s).trim();
  let m = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2] - 1, +m[3]);
  m = t.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/); // European order: day first
  if (m) return iso(+m[3], +m[2] - 1, +m[1]);
  m = t.match(/(\d{1,2})\s+([A-Za-zéû]{3,9})\.?\s+(\d{4})/);
  if (m && month(m[2]) != null) return iso(+m[3], month(m[2]), +m[1]);
  m = t.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/);
  if (m && month(m[1]) != null) return iso(+m[3], month(m[1]), +m[2]);
  return null;
};
function month(w) { const k = w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); for (const [p, v] of Object.entries(MONTHS)) if (k.startsWith(p.normalize('NFD').replace(/[̀-ͯ]/g, ''))) return v; return null; }
function iso(y, mo, d) { if (mo < 0 || mo > 11 || d < 1 || d > 31) return null; return `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }

E.currency = t => {
  if (/\bUSD\b|\$/.test(t)) return 'USD';
  if (/\bGBP\b|£/.test(t)) return 'GBP';
  if (/\bMDL\b|\blei\b/i.test(t) && /chi[sș]in[aă]u|moldova|\bMDL\b/i.test(t)) return 'MDL';
  if (/\bRON\b|\blei\b/i.test(t)) return 'RON';
  if (/\bEUR\b|€/.test(t)) return 'EUR';
  return null;
};

const LABEL = {
  number: /^(?:invoice\s*(?:no\.?|number|nr\.?|#)|facture\s*n[°o]\.?|factura\s*(?:fiscal[ăa]\s*)?nr\.?|rechnung(?:snummer|\s*nr\.?)|bill\s*(?:no\.?|number))\s*[:#]?\s*(.+)$/i,
  numberInline: /\binvoice\s*#\s*([A-Z0-9][\w\-\/]*)/i,
  date: /^(?:invoice\s*date|date\s*of\s*issue|issue\s*date|date|data(?:\s*emiterii)?|datum)\s*:?\s*(.+)$/i,
  due: /^(?:due\s*date|payment\s*due|due|[ée]ch[ée]ance|scaden[țt]a|f[äa]llig(?:keit)?)\s*:?\s*(.+)$/i,
  subtotal: /^(?:subtotal|sub-total|net\s*amount|net|total\s*ht|suma\s*f[ăa]r[ăa]\s*tva|zwischensumme)\b.*?([\d][\d\s.,]*\d)\s*(?:[€$£]|lei|EUR|USD|GBP|MDL)?\s*$/i,
  tax: /^(?:tax|vat|tva|gst|mwst|iva)\b[^\d]*(?:(\d{1,2}(?:[.,]\d+)?)\s*%\)?)?.*?([\d][\d\s.,]*\d)\s*(?:[€$£]|lei|EUR|USD|GBP|MDL)?\s*$/i,
  total: /^(?:total\s*due|amount\s*due|balance\s*due|total\s*ttc|total\s*de\s*plat[ăa]|grand\s*total|total|gesamtbetrag)\b.*?([\d][\d\s.,]*\d)\s*(?:[€$£]|lei|EUR|USD|GBP|MDL)?\s*$/i,
  taxId: /^(?:tax\s*id|vat(?:\s*reg(?:istration)?)?\s*(?:no\.?|number)?|n°\s*tva|cod\s*fiscal|idno|cif|ein|ust-?id(?:nr)?|siret)\s*[:#]?\s*([A-Z]{0,2}[\s\d\-A-Z]{5,})$/i
};
const MONEY = /[€$£]?\s?-?\d{1,3}(?:[ .,]\d{3})*(?:[.,]\d{1,2})?\s?(?:[€$£]|lei)?|[€$£]?\s?-?\d+(?:[.,]\d{1,2})?\s?(?:[€$£]|lei)?/g;

/* ---------- 1. extraction (what Claude returns in production) ---------- */
E.extract = (doc, meta = {}) => {
  const lines = String(doc).split(/\r?\n/).map(l => l.replace(/\s+$/, ''));
  const clean = lines.map(l => l.trim()).filter(Boolean);
  const f = { vendor: null, vendorTaxId: null, number: null, date: null, due: null, currency: E.currency(doc), subtotal: null, tax: null, taxRate: null, total: null, lines: [], billTo: null };
  f.vendor = clean[0] || null;
  for (const l of clean) {
    let m;
    if (!f.number && (m = l.match(LABEL.number))) f.number = m[1].trim();
    if (!f.number && (m = l.match(LABEL.numberInline))) f.number = m[1].trim();
    if (!f.due && (m = l.match(LABEL.due))) f.due = E.date(m[1]);
    else if (!f.date && (m = l.match(LABEL.date))) f.date = E.date(m[1]);
    if (!f.vendorTaxId && (m = l.match(LABEL.taxId))) f.vendorTaxId = m[1].trim();
    if (!f.billTo && (m = l.match(/^bill\s*to\s*:?\s*(.+)$/i))) f.billTo = m[1].trim();
    if (f.subtotal == null && (m = l.match(LABEL.subtotal))) f.subtotal = E.num(m[1]);
    else if (f.tax == null && (m = l.match(LABEL.tax)) && !LABEL.taxId.test(l)) { f.tax = E.num(m[2]); if (m[1]) f.taxRate = E.num(m[1]); }
    else if ((m = l.match(LABEL.total)) && !/^total\s*ht\b/i.test(l)) f.total = E.num(m[1]); // last "total" line wins
  }
  // line items: rows between the column header and the subtotal, ending in qty, unit price, amount
  const hdr = lines.findIndex(l => /^(description|d[ée]signation|denumire|item|beschreibung)\b/i.test(l.trim()));
  if (hdr > -1) {
    for (let i = hdr + 1; i < lines.length; i++) {
      const l = lines[i].trim();
      if (!l) { if (f.lines.length) break; continue; }
      if (LABEL.subtotal.test(l) || LABEL.total.test(l)) break;
      const parts = l.split(/\s{2,}/);
      if (parts.length < 4) continue;
      const [amount, unit, qty] = [E.num(parts.at(-1)), E.num(parts.at(-2)), E.num(parts.at(-3))];
      if (amount == null || qty == null) continue;
      f.lines.push({ description: parts.slice(0, -3).join(' '), qty, unitPrice: unit, amount });
    }
  }
  if (f.subtotal == null && f.lines.length) f.subtotal = round(f.lines.reduce((a, x) => a + x.amount, 0));
  const found = ['vendor', 'number', 'date', 'total', 'currency'].filter(k => f[k] != null).length;
  f.isInvoice = !!(f.number && f.total != null);
  f.confidence = Math.round(100 * (found + (f.due ? 1 : 0) + (f.lines.length ? 1 : 0) + (f.subtotal != null ? 1 : 0)) / 8);
  f.source = meta.src || 'Upload'; f.fileName = meta.file || '';
  return f;
};
const round = n => Math.round(n * 100) / 100;
E.money = (n, cur) => n == null ? '—' : `${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur || ''}`.trim();

/* ---------- 2. coding: which expense account ---------- */
E.account = f => {
  const hay = (f.vendor + ' ' + f.lines.map(l => l.description).join(' ')).toLowerCase();
  let best = null, hits = 0;
  for (const a of E.SETTINGS.accounts) { const h = a.kw.filter(k => hay.includes(k)).length; if (h > hits) { hits = h; best = a; } }
  return best ? { ...best, reason: 'matched: ' + best.kw.filter(k => hay.includes(k)).slice(0, 3).join(', ') } : { code: '6999', name: 'Uncategorised', reason: 'no rule matched' };
};

/* ---------- 3. duplicate check against the invoice log ---------- */
E.key = f => (f.vendor || '').toLowerCase().replace(/\b(inc|ltd|llc|srl|sarl|sas|gmbh|sl)\b\.?/g, '').replace(/[^a-z0-9]/g, '') + '|' + String(f.number || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '');
E.findDuplicate = (f, log) => {
  const k = E.key(f);
  const exact = log.find(r => r.key === k);
  if (exact) return { kind: 'same vendor and invoice number', of: exact };
  const near = log.find(r => r.vendorKey === k.split('|')[0] && r.total === f.total && r.currency === f.currency && Math.abs(Date.parse(r.date) - Date.parse(f.date)) <= 3 * 864e5);
  return near ? { kind: 'same vendor, amount and date', of: near } : null;
};

/* ---------- 4. checks ---------- */
E.toBase = (n, cur) => n == null ? null : round(n * (E.SETTINGS.rates[cur] ?? 1));
E.validate = (f, log, settings = E.SETTINGS) => {
  const checks = [];
  const add = (ok, label, detail = '', hard = true) => checks.push({ ok, label, detail, hard });
  add(!!f.vendor, 'Vendor found', f.vendor || 'missing');
  add(!!f.number, 'Invoice number found', f.number || 'missing');
  add(!!f.date, 'Invoice date found', f.date || 'missing');
  add(f.total != null && f.total > 0, 'Total found', f.total != null ? E.money(f.total, f.currency) : 'missing');
  add(!!f.currency, 'Currency detected', f.currency || 'unknown');
  if (f.lines.length && f.subtotal != null) {
    const s = round(f.lines.reduce((a, x) => a + x.amount, 0));
    add(Math.abs(s - f.subtotal) < 0.02, 'Line items add up to the subtotal', `${E.money(s, f.currency)} vs ${E.money(f.subtotal, f.currency)}`);
  }
  if (f.subtotal != null && f.total != null) {
    const exp = round(f.subtotal + (f.tax || 0));
    add(Math.abs(exp - f.total) < 0.02, 'Subtotal + tax = total', `${E.money(f.subtotal, f.currency)} + ${E.money(f.tax || 0, f.currency)} = ${E.money(exp, f.currency)}, invoice says ${E.money(f.total, f.currency)}`);
  }
  if (f.subtotal != null && f.tax != null && f.taxRate != null) {
    const exp = round(f.subtotal * f.taxRate / 100);
    add(Math.abs(exp - f.tax) < 0.05, `Tax is ${f.taxRate}% of the subtotal`, `expected ${E.money(exp, f.currency)}`);
  }
  if (f.date && f.due) add(f.due >= f.date, 'Due date is after the invoice date', `${f.date} → ${f.due}`);
  const base = E.toBase(f.total, f.currency);
  const over = base != null && base > settings.approvalLimit;
  add(!over, `Under the approval limit (${settings.approvalLimit.toLocaleString('en-GB')} ${settings.baseCurrency})`, base != null ? `≈ ${E.money(base, settings.baseCurrency)}` : '', false);
  const dup = E.findDuplicate(f, log);
  return { checks, dup, over, base };
};

/* ---------- 5. decision + payloads ---------- */
E.process = (f, log, settings = E.SETTINGS) => {
  if (!f.isInvoice) return { status: 'Skipped', why: ['Not an invoice: no invoice number or total found'], f };
  const v = E.validate(f, log, settings);
  const acct = E.account(f);
  const failed = v.checks.filter(c => !c.ok);
  let status = 'Ready', why = [];
  if (v.dup) { status = 'Duplicate'; why = [`Already in the log (${v.dup.kind}): ${v.dup.of.vendor} ${v.dup.of.number}, logged ${v.dup.of.loggedAt}`]; }
  else if (failed.length) { status = 'Needs review'; why = failed.map(c => c.label.replace(/^Under the/, 'Over the') + (c.detail ? `: ${c.detail}` : '')); }
  else if (acct.code === '6999') { status = 'Needs review'; why = ['No expense account matched; a person picks one']; }
  else why = ['All checks passed'];
  return { status, why, f, v, acct };
};

E.xeroBill = (f, acct) => ({
  Type: 'ACCPAY',
  Contact: { Name: f.vendor, TaxNumber: f.vendorTaxId || undefined },
  InvoiceNumber: f.number,
  Date: f.date, DueDate: f.due || undefined,
  CurrencyCode: f.currency,
  LineAmountTypes: 'Exclusive',
  Status: 'DRAFT',
  LineItems: (f.lines.length ? f.lines : [{ description: 'Invoice ' + f.number, qty: 1, unitPrice: f.subtotal ?? f.total, amount: f.subtotal ?? f.total }]).map(l => ({ Description: l.description, Quantity: l.qty, UnitAmount: l.unitPrice, AccountCode: acct.code, TaxType: f.tax ? 'INPUT' : 'NONE' }))
});
E.qboBill = (f, acct) => ({
  VendorRef: { name: f.vendor },
  DocNumber: f.number,
  TxnDate: f.date, DueDate: f.due || undefined,
  CurrencyRef: { value: f.currency },
  Line: (f.lines.length ? f.lines : [{ description: 'Invoice ' + f.number, amount: f.subtotal ?? f.total }]).map(l => ({ DetailType: 'AccountBasedExpenseLineDetail', Amount: l.amount, Description: l.description, AccountBasedExpenseLineDetail: { AccountRef: { name: `${acct.code} ${acct.name}` } } })),
  TxnTaxDetail: f.tax ? { TotalTax: f.tax } : undefined
});
E.logRow = (r, at) => ({ key: E.key(r.f), vendorKey: E.key(r.f).split('|')[0], loggedAt: at, source: r.f.source, vendor: r.f.vendor, number: r.f.number, date: r.f.date, due: r.f.due, currency: r.f.currency, total: r.f.total, account: r.acct ? r.acct.code : '', status: r.status });

/* ---------- PDF text -> lines (used when someone drops a real PDF into the demo) ---------- */
// Groups pdf.js text items into lines by their y position and keeps wide gaps as column breaks.
E.pdfItemsToText = items => {
  const rows = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const x = it.transform[4], y = Math.round(it.transform[5]);
    let row = rows.find(r => Math.abs(r.y - y) <= 2);
    if (!row) rows.push(row = { y, parts: [] });
    row.parts.push({ x, w: it.width || it.str.length * 5, s: it.str });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map(r => {
    r.parts.sort((a, b) => a.x - b.x);
    let out = '', end = null;
    for (const p of r.parts) { if (end != null) out += (p.x - end > 12 ? '    ' : (p.x - end > 1 ? ' ' : '')); out += p.s; end = p.x + p.w; }
    return out;
  }).join('\n');
};

if (typeof module !== 'undefined') module.exports = E;
