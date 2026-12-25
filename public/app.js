import { costAt, curve, cliffs, money } from './engine.js';
import { SAMPLES } from './samples.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
const MIN = 200;
const MAX = 9000;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const state = { sample: 0, text: '', reading: null, month: 5, notice: false };
let points = [];      // [{month,total}] for the current reading
let geo = null;       // chart geometry
let marks = [];       // highlighted spans in the contract
let job = 0;          // ignores answers that arrive after the person moved on
let want = 5;         // the month the person picked, kept while a shorter term is being typed
let askJob = 0;
let askRule = null;

/* ---------- small helpers: text only ever goes in through textContent ---------- */
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  n.append(...kids);
  return n;
}
function svg(tag, props = {}, text) {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(props)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
}
const cash = (n) => money(state.reading?.currency || 'RM', n);
const months = (n) => `${n} month${n === 1 ? '' : 's'}`;
const count = (n) => n.toLocaleString('en-US');
const opts = () => ({ gaveNotice: state.notice });
const lastMonth = () => Math.max(1, points.length - 1);
const fact = (k) => Number(state.reading?.facts?.[k]?.value) || 0;

/* Fill any gaps so a thin reading can never break the page. */
function tidy(raw) {
  const r = structuredClone(raw || {});
  r.currency ||= 'RM';
  r.facts ||= {};
  for (const k of ['monthly_amount', 'deposit', 'term_months']) {
    r.facts[k] = { value: Number(r.facts[k]?.value) || 0, quote: String(r.facts[k]?.quote || ''), check: r.facts[k]?.check === true };
  }
  r.rules = (Array.isArray(r.rules) ? r.rules : []).map((x, i) => ({ ...x, id: String(x.id || `r${i + 1}`), enabled: x.enabled !== false }));
  // A window that ends with the term should still do so if the person corrects the term.
  const term = r.facts.term_months.value;
  for (const x of r.rules) if (term && x.to_month >= term) x.to_month = 0;
  r.unclear = Array.isArray(r.unclear) ? r.unclear : [];
  r.rejected = Number(r.rejected) || 0;
  return r;
}

