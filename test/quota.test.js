import test from 'node:test';
import assert from 'node:assert/strict';
import { pacific, budget, seed, MONTH_CAP, FREE_MONTH, DAY_CAP } from '../lib/quota.js';

test('usando o máximo todo dia, nunca passa do grátis', () => {
  for (const [y, m] of [[2026, 12], [2027, 2], [2027, 4]]) {
    const doc = { used: 0, days: {} };
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    for (let d = 1; d <= last; d++) {
      const t = pacific(new Date(Date.UTC(y, m - 1, d, 20)));
      let n = 0;
      while (budget(doc, t).left > 0) { doc.used++; doc.days[t.day] = (doc.days[t.day] || 0) + 1; n++; }
      assert.ok(n >= 1 && n <= DAY_CAP, `dia ${d}: ${n}`);
    }
    assert.ok(doc.used <= MONTH_CAP && doc.used < FREE_MONTH, String(doc.used));
  }
});

test('mês esgotado bloqueia', () => {
  const t = pacific(new Date('2026-12-22T20:00:00Z'));
  assert.equal(budget({ used: MONTH_CAP, days: {} }, t).left, 0);
});

test('virada do mês segue o Pacífico', () => {
  assert.equal(pacific(new Date('2027-01-01T05:00:00Z')).month, '2026-12');
});

test('uso anterior vale só no mês indicado', () => {
  assert.equal(seed('2026-12:40', '2026-12'), 40);
  assert.equal(seed('2026-12:40', '2027-01'), 0);
});
