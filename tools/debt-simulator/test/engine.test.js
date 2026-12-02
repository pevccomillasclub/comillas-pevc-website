// Run: node --test tools/debt-simulator/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runLBO, analyseLBO, sensitivity, runLoan, compareProfiles, irr,
  makeTranche, DEFAULT_LBO,
} from '../js/engine.js';

const close = (a, b, eps = 1e-6, msg) => assert.ok(Math.abs(a - b) < eps, `${msg || ''} expected ${b}, got ${a}`);

test('sources equal uses', () => {
  const r = runLBO(DEFAULT_LBO);
  close(r.sources.reduce((s, x) => s + x.value, 0), r.totalUses);
  close(r.ebitda0, 50);
  close(r.ev0, 500);
});

test('debt and cash roll forward every year', () => {
  for (const scenario of ['base', 'mild', 'severe']) {
    const r = runLBO({ ...DEFAULT_LBO, scenario });
    let cash = DEFAULT_LBO.minCash;
    for (const y of r.years) {
      for (const t of y.tranches) close(t.close, t.open + t.pikInt + t.draw - t.mand - t.sweep, 1e-6, `${scenario} ${t.short} y${y.year}`);
      cash = cash + y.lfcf - y.mandatory + y.rcfDraw - y.rcfRepay - y.sweep;
      close(y.cash, cash, 1e-6, `${scenario} cash y${y.year}`);
      close(y.debt, y.tranches.reduce((s, t) => s + t.close, 0));
    }
  }
});

test('value creation bridge adds up to exit equity', () => {
  for (const scenario of ['base', 'severe']) {
    const r = runLBO({ ...DEFAULT_LBO, scenario, exitMultiple: 8 });
    const steps = r.bridge.filter((b) => !b.kind).reduce((s, b) => s + b.value, 0);
    close(r.equity0 + steps, r.eqExit, 1e-6, scenario);
  }
});

test('all-equity deal with no growth, capex or tax returns cash build only', () => {
  const r = runLBO({
    ...DEFAULT_LBO, tranches: [], growth: 0, marginStep: 0, capex: 0, nwc: 0, tax: 0,
    txFees: 0, finFees: 0, minCash: 0, hold: 5,
  });
  close(r.equity0, 500);
  close(r.eqExit, 500 + 5 * 50);
  close(r.moic, 1.5);
  close(r.irr, Math.pow(1.5, 1 / 5) - 1);
});

test('PIK note compounds and pays no cash interest', () => {
  const r = runLBO({ ...DEFAULT_LBO, tranches: [makeTranche('pik', { size: 1 })], hold: 5 });
  const y5 = r.years[4];
  close(y5.tranches[0].close, 50 * Math.pow(1.11, 5), 1e-6);
  close(y5.cashInterest, 0);
});

test('floating tranches reprice with the rate shock; fixed ones do not', () => {
  const a = runLBO({ ...DEFAULT_LBO, tranches: [makeTranche('tlb', { size: 4, amort: 0, sweep: false })] });
  const b = runLBO({ ...DEFAULT_LBO, rateShock: 0.03, tranches: [makeTranche('tlb', { size: 4, amort: 0, sweep: false })] });
  close(b.years[0].cashInterest - a.years[0].cashInterest, 200 * 0.03);
  const c = runLBO({ ...DEFAULT_LBO, tranches: [makeTranche('snr', { size: 4 })] });
  const d = runLBO({ ...DEFAULT_LBO, rateShock: 0.03, tranches: [makeTranche('snr', { size: 4 })] });
  close(c.years[0].cashInterest, d.years[0].cashInterest);
  close(c.years[0].cashInterest, 200 * 0.07);
});

test('interest deductibility is capped at 30% of EBITDA', () => {
  const r = runLBO({ ...DEFAULT_LBO, tranches: [makeTranche('snr', { size: 7, coupon: 0.10 })] });
  const y = r.years[0];
  assert.ok(y.totalInterest > 0.3 * y.ebitda);
  close(y.deductible, 0.3 * y.ebitda);
  const off = runLBO({ ...DEFAULT_LBO, interestCap: false, tranches: [makeTranche('snr', { size: 7, coupon: 0.10 })] });
  close(off.years[0].deductible, off.years[0].totalInterest);
});