/* ---------- finding a quote in the original text, whatever its spacing ---------- */
function flatten(text) {
  let out = '';
  const at = [];
  let i = 0;
  for (const ch of text) {
    let c = ch;
    if (/[\u200B-\u200D\u2060\uFEFF\u00AD]/.test(c)) { i += ch.length; continue; }
    if (/\s/.test(c)) c = ' ';
    else if (/[\u2018\u2019\u201A\u201B\u2032\u00B4`]/.test(c)) c = "'";
    else if (/[\u201C\u201D\u201E\u201F\u2033\u00AB\u00BB]/.test(c)) c = '"';
    else if (/[\u2010-\u2015\u2212]/.test(c)) c = '-';
    else c = c.toLowerCase();
    if (!(c === ' ' && (out === '' || out.endsWith(' ')))) {
      for (let k = 0; k < c.length; k++) at.push(i);
      out += c;
    }
    i += ch.length;
  }
  return { out, at };
}
function locate(flat, quote) {
  const q = flatten(String(quote || '')).out.trim();
  if (q.length < 4) return null;
  const s = flat.out.indexOf(q);
  return s < 0 ? null : [flat.at[s], flat.at[s + q.length - 1] + 1];
}

function renderContract() {
  const box = $('contractText');
  const { text, reading } = state;
  const flat = flatten(text);
  const spans = [];
  for (const r of reading.rules) {
    const hit = locate(flat, r.quote);
    if (hit) spans.push({ from: hit[0], to: hit[1], rule: r.id });
  }
  for (const u of reading.unclear) {
    const hit = locate(flat, u.quote);
    if (hit) spans.push({ from: hit[0], to: hit[1], vague: u.why || 'Unclear' });
  }
  const cuts = [...new Set([0, text.length, ...spans.flatMap((s) => [s.from, s.to])])].sort((a, b) => a - b);
  const seen = new Set();
  box.replaceChildren();
  marks = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const part = text.slice(cuts[i], cuts[i + 1]);
    const on = spans.filter((s) => s.from <= cuts[i] && s.to >= cuts[i + 1]);
    const ids = on.filter((s) => s.rule).map((s) => s.rule);
    if (!on.length) { box.append(part); continue; }
    if (!ids.length) {
      box.append(el('span', { class: 'hl vague', title: `Unclear: ${on[0].vague}`, text: part }));
      continue;
    }
    const m = el('span', { class: 'hl', text: part, title: 'Show this on the receipt' });
    if (ids.some((id) => !seen.has(id))) { m.tabIndex = 0; m.setAttribute('role', 'button'); }
    ids.forEach((id) => seen.add(id));
    const go = () => showLine(ids);
    m.addEventListener('click', go);
    m.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    marks.push({ node: m, ids });
    box.append(m);
  }
  box.scrollTop = 0;
}

function pulse(node) {
  node.classList.remove('pulse');
  void node.offsetWidth;
  node.classList.add('pulse');
  setTimeout(() => node.classList.remove('pulse'), 1200);
}
const glide = () => (calm.matches ? 'auto' : 'smooth');

function showClause(id) {
  const hits = marks.filter((m) => m.ids.includes(id));
  if (!hits.length) return;
  const box = $('contractText');
  const b = box.getBoundingClientRect();
  const top = hits[0].node.getBoundingClientRect().top - b.top + box.scrollTop;
  box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: glide() });
  if (b.top > innerHeight - 160 || b.bottom < 160) box.scrollIntoView({ block: 'center', behavior: glide() });
  hits.forEach((m) => pulse(m.node));
}
function showLine(ids) {
  const rows = [...$('lines').children].filter((li) => ids.includes(li.dataset.rule));
  if (!rows.length) return;
  const row = rows.find((r) => !r.classList.contains('idle')) || rows[0];
  row.scrollIntoView({ block: 'center', behavior: glide() });
  pulse(row);
}

/* ---------- chart ---------- */
function niceTop(max) {
  if (max <= 0) return { top: 1000, step: 500 };
  const rough = max / 4;
  const p = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 3, 4, 5, 10].map((k) => k * p).find((s) => s >= rough);
  return { top: Math.ceil(max / step) * step, step };
}

function drawChart() {
  const box = $('chartBox');
  const W = box.clientWidth;
  const H = box.clientHeight;
  if (!W || !H || !points.length) return;
  const { top, step } = niceTop(Math.max(...points.map((p) => p.total)));
  const L = 16 + Math.max(...[top, step].map((n) => count(n).length)) * 8;
  const R = W - 6;
  const T = 48;
  const B = H - 46;
  const n = points.length;
  const bw = (R - L) / n;
  const x = (m) => L + m * bw;
  const y = (v) => B - (v / top) * (B - T);
  geo = { L, R, T, B, W, bw, x, y, n };

  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true', focusable: 'false' });
  for (let v = 0; v <= top + step / 2; v += step) {
    root.append(svg('line', { class: v ? 'grid' : 'base', x1: L, x2: R, y1: y(v), y2: y(v) }));
    root.append(svg('text', { x: L - 8, y: y(v) + 5, 'text-anchor': 'end' }, count(v)));
  }
  root.append(svg('text', { x: L - 8, y: T - 16, 'text-anchor': 'end' }, state.reading.currency));

  let d = `M${x(0)} ${y(points[0].total)}`;
  points.forEach((p, i) => { d += `${i ? `V${y(p.total)}` : ''}H${x(i + 1)}`; });
  root.append(svg('path', { class: 'area', d: `${d}V${B}H${x(0)}Z` }));
  root.append(svg('rect', { class: 'now', id: 'nowBar', x: 0, y: 0, width: bw, height: 0 }));
  root.append(svg('path', { class: 'step', d }));
  points.forEach((p, i) => {
    if (p.total <= 0) root.append(svg('line', { class: 'free', x1: x(i), x2: x(i + 1), y1: B, y2: B }));
  });

  const gap = [1, 2, 3, 6, 12, 24].find((g) => g * bw >= 30) || 24;
  for (let m = 0; m < n; m += gap) {
    root.append(svg('text', { x: x(m) + bw / 2, y: B + 20, 'text-anchor': 'middle' }, String(m)));
  }
  root.append(svg('text', { x: (L + R) / 2, y: B + 40, 'text-anchor': 'middle' }, 'Months completed when you leave'));

  const placed = [];
  for (const c of cliffs(state.reading, opts())) {
    const label = `\u2212${cash(c.saves)}${W < 560 ? '' : ` at month ${c.month}`}`;
    const w = label.length * 7.6;
    const right = x(c.month) + 10 + w <= R;
    const x0 = right ? x(c.month) + 10 : x(c.month) - 10 - w;
    const yy = Math.max(T + 14, y(c.before) + (right ? 16 : -10));
    if (x0 < L || c.saves < top * 0.08) continue;
    if (placed.some((q) => x0 < q.x1 && x0 + w > q.x0 && Math.abs(q.y - yy) < 20)) continue;
    placed.push({ x0, x1: x0 + w, y: yy });
    root.append(svg('text', { class: 'drop', x: right ? x0 : x0 + w, y: yy, 'text-anchor': right ? 'start' : 'end' }, label));
  }

  root.append(svg('line', { class: 'pole', id: 'pole', y1: 34, y2: B }));
  root.append(svg('circle', { class: 'dot', id: 'dot', r: 7 }));
  const sign = svg('g', { id: 'sign' });
  sign.append(svg('rect', { class: 'sign', width: 84, height: 36, rx: 4 }));
  const g = svg('use', { href: '#exit-glyph', x: 8, y: 6, width: 32, height: 24, class: 'sign-glyph' });
  sign.append(g, svg('text', { class: 'sign-text', id: 'signText', x: 61, y: 25, 'text-anchor': 'middle' }));
  root.append(sign);
  box.replaceChildren(root);

  const range = $('month');
  range.style.marginLeft = `${L + bw / 2 - 12}px`;
  range.style.width = `${R - L - bw + 24}px`;
  moveHandle();
}

function moveHandle() {
  if (!geo || !$('pole')) return;
  const v = points[state.month]?.total || 0;
  const cx = geo.x(state.month) + geo.bw / 2;
  $('pole').setAttribute('x1', cx);
  $('pole').setAttribute('x2', cx);
  $('dot').setAttribute('cx', cx);
  $('dot').setAttribute('cy', geo.y(v));
  $('dot').classList.toggle('zero', v <= 0);
  $('nowBar').setAttribute('x', geo.x(state.month));
  $('nowBar').setAttribute('y', geo.y(v));
  $('nowBar').setAttribute('height', Math.max(0, geo.B - geo.y(v)));
  $('sign').setAttribute('transform', `translate(${Math.min(geo.W - 84, Math.max(0, cx - 42))} 0)`);
  $('signText').textContent = String(state.month);
}

function wireDrag() {
  const box = $('chartBox');
  let held = false;
  const to = (e) => {
    if (!geo) return;
    const px = e.clientX - box.getBoundingClientRect().left;
    setMonth(Math.floor((px - geo.L) / geo.bw));
  };
  box.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    held = true;
    box.setPointerCapture(e.pointerId);
    $('month').focus({ preventScroll: true });
    e.preventDefault();
    to(e);
  });
  box.addEventListener('pointermove', (e) => { if (held) to(e); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(t, () => { held = false; });
}

/* ---------- receipt and total ---------- */
function nextCliff() {
  const now = points[state.month]?.total || 0;
  let best = null;
  for (let m = state.month + 1; m < points.length; m++) {
    const drop = points[m - 1].total - points[m].total;
    const saves = Math.round((now - points[m].total) * 100) / 100;
    if (drop > 0 && saves > 0 && (!best || drop > best.drop)) best = { month: m, drop, saves };
  }
  return best;
}

/* Why a rule adds nothing right now. A missing number must not look like a free exit. */
function whyIdle(rule) {
  const { month, notice } = state;
  const to = rule.to_month || lastMonth();
  if (month >= lastMonth() || month < rule.from_month || month >= to) return 'Not charged at this month';
  if (rule.type === 'notice' && notice) return 'Not charged: you gave proper notice';
  const needs = rule.type === 'deposit' ? 'deposit' : ['monthly_multiple', 'remaining_months', 'notice'].includes(rule.type) ? 'monthly_amount' : '';
  if (needs && !fact(needs)) return `Applies, but the ${needs === 'deposit' ? 'deposit' : 'monthly amount'} is missing. Type it in below.`;
  return 'Comes to nothing at this month';
}

function lineRow(rule, line, kind) {
  const amount = kind === 'idle' ? cash(0) : cash(line?.amount || 0);
  const label = rule.label || 'Charge';
  const li = el('li', { class: `line ${kind}`, 'data-rule': rule.id });
  const body = el('div', {},
    el('button', { type: 'button', class: 'line-label', 'data-key': `label-${rule.id}`, title: 'Show the clause', text: label }),
    el('p', { class: 'formula', text: kind === 'idle' ? whyIdle(rule) : kind === 'off' ? 'Switched off by you' : line.formula || '' }));
  const extras = el('div', { class: 'extras' });
  if (rule.status === 'check') extras.append(el('span', { class: 'tag', text: 'Not confirmed by the quoted words: check it' }));
  if (kind === 'due') {
    extras.append(el('button', { type: 'button', class: 'link', 'data-key': `ask-${rule.id}`, text: 'Ask them to change it',
      onclick: (e) => { e.stopPropagation(); ask(rule, line.amount); } }));
  }
  if (extras.childNodes.length) body.append(extras);
  li.append(
    el('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(rule.enabled !== false),
      'aria-label': `Count ${label}`, 'data-key': `switch-${rule.id}`,
      onclick: (e) => { e.stopPropagation(); rule.enabled = rule.enabled === false; recompute(); } }),
    body, el('span', { class: 'amount', text: amount }));
  li.addEventListener('click', () => showClause(rule.id));
  return li;
}

function renderReceipt(now) {
  const list = $('lines');
  const key = document.activeElement?.closest?.('#lines') ? document.activeElement.dataset.key : null;
  const due = new Map(now.lines.map((l) => [String(l.id), l]));
  const all = { ...state.reading, rules: state.reading.rules.map((r) => ({ ...r, enabled: true })) };
  const would = new Map(costAt(all, state.month, opts()).lines.map((l) => [String(l.id), l]));
  const rows = { due: [], off: [], idle: [] };
  for (const r of state.reading.rules) {
    const kind = r.enabled === false ? 'off' : due.has(r.id) ? 'due' : 'idle';
    rows[kind].push(lineRow(r, kind === 'off' ? would.get(r.id) : due.get(r.id), kind));
  }
  list.replaceChildren(...rows.due, ...rows.off, ...rows.idle);
  if (key) list.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  $('receiptTotal').textContent = cash(now.total);
  $('receiptTotal').classList.toggle('zero', now.total <= 0);
}

function update() {
  const { reading, month } = state;
  if (!reading) return;
  const now = costAt(reading, month, opts());
  const full = month >= lastMonth();
  $('sentence').textContent = full ? `Stay the full ${months(month)} and you pay`
    : month === 0 ? 'Leave in the first month and you pay' : `Leave after month ${month} and you pay`;
  $('total').textContent = cash(now.total);
  $('total').style.setProperty('--fit', Math.min(1, 9.5 / cash(now.total).length));
  $('total').classList.toggle('zero', now.total <= 0);
  $('receiptWhen').textContent = full ? 'Full term served' : `Leaving after ${months(month)}`;
  const range = $('month');
  range.value = month;
  range.setAttribute('aria-valuetext', `Month ${month}, you pay ${cash(now.total)}`);

  const c = nextCliff();
  $('cliff').hidden = !c;
  if (c) {
    const wait = c.month - month;
    $('cliff').textContent = `Wait ${wait} more month${wait === 1 ? '' : 's'} and save ${cash(c.saves)}`;
    $('cliff').dataset.month = c.month;
  }
  const gaps = !full && reading.rules.some((r) => r.enabled === false || whyIdle(r).includes('is missing'));
  const bill = { tenancy: 'the rent', subscription: 'the monthly fee' }[reading.kind];
  $('cliffNote').textContent = c ? (bill ? `Off the leaving charges. You still pay ${bill} while you wait.` : 'Off the leaving charges.')
    : now.total > 0 ? 'Waiting does not make it cheaper.'
    : gaps ? 'Some charges are not counted here. See the receipt.' : 'Nothing to pay for leaving at this point.';
  if (reading.rejected) $('cliffNote').textContent += ` ${reading.rejected} ${reading.rejected === 1 ? 'clause was' : 'clauses were'} left out because the quote didn't match, so the real cost may be higher.`;

  const active = new Set(now.lines.map((l) => String(l.id)));
  marks.forEach((m) => m.node.classList.toggle('active', m.ids.some((id) => active.has(id))));
  renderReceipt(now);
  moveHandle();
}

/* A rule, a fact or the notice box changed: new curve, new chart. */
function recompute() {
  points = curve(state.reading, opts());
  $('month').max = lastMonth();
  state.month = Math.min(want, lastMonth());
  drawChart();
  update();
}

function setMonth(n) {
  const m = Math.min(lastMonth(), Math.max(0, Math.round(Number(n) || 0)));
  want = m;
  if (m === state.month) return;
  state.month = m;
  update();
}
function setNotice(on) {
  state.notice = Boolean(on);
  $('notice').checked = state.notice;
  recompute();
}

/* ---------- facts, unclear clauses, source ---------- */
function renderFacts() {
  const { reading } = state;
  const monthly = { tenancy: 'Monthly rent', job: 'Monthly salary', subscription: 'Monthly fee' }[reading.kind] || 'Monthly amount';
  const defs = [
    ['monthly_amount', `${monthly} (${reading.currency})`, 10000000],
    ['deposit', `Deposit (${reading.currency})`, 10000000],
    ['term_months', 'Term (months)', 120],
  ];
  $('facts').replaceChildren(...defs.map(([k, label, max]) => {
    const hint = el('p', { id: `hint-${k}` });
    const say = (edited) => {
      const f = reading.facts[k];
      hint.textContent = edited ? 'Changed by you'
        : f.check ? `Not in the quoted words, check it: "${f.quote}"`
        : f.quote ? 'Read from the contract'
        : k === 'term_months' && !f.value ? 'Not found, so the chart shows 24 months' : 'Not found in the contract';
    };
    say(false);
    const input = el('input', { type: 'number', id: `fact-${k}`, min: 0, max, step: k === 'term_months' ? 1 : 'any', inputmode: 'decimal', 'aria-describedby': `hint-${k}` });
    input.value = fact(k);
    input.addEventListener('input', () => {
      let v = Math.min(max, Math.max(0, Number(input.value) || 0));
      if (k === 'term_months') v = Math.round(v);
      reading.facts[k].value = v;
      say(true);
      recompute();
    });
    input.addEventListener('change', () => { input.value = fact(k); });
    return el('div', { class: 'fact' }, el('label', { for: `fact-${k}`, text: label }), input, hint);
  }));
}

function renderAround() {
  const { reading } = state;
  const none = reading.rules.length === 0;
  $('emptyBox').hidden = !none;
  $('charges').hidden = none;
  $('contractTitle').textContent = reading.title || 'Contract';
  $('unclearBox').hidden = !reading.unclear.length;
  $('unclear').replaceChildren(...reading.unclear.map((u) => el('li', {}, el('q', { text: u.quote || '' }), el('p', { text: u.why || '' }))));
  $('checked').textContent = `Quotes checked against the contract: ${reading.rules.length} found, ${reading.rejected} thrown away`;
  const model = reading.model || 'the AI';
  $('sourceLabel').textContent = reading.source === 'live' ? `Read just now by ${model}`
    : reading.source === 'cache' ? `Read earlier by ${model}` : 'Sample contract written for this demo, saved gpt-oss-120b reading';
  $('reread').hidden = state.sample === null;
}

function show(text, raw, sample) {
  state.text = text;
  state.reading = tidy(raw);
  state.sample = sample;
  closeAsk();
  $('pasteView').hidden = true;
  $('workView').hidden = false;
  setPressed(sample === null ? 'paste' : sample);
  renderAround();
  renderContract();
  renderFacts();
  recompute();
}

function loadSample(i, month = 5) {
  const s = SAMPLES[i] || SAMPLES[0];
  job++;
  setReread('');
  setPasteBusy(false);
  state.notice = false;
  $('notice').checked = false;
  want = Math.max(0, Math.round(Number(month) || 0));
  show(s.text, s.reading, SAMPLES.indexOf(s));
}

/* ---------- calls to the Worker ---------- */
async function post(url, body, seconds) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), seconds * 1000);
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: stop.signal });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || data.error) {
      throw new Error(typeof data?.error === 'string' ? data.error
        : res.status === 429 ? 'Too many readings just now. Wait a minute, then try again.' : 'The reading service did not answer properly. Try again.');
    }
    return data;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('That took too long, so it was stopped. Try again.');
    if (e instanceof TypeError) throw new Error('Could not reach the server. Check your connection and try again.');
    throw e;
  } finally { clearTimeout(timer); }
}

