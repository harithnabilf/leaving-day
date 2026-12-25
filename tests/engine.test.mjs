import test from 'node:test';
import assert from 'node:assert/strict';
import { costAt, curve, cliffs, normalise, quoteFound, numbersIn, verifyReading, money } from '../public/engine.js';

const base = (...rules) => ({
  currency: 'RM',
  facts: { term_months: { value: 24 }, monthly_amount: { value: 1000 }, deposit: { value: 2000 } },
  rules: rules.map((r, i) => ({ id: `r${i + 1}`, label: r.type, from_month: 0, to_month: 0, quote: 'q', enabled: true, ...r })),
});
const total = (reading, m, opts) => costAt(reading, m, opts).total;

test('fixed charges its amount only inside its window', () => {
  const r = base({ type: 'fixed', amount: 500, from_month: 3, to_month: 12 });
  assert.deepEqual([2, 3, 11, 12].map((m) => total(r, m)), [0, 500, 500, 0]);
});

test('to_month 0 runs until the term ends', () => {
  const r = base({ type: 'fixed', amount: 500 });
  assert.deepEqual([0, 23, 24].map((m) => total(r, m)), [500, 500, 0]);
});

test('monthly_multiple multiplies the monthly amount and shows its working', () => {
  const { lines } = costAt(base({ type: 'monthly_multiple', multiple: 2 }), 5);
  assert.equal(lines[0].amount, 2000);
  assert.equal(lines[0].formula, '2 × RM 1,000');
});

test('remaining_months charges a share of every month left', () => {
  const r = base({ type: 'remaining_months', percent: 50 });
  assert.equal(total(r, 4), 10000);
  assert.equal(total(r, 23), 500);
});

test('prorated falls to zero, never below, and survives over_months 0', () => {
  const r = base({ type: 'prorated', amount: 1200, over_months: 12 });
  assert.deepEqual([0, 6, 12, 18].map((m) => total(r, m)), [1200, 600, 0, 0]);
  assert.equal(total(base({ type: 'prorated', amount: 1200, over_months: 0 }), 3), 0);
  assert.equal(total(base({ type: 'prorated', amount: 100, over_months: 3 }), 1), 66.67);
});

test('deposit charges a share of the deposit', () => {
  assert.equal(total(base({ type: 'deposit', percent: 100 }), 1), 2000);
  assert.equal(total(base({ type: 'deposit', percent: 25 }), 1), 500);
});

test('notice is charged only when no notice was given', () => {
  const r = base({ type: 'notice', multiple: 2 });
  assert.equal(total(r, 5), 2000);
  assert.equal(total(r, 5, { gaveNotice: false }), 2000);
  assert.equal(total(r, 5, { gaveNotice: true }), 0);
});

test('disabled rules are left out and the total is the sum of the lines', () => {
  const r = base({ type: 'fixed', amount: 100 }, { type: 'fixed', amount: 40, enabled: false }, { type: 'deposit', percent: 10 });
  const { total: t, lines } = costAt(r, 1);
  assert.deepEqual(lines.map((l) => l.id), ['r1', 'r3']);
  assert.equal(t, 300);
});

test('serving the full term costs nothing', () => {
  const r = base({ type: 'fixed', amount: 9 }, { type: 'notice', multiple: 3 }, { type: 'deposit', percent: 100 });
  assert.deepEqual(costAt(r, 24), { total: 0, lines: [] });
  assert.equal(total(r, 99), 0);
});

test('curve covers month 0 to the term, or 24 months when the term is missing', () => {
  const r = base({ type: 'fixed', amount: 9 });
  assert.equal(curve(r).length, 25);
  r.facts.term_months.value = 6;
  assert.deepEqual(curve(r).map((p) => p.month), [0, 1, 2, 3, 4, 5, 6]);
  r.facts.term_months.value = 0;
  assert.equal(curve(r).length, 25);
});

test('cliffs finds the biggest drops, largest first, at most 3', () => {
  const r = base(
    { type: 'fixed', amount: 100, to_month: 3 }, { type: 'fixed', amount: 900, to_month: 12 },
    { type: 'fixed', amount: 300, to_month: 18 }, { type: 'fixed', amount: 200 });
  assert.deepEqual(cliffs(r), [
    { month: 12, before: 1400, after: 500, saves: 900 },
    { month: 18, before: 500, after: 200, saves: 300 },
    { month: 24, before: 200, after: 0, saves: 200 },
  ]);
  assert.deepEqual(cliffs(base()), []);
});

