import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLES } from '../public/samples.js';
import { costAt, curve, cliffs, quoteFound, numbersIn, verifyReading } from '../public/engine.js';

// Worked out by hand from the contracts: [month, without notice, with notice]
const EXPECTED = {
  tenancy: [[5, 11300, 7700], [11, 11300, 7700], [12, 4100, 500]],
  job: [[5, 23900, 17500], [11, 20900, 14500], [12, 12400, 6000]],
  fibre: [[5, 3960, 3801], [11, 2886, 2727], [12, 971.4, 812.4]],
};

test('there are three samples with unique ids', () => {
  assert.deepEqual(SAMPLES.map((s) => s.id), ['tenancy', 'job', 'fibre']);
});

for (const s of SAMPLES) {
  test(`${s.id}: 250 to 400 words`, () => {
    const words = s.text.split(/\s+/).length;
    assert.ok(words >= 250 && words <= 400, `${words} words`);
  });

  test(`${s.id}: every quote is copied exactly and every number is in its quote`, () => {
    for (const q of [...s.reading.rules, ...s.reading.unclear]) {
      assert.ok(s.text.includes(q.quote), q.quote);
      assert.ok(quoteFound(s.text, q.quote), q.quote);
    }
    for (const f of Object.values(s.reading.facts)) {
      if (f.value) assert.ok(s.text.includes(f.quote) && numbersIn(f.quote).includes(f.value), f.quote);
    }
  });

  test(`${s.id}: the checker accepts the saved reading unchanged`, () => {
    const checked = verifyReading(s.text, s.reading);
    assert.equal(checked.rejected, 0);
    assert.ok(checked.rules.every((r) => r.status === 'verified'));
    assert.deepEqual(checked, s.reading);
  });

  test(`${s.id}: totals match the hand calculation`, () => {
    for (const [month, without, withNotice] of EXPECTED[s.id]) {
      assert.equal(costAt(s.reading, month, { gaveNotice: false }).total, without, `month ${month}, no notice`);
      assert.equal(costAt(s.reading, month, { gaveNotice: true }).total, withNotice, `month ${month}, notice given`);
    }
    assert.equal(curve(s.reading).at(-1).total, 0);
  });

  test(`${s.id}: the biggest cliff is month 12`, () => {
    for (const gaveNotice of [true, false]) assert.equal(cliffs(s.reading, { gaveNotice })[0].month, 12);
  });
}
