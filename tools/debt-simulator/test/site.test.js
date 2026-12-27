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

test('every answer to the committee uses the same engine', () => {
  const [, deal] = src, cases = html.match(/const CASES = (\{[\s\S]*?\n {6}\});/);
  assert.ok(cases, 'const CASES not found in index.html');
  const C = new Function('DEAL', 'return ' + cases[1])(new Function('return ' + deal)());
  const what = { exit: { exitMultiple: 8 }, sales: { growth: 0 }, both: { growth: 0, exitMultiple: 8 }, nine: { entryMultiple: 9, exitMultiple: 9 }, eight: { entryMultiple: 8, exitMultiple: 8 } };
  assert.deepEqual(Object.keys(C).sort(), Object.keys(what).sort());
  for (const [name, change] of Object.entries(what)) {
    const input = { ...DEFAULT_LBO, ...change }, r = runLBO(input), c = C[name];
    near(c.ev[0], r.ev0, 0.05, `${name}: price paid`);
    near(c.netDebt[0], r.nd0, 0.05, `${name}: net debt at closing`);
    r.years.forEach((y, i) => {
      near(c.ev[i + 1], y.ebitda * (i === r.years.length - 1 ? input.exitMultiple : input.entryMultiple), 0.06, `${name}: company value, year ${i + 1}`);
      near(c.netDebt[i + 1], y.netDebt, 0.06, `${name}: net debt, year ${i + 1}`);
    });
    near(c.irr, r.irr * 100, 0.06, `${name}: IRR`);
    near(c.moic, r.moic, 0.06, `${name}: money multiple`);
    near(c.equityIn, r.equity0, 0.6, `${name}: equity in`);
    near(c.equityOut, r.eqExit, 0.6, `${name}: equity out`);
    assert.equal(r.breaches.length + r.shortfalls.length, 0, `${name}: no covenant breach or missed payment, which the page would have to mention`);
  }
  for (const [name, x] of [['nine', '9x'], ['eight', '8x']]) assert.ok(html.includes(`Buy and sell at ${x}: ${C[name].irr.toFixed(1)}% a year.`), `the sentence for ${x}`);
});