test('money shows cents only when there are any', () => {
  assert.equal(money('RM', 1800), 'RM 1,800');
  assert.equal(money('RM', 1234567.5), 'RM 1,234,567.50');
  assert.equal(money('RM', 0), 'RM 0');
  assert.equal(money('RM', 999), 'RM 999');
});

test('normalise and quoteFound ignore case, line breaks, curly quotes and dashes', () => {
  assert.equal(normalise('  The \u201cTenant\u2019s\u201d\n\t lock\u2013in\u00a0fee '), 'the "tenant\'s" lock-in fee');
  const text = 'The Tenant\u2019s deposit\n   is RM\u00a03,600 \u2014 non-refundable.';
  assert.ok(quoteFound(text, "the tenant's deposit is RM 3,600 - non-refundable"));
  assert.ok(!quoteFound(text, 'the tenant shall pay RM 9,000'));
  assert.ok(!quoteFound(text, 'RM 3,60'), 'shorter than 8 characters');
  for (const bad of [null, undefined, 42, {}, '', '        ']) assert.equal(quoteFound(text, bad), false);
  assert.equal(quoteFound(null, 'something long'), false);
});

test('numbersIn reads digits and words', () => {
  assert.deepEqual(numbersIn('RM 1,800.50 for 24 months, 12-month lock-in, 30%'), [1800.5, 24, 12, 30]);
  assert.deepEqual(numbersIn('Two (2) months, twenty-four months, sixty days'), [2, 2, 24, 60]);
  assert.deepEqual(numbersIn('half the fee; the full, entire, whole of all'), [50, 100, 100, 100, 100]);
  assert.deepEqual(numbersIn('someone often paid nothing'), []);
  assert.deepEqual(numbersIn(null), []);
});

const TEXT = `1. The term is 24 months. 2. Rent is RM 1,800 per month. 3. The deposit is RM 3,600.
4. The Tenant shall pay a penalty of RM 900 for leaving early. 5. The Tenant pays two months\u2019 rent without notice.
6. The deposit is forfeited in full. 7. The Tenant pays half a month's rent for cleaning. 8. Costs are as the Landlord decides.`;
const one = (r) => verifyReading(TEXT, { rules: [r] }).rules[0];

test('a quote that is not in the contract is rejected and counted', () => {
  const out = verifyReading(TEXT, {
    facts: { deposit: { value: 9999, quote: 'The deposit is RM 9,999' }, monthly_amount: { value: 1800, quote: 'Rent is RM 1,800 per month' } },
    rules: [
      { type: 'fixed', amount: 5000, quote: 'The Tenant shall pay RM 5,000 on leaving' },
      { type: 'fixed', amount: 900, quote: 'a penalty of RM 900 for leaving early' },
    ],
    unclear: [{ quote: 'an invented vague clause', why: 'x' }, { quote: 'Costs are as the Landlord decides', why: 'No limit.' }],
  });
  assert.equal(out.rejected, 2);
  assert.deepEqual(out.rules.map((r) => [r.id, r.amount, r.status, r.enabled]), [['r1', 900, 'verified', true]]);
  assert.equal(out.unclear.length, 1);
  assert.deepEqual(out.facts.deposit, { value: 0, quote: '' });
  assert.equal(out.facts.monthly_amount.value, 1800);
});

test('a number that is not in its quote gets status check', () => {
  const quote = 'a penalty of RM 900 for leaving early';
  assert.equal(one({ type: 'fixed', amount: 9000, quote }).status, 'check');
  assert.equal(one({ type: 'fixed', amount: 0, quote }).status, 'check');
  assert.equal(one({ type: 'fixed', amount: 4, quote: `4. The Tenant shall pay ${quote}` }).status, 'check', 'clause number is not evidence');
});