function setReread(msg, bad = false) {
  $('rereadStatus').textContent = msg;
  $('rereadStatus').classList.toggle('bad', bad);
  $('reread').disabled = Boolean(msg) && !bad;
}
async function reread() {
  const mine = ++job;
  const { text, sample } = state;
  setReread('Reading the contract again. The AI finds the clauses, then code checks each quote.');
  try {
    const r = await post('/api/read', { text, fresh: state.reading.source !== 'saved' }, 65);
    if (mine !== job) return;
    setReread('');
    show(text, r, sample);
  } catch (e) {
    if (mine === job) setReread(`${e.message} The earlier reading is still showing.`, true);
  }
}

let ticker = 0;
function setPasteBusy(on, chars = 0) {
  clearInterval(ticker);
  const box = $('pasteStatus');
  $('pasteGo').disabled = on;
  $('pasteText').readOnly = on;
  box.classList.remove('bad');
  box.replaceChildren();
  if (!on) return;
  const began = Date.now();
  const clock = el('span', { 'aria-hidden': 'true' });
  box.append(el('span', { text: `Reading ${count(chars)} characters. The AI is looking for clauses that charge you for leaving, then code checks each quote against your text. ` }), clock);
  ticker = setInterval(() => { clock.textContent = `${Math.round((Date.now() - began) / 1000)} s`; }, 1000);
}
function pasteError(msg) {
  setPasteBusy(false);
  $('pasteStatus').classList.add('bad');
  $('pasteStatus').textContent = msg;
}
function countPaste() {
  const n = $('pasteText').value.trim().length;
  const bad = n > MAX;
  $('pasteCount').textContent = n && n < MIN ? `${count(n)} of ${count(MAX)} characters, ${count(MIN - n)} more needed`
    : bad ? `${count(n)} characters, ${count(n - MAX)} too many` : `${count(n)} of ${count(MAX)} characters`;
  $('pasteCount').classList.toggle('bad', bad);
  return n;
}
function openPaste() {
  job++;
  setReread('');
  setPasteBusy(false);
  $('workView').hidden = true;
  $('pasteView').hidden = false;
  setPressed('paste');
  $('pasteGo').textContent = 'Read my contract';
  countPaste();
  $('pasteText').focus();
}
async function readPaste(e) {
  e.preventDefault();
  if ($('pasteGo').disabled) return;
  const n = countPaste();
  if (n < MIN) { pasteError(`Paste at least ${MIN} characters so there is something to read.`); $('pasteText').focus(); return; }
  if (n > MAX) { pasteError(`That is over ${count(MAX)} characters. Keep the parts about leaving, deposit, notice and term.`); $('pasteText').focus(); return; }
  const mine = ++job;
  const text = $('pasteText').value.trim();
  setPasteBusy(true, n);
  try {
    const r = await post('/api/read', { text }, 65);
    if (mine !== job) return;
    setPasteBusy(false);
    want = 5;
    state.notice = false;
    $('notice').checked = false;
    show(text, r, null);
    scrollTo(0, 0);
    ($('emptyBox').hidden ? $('month') : $('contractText')).focus({ preventScroll: true });
  } catch (err) {
    if (mine !== job) return;
    pasteError(`${err.message} Your text is still here.`);
    $('pasteGo').textContent = 'Try again';
  }
}

