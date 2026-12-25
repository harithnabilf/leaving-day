// Leaving Day engine. Plain arithmetic and quote checking: no DOM, no Node APIs, no AI.
// Runs unchanged in the browser, in the Cloudflare Worker and in node --test.

export const RULE_TYPES = ['fixed', 'monthly_multiple', 'remaining_months', 'prorated', 'deposit', 'notice'];
const KINDS = ['tenancy', 'job', 'subscription', 'other'];
const SOURCES = ['live', 'cache', 'saved'];
const DEFAULT_TERM = 24;
const MAX_MONTHS = 120;
const MAX_MONEY = 100_000_000;

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v.filter(isObject) : []);
const str = (v, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// ---------- text ----------

export function normalise(text) {
  return String(text ?? '')
    .replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '')
    .replace(/[\u2018\u2019\u201a\u201b\u2032\u00b4`]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f\u2033\u00ab\u00bb]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function quoteFound(contractText, quote) {
  if (typeof quote !== 'string') return false;
  const q = normalise(quote);
  return q.length >= 8 && normalise(contractText).includes(q);
}

const UNITS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const WORDS = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  half: 50, full: 100, all: 100, entire: 100, whole: 100,
};
UNITS.forEach((w, i) => { WORDS[w] = i + 1; });
const TOKEN = new RegExp(
  '\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?' +
  `|\\b(twenty|thirty|forty|fifty|sixty)[- ](${UNITS.join('|')})\\b` +
  `|\\b(${Object.keys(WORDS).join('|')})\\b`, 'g');

export function numbersIn(text) {
  const out = [];
  for (const m of normalise(text).matchAll(TOKEN)) {
    if (m[1]) out.push(WORDS[m[1]] + WORDS[m[2]]);
    else if (m[3]) out.push(WORDS[m[3]]);
    else out.push(Number(m[0].replace(/,/g, '')));
  }
  return out;
}

export function money(currency, n) {
  const v = round2(Number(n) || 0);
  const [whole, cents] = Math.abs(v).toFixed(2).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${v < 0 ? '-' : ''}${currency || 'RM'} ${grouped}${cents === '00' ? '' : `.${cents}`}`;
}

// ---------- arithmetic ----------

// Accepts 1800, "1,800", "RM 1,800.00", "24 months", "twelve". Anything else is 0.
function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v !== 'string') return 0;
  if (/^\s*-/.test(v)) return 0;
  return numbersIn(v)[0] ?? 0;
}
const clamp = (v, max) => Math.min(Math.max(toNumber(v), 0), max);
const factOf = (reading, key) => clamp(reading?.facts?.[key]?.value, key === 'term_months' ? MAX_MONTHS : MAX_MONEY);
const termOf = (reading) => Math.round(factOf(reading, 'term_months')) || DEFAULT_TERM;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function charge(rule, m, ctx) {
  const { term, monthly, deposit, cur, gaveNotice } = ctx;
  const amount = clamp(rule.amount, MAX_MONEY);
  const multiple = clamp(rule.multiple, MAX_MONTHS);
  const percent = clamp(rule.percent, 100);
  const over = clamp(rule.over_months, MAX_MONTHS);
  switch (rule.type) {
    case 'fixed':
      return [amount, `${money(cur, amount)} flat`];
    case 'monthly_multiple':
      return [multiple * monthly, `${multiple} × ${money(cur, monthly)}`];
    case 'remaining_months': {
      const left = plural(term - m, 'month');
      return [(percent / 100) * monthly * (term - m),
        `${percent === 100 ? '' : `${percent}% × `}${money(cur, monthly)} × ${left} left`];
    }
    case 'prorated': {
      const left = Math.max(0, over - m);
      return [over ? (amount * left) / over : 0, `${money(cur, amount)} × ${left}/${over} months`];
    }
    case 'deposit':
      return [(percent / 100) * deposit, `${percent}% of ${money(cur, deposit)} deposit`];
    case 'notice':
      return [gaveNotice ? 0 : multiple * monthly, `${multiple} × ${money(cur, monthly)}, no notice given`];
    default:
      return [0, ''];
  }
}

export function costAt(reading, month, { gaveNotice = false } = {}) {
  const term = termOf(reading);
  const m = Math.max(0, Math.floor(Number(month) || 0));
  if (m >= term) return { total: 0, lines: [] };
  const ctx = {
    term, gaveNotice,
    monthly: factOf(reading, 'monthly_amount'),
    deposit: factOf(reading, 'deposit'),
    cur: str(reading?.currency) || 'RM',
  };
  const lines = [];
  for (const rule of list(reading?.rules)) {
    if (rule.enabled === false) continue;
    const from = clamp(rule.from_month, MAX_MONTHS);
    const to = clamp(rule.to_month, MAX_MONTHS) || term;
    if (m < from || m >= to) continue;
    const [raw, formula] = charge(rule, m, ctx);
    const amount = round2(raw);
    if (amount > 0) lines.push({ id: rule.id, label: rule.label, amount, formula, quote: rule.quote });
  }
  return { total: round2(lines.reduce((sum, l) => sum + l.amount, 0)), lines };
}