test('numbers written as words count as evidence', () => {
  assert.equal(one({ type: 'notice', multiple: 2, quote: "pays two months' rent without notice" }).status, 'verified');
  assert.equal(one({ type: 'deposit', percent: 100, quote: 'The deposit is forfeited in full' }).status, 'verified');
  assert.equal(one({ type: 'monthly_multiple', multiple: 0.5, quote: "pays half a month's rent" }).status, 'verified');
});

test('a window that can never apply is not marked verified', () => {
  const quote = 'a penalty of RM 900 for leaving early';
  assert.equal(one({ type: 'fixed', amount: 900, from_month: 12, to_month: 6, quote }).status, 'check');
});

test('strings are read as numbers and silly values are clamped', () => {
  const out = verifyReading(TEXT, {
    kind: 'spaceship', currency: 7, source: 'made-up',
    facts: { term_months: { value: '24 months', quote: 'The term is 24 months' }, monthly_amount: { value: 'RM 1,800.00', quote: 'Rent is RM 1,800 per month' } },
    rules: [
      { type: 'deposit', percent: 900, from_month: -3, to_month: '12', quote: 'The deposit is forfeited in full' },
      { type: 'fixed', amount: -900, quote: 'a penalty of RM 900 for leaving early' },
      { type: 'explode', amount: 900, quote: 'a penalty of RM 900 for leaving early' },
    ],
  });
  assert.equal(out.facts.term_months.value, 24);
  assert.equal(out.facts.monthly_amount.value, 1800);
  assert.equal(out.kind, 'other');
  assert.equal(out.currency, 'RM');
  assert.equal(out.source, 'live');
  assert.equal(out.rules.length, 2, 'unknown type dropped');
  assert.deepEqual([out.rules[0].percent, out.rules[0].from_month, out.rules[0].to_month], [100, 0, 12]);
  assert.equal(out.rules[1].amount, 0);
  assert.equal(verifyReading(TEXT, { facts: { term_months: { value: 9999, quote: 'The term is 24 months' } } }).facts.term_months.value, 120);
});

test('malformed AI output never throws and never charges', () => {
  const bad = [null, undefined, 'text', 42, [], {}, { rules: null, facts: null, unclear: null }, { rules: 'none', facts: [], unclear: {} },
    { rules: [null, 1, 'x', [], {}, { type: 'fixed' }, { type: 'fixed', quote: null, amount: NaN }], unclear: [null, 'x', {}],
      facts: { term_months: 24, monthly_amount: null, deposit: { value: Infinity, quote: 5 } } }];
  for (const raw of bad) {
    const out = verifyReading(TEXT, raw);
    assert.deepEqual([out.rules, out.unclear], [[], []]);
    assert.equal(out.facts.term_months.value, 0);
    assert.equal(curve(out).length, 25);
    assert.equal(costAt(raw, 5).total, 0);
  }
  assert.doesNotThrow(() => verifyReading(null, null));
  assert.equal(total({ rules: [{ type: 'fixed', amount: '1,200' }, null] }, 'abc'), 1200);
});

test('a fact whose number is not in its quote is kept but flagged', () => {
  const text = 'The Tenant shall pay a monthly rent of RM 1,800 for a term of two years from today.';
  const facts = { monthly_amount: { value: 18000, quote: 'monthly rent of RM 1,800' }, term_months: { value: 24, quote: 'a term of two years' } };
  const r = verifyReading(text, { facts, rules: [] });
  assert.equal(r.facts.monthly_amount.check, true);
  assert.equal(r.facts.term_months.check, true);
  assert.equal(r.facts.term_months.value, 24);
});

test('vague "all costs" wording does not verify a sum of 100, and a repeated charge counts once', () => {
  const text = 'The Tenant shall bear all reasonable reinstatement costs. The Tenant shall pay RM 500 on leaving.';
  const rules = [
    { type: 'fixed', amount: 100, quote: 'The Tenant shall bear all reasonable reinstatement costs' },
    { type: 'fixed', amount: 500, quote: 'The Tenant shall pay RM 500 on leaving' },
    { type: 'fixed', amount: 500, quote: 'The Tenant shall pay RM 500 on leaving' },
  ];
  const r = verifyReading(text, { facts: {}, rules });
  assert.deepEqual(r.rules.map((x) => [x.amount, x.status]), [[100, 'check'], [500, 'verified']]);
});