function closeAsk() { askJob++; askRule = null; $('askPanel').hidden = true; }
async function ask(rule, amount, month = state.month) {
  const mine = ++askJob;
  askRule = { rule, amount, month };
  const body = $('askBody');
  $('askPanel').hidden = false;
  $('askTitle').textContent = `Ask them to change: ${rule.label || 'this clause'}`;
  body.classList.remove('bad');
  body.textContent = 'Writing a short, polite message.';
  $('askCopy').hidden = true;
  $('askWarn').hidden = true;
  $('askRetry').hidden = true;
  $('askPanel').scrollIntoView({ block: 'nearest', behavior: glide() });
  try {
    const { reading } = state;
    const r = await post('/api/ask', { rule: { label: rule.label, quote: rule.quote, plain: rule.plain }, kind: reading.kind, month, amount, currency: reading.currency }, 45);
    if (mine !== askJob) return;
    if (!r.message) throw new Error('No message came back. Try again.');
    body.textContent = String(r.message);
    const extra = Array.isArray(r.newNumbers) ? r.newNumbers : [];
    $('askWarn').hidden = !extra.length;
    $('askWarn').textContent = `Check before sending: the AI wrote ${extra.join(', ')}, which is not in the clause or your sums.`;
    $('askCopy').textContent = 'Copy';
    $('askCopy').hidden = false;
  } catch (e) {
    if (mine !== askJob) return;
    body.classList.add('bad');
    body.textContent = e.message;
    $('askRetry').hidden = false;
  }
  $('askPanel').scrollIntoView({ block: 'nearest', behavior: glide() });
}
async function copyAsk() {
  const b = $('askCopy');
  try {
    await navigator.clipboard.writeText($('askBody').textContent);
    b.textContent = 'Copied';
  } catch {
    getSelection().selectAllChildren($('askBody'));
    b.textContent = 'Selected: press Ctrl+C';
  }
  setTimeout(() => { b.textContent = 'Copy'; }, 2200);
}