export function curve(reading, opts = {}) {
  return Array.from({ length: termOf(reading) + 1 }, (_, month) => ({ month, total: costAt(reading, month, opts).total }));
}

export function cliffs(reading, opts = {}) {
  const points = curve(reading, opts);
  return points.slice(1)
    .map((p, i) => ({ month: p.month, before: points[i].total, after: p.total, saves: round2(points[i].total - p.total) }))
    .filter((c) => c.saves > 0)
    .sort((a, b) => b.saves - a.saves || a.month - b.month)
    .slice(0, 3);
}

// ---------- checking what the AI said ----------

// The one number each rule type is charged on. It has to be visible in the rule's own quote.
const KEY_NUMBER = {
  fixed: 'amount', prorated: 'amount', monthly_multiple: 'multiple', notice: 'multiple',
  remaining_months: 'percent', deposit: 'percent',
};

function statusOf(rule) {
  const value = rule[KEY_NUMBER[rule.type]];
  if (!(value > 0)) return 'check';
  if (rule.type === 'prorated' && !rule.over_months) return 'check';
  if (rule.to_month && rule.to_month <= rule.from_month) return 'check'; // window that can never apply
  const quote = normalise(rule.quote).replace(/^\d+(\.\d+)*[.)]\s+/, ''); // a clause number is not evidence
  if (quote.length > 400) return 'check'; // too long a passage to prove one number
  // "all reasonable costs" must not count as 100 when the rule is a sum of money
  const words = ['fixed', 'prorated'].includes(rule.type) ? quote.replace(/\b(half|full|all|entire|whole)\b/g, '') : quote;
  if (numbersIn(words).some((n) => Math.abs(n - value) < 0.005)) return 'verified';
  if (value === 0.5 && KEY_NUMBER[rule.type] === 'multiple' && /\bhalf\b/.test(quote)) return 'verified';
  return 'check';
}

function sameCharge(a, b) {
  return ['type', 'amount', 'multiple', 'percent', 'from_month', 'to_month'].every((k) => a[k] === b[k])
    && normalise(a.quote) === normalise(b.quote);
}

export function verifyReading(contractText, raw) {
  const src = isObject(raw) ? raw : {};
  const facts = isObject(src.facts) ? src.facts : {};
  let rejected = 0;
  const quoted = (item) => {
    const ok = quoteFound(contractText, item.quote);
    if (!ok) rejected += 1;
    return ok;
  };
  const fact = (key, max, whole) => {
    const f = isObject(facts[key]) ? facts[key] : {};
    if (!quoteFound(contractText, f.quote)) return { value: 0, quote: '' };
    const value = clamp(f.value, max);
    const shown = whole ? Math.round(value) : round2(value);
    // Kept, because "two years" is a fair quote for 24, but flagged so the person looks.
    return { value: shown, quote: f.quote.trim(), check: shown > 0 && !numbersIn(f.quote).includes(shown) };
  };
  const months = (v) => Math.round(clamp(v, MAX_MONTHS));

  const rules = list(src.rules)
    .filter((r) => RULE_TYPES.includes(r.type))
    .filter(quoted)
    .map((r, i) => {
      const rule = {
        id: `r${i + 1}`,
        label: str(r.label, 80) || 'Charge for leaving',
        type: r.type,
        amount: round2(clamp(r.amount, MAX_MONEY)),
        multiple: round2(clamp(r.multiple, MAX_MONTHS)),
        percent: round2(clamp(r.percent, 100)),
        over_months: months(r.over_months),
        from_month: months(r.from_month),
        to_month: months(r.to_month),
        quote: r.quote.trim(),
        plain: str(r.plain, 400),
      };
      return { ...rule, status: statusOf(rule), enabled: true };
    })
    .filter((r, i, all) => all.findIndex((o) => sameCharge(o, r)) === i); // listed twice, charged once

  const unclear = list(src.unclear).filter(quoted).map((u) => ({ quote: u.quote.trim(), why: str(u.why, 400) }));

  return {
    title: str(src.title, 120) || 'Contract',
    kind: KINDS.includes(src.kind) ? src.kind : 'other',
    currency: str(src.currency, 8) || 'RM',
    facts: {
      term_months: fact('term_months', MAX_MONTHS, true),
      monthly_amount: fact('monthly_amount', MAX_MONEY),
      deposit: fact('deposit', MAX_MONEY),
    },
    rules,
    unclear,
    rejected,
    source: SOURCES.includes(src.source) ? src.source : 'live',
    model: str(src.model, 80),
  };
}