test('mandatory amortisation and maturity bullets', () => {
  const r = runLBO({ ...DEFAULT_LBO, sweep: 0, tranches: [makeTranche('tla', { size: 2 }), makeTranche('tlb', { size: 2, maturity: 4 })] });
  close(r.years[0].tranches[0].mand, 100 * 0.15);
  close(r.years[3].tranches[1].close, 0);       // TLB matured in year 4
  assert.deepEqual(r.maturing, ['TLB']);
});

test('cash sweep prepays senior loans in order and never bonds', () => {
  const r = runLBO({ ...DEFAULT_LBO, sweep: 1, tranches: [makeTranche('tla', { size: 0.5 }), makeTranche('tlb', { size: 3 }), makeTranche('snr', { size: 1 })] });
  const y1 = r.years[0];
  const [tla, tlb, snr] = y1.tranches;
  assert.ok(tla.sweep > 0);
  if (tla.close > 1e-9) close(tlb.sweep, 0);
  close(snr.sweep, 0);
  close(y1.cash, DEFAULT_LBO.minCash, 1e-6);    // 100% sweep keeps only minimum cash
});

test('revolver funds shortfalls in a downturn and covenants can break', () => {
  const r = runLBO({
    ...DEFAULT_LBO, scenario: 'severe', rateShock: 0.03,
    tranches: [makeTranche('rcf', { size: 1 }), makeTranche('tlb', { size: 6 }), makeTranche('pik', { size: 1 })],
  });
  assert.ok(r.years.some((y) => y.rcfDraw > 0), 'RCF drawn');
  assert.ok(r.breaches.includes(2), 'covenant breach in year 2');
});

test('leverage raises IRR when the deal works, and the tax shield is positive', () => {
  const a = analyseLBO(DEFAULT_LBO);
  assert.ok(a.leverageEffect > 0);
  assert.ok(a.taxShield > 0);
  assert.ok(a.irr > 0.1 && a.irr < 0.4, `IRR ${a.irr}`);
});

test('sensitivity grid reproduces the base case', () => {
  const g = sensitivity(DEFAULT_LBO, [10], [5.5]);
  close(g[0][0].irr, runLBO(DEFAULT_LBO).irr, 1e-9);
});

// ---- Loan Lab ---------------------------------------------------------------

test('annuity payment matches the textbook formula', () => {
  const r = runLoan({ principal: 100, floating: false, fixedRate: 0.06, years: 5, freq: 1, profile: 'annuity', fee: 0 });
  close(r.rows[0].payment, 23.739640, 1e-5);
  close(r.rows.at(-1).close, 0);
  close(r.allIn, 0.06, 1e-8);
});

test('linear, bullet and balloon profiles', () => {
  const base = { principal: 100, floating: false, fixedRate: 0.06, years: 5, freq: 1, fee: 0 };
  const lin = runLoan({ ...base, profile: 'linear' });
  close(lin.totalInterest, 100 * 0.06 * (5 + 1) / 2);
  const bul = runLoan({ ...base, profile: 'bullet' });
  close(bul.totalInterest, 30);
  close(bul.wal, 5);
  const bal = runLoan({ ...base, profile: 'balloon', balloon: 0.3 });
  close(bal.rows.at(-1).principal - (bal.rows[0].payment - bal.rows.at(-1).interest), 30, 1e-6);
  const cmp = compareProfiles(base);
  assert.ok(cmp.find((c) => c.profile === 'bullet').totalInterest > cmp.find((c) => c.profile === 'annuity').totalInterest);
});

test('upfront fee raises the all-in cost above the coupon; quarterly compounding', () => {
  const r = runLoan({ principal: 100, floating: false, fixedRate: 0.08, years: 5, freq: 4, profile: 'bullet', fee: 0.02 });
  close(r.effective, Math.pow(1.02, 4) - 1);
  assert.ok(r.allIn > r.effective);
});

test('grace period is interest-only', () => {
  const r = runLoan({ principal: 100, floating: false, fixedRate: 0.05, years: 5, freq: 1, profile: 'linear', grace: 2, fee: 0 });
  close(r.rows[0].principal, 0);
  close(r.rows[1].principal, 0);
  close(r.rows[2].principal, 100 / 3);
});

test('irr helper', () => {
  close(irr([-100, 110]), 0.1, 1e-9);
});