/* ---------- start ---------- */
function setPressed(which) {
  for (const b of $('picker').children) b.setAttribute('aria-pressed', String(b.dataset.pick === String(which)));
}
$('picker').append(
  ...SAMPLES.map((s, i) => el('button', { type: 'button', class: 'pick', 'data-pick': i, title: s.blurb || '', text: s.name, onclick: () => loadSample(i) })),
  el('button', { type: 'button', class: 'pick', 'data-pick': 'paste', text: 'Paste your own', onclick: openPaste }));
$('month').addEventListener('input', (e) => setMonth(e.target.value));
$('notice').addEventListener('change', (e) => setNotice(e.target.checked));
$('cliff').addEventListener('click', () => { setMonth($('cliff').dataset.month); $('month').focus({ preventScroll: true }); });
$('reread').addEventListener('click', reread);
$('pasteForm').addEventListener('submit', readPaste);
$('pasteText').addEventListener('input', () => { countPaste(); $('pasteGo').textContent = 'Read my contract'; });
$('askClose').addEventListener('click', closeAsk);
$('askCopy').addEventListener('click', copyAsk);
$('askRetry').addEventListener('click', () => askRule && ask(askRule.rule, askRule.amount, askRule.month));
wireDrag();
new ResizeObserver(drawChart).observe($('chartBox'));

window.LD = { setMonth, setNotice, loadSample: (i) => loadSample(i), get state() { return state; } };

const q = new URLSearchParams(location.search);
const wanted = q.has('month') && Number.isFinite(Number(q.get('month'))) ? Number(q.get('month')) : 5;
loadSample(Number(q.get('sample')) || 0, wanted);
