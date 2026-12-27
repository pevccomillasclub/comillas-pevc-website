// The figures drawn on the Deal Analyst page and written on the site come from the simulator's default case.
// If the engine or its default case changes, this test says which figure in index.html is out of date.
// Run: node --test tools/debt-simulator/test/*.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runLBO, DEFAULT_LBO } from '../js/engine.js';

const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
const src = html.match(/const DEAL = (\{.*?\});/);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: the page says ${a}, the simulator ${b}`);

test('the animated deal uses the default case of the simulator', () => {
  assert.ok(src, 'const DEAL not found in index.html');
  const deal = new Function('return ' + src[1])();
  const r = runLBO(DEFAULT_LBO);
  const multiple = DEFAULT_LBO.exitMultiple;
  near(deal.ev[0], r.ev0, 0.05, 'Price paid');
  near(deal.netDebt[0], r.nd0, 0.05, 'Net debt at closing');
  r.years.forEach((y, i) => {
    near(deal.ev[i + 1], y.ebitda * multiple, 0.06, `Company value, year ${i + 1}`);
    near(deal.netDebt[i + 1], y.netDebt, 0.06, `Net debt, year ${i + 1}`);
  });
  near(deal.irr, r.irr * 100, 0.06, 'IRR');
  near(deal.moic, r.moic, 0.05, 'Money multiple');
  near(deal.equityIn, r.equity0, 0.6, 'Equity in');
  near(deal.equityOut, r.eqExit, 0.6, 'Equity out');
});
