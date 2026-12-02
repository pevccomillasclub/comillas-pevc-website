/**
 * Debt Structure Simulator — calculation engine.
 * Pure functions, no DOM. Figures in € millions, rates as decimals (0.05 = 5%).
 *
 * Conventions (stated in the Concepts drawer, too):
 *  - Annual periods. Interest is charged on the opening balance of each year,
 *    which avoids the interest ↔ cash-sweep circularity of a spreadsheet model.
 *  - Floating rate = max(base rate, floor) + margin. The base rate (Euribor) is flat
 *    over the hold, plus an optional rate shock.
 *  - Cash-free / debt-free acquisition: the purchase price is the enterprise value.
 *  - Spanish-style interest limitation: net financial expense is deductible up to
 *    30% of EBITDA, with a €1m safe harbour (simplified; no carry-forward of
 *    disallowed interest).
 */

export const TRANCHE_TYPES = {
  rcf: {
    name: 'Revolving Credit Facility', short: 'RCF', rank: 1, security: 'Senior secured',
    floating: true, margin: 0.0300, coupon: 0, pik: 0, amort: 0, maturity: 6,
    sweep: true, commitFee: 0.35, revolver: true,
    blurb: 'Committed liquidity line. Drawn when cash runs short, repaid first.',
  },
  tla: {
    name: 'Term Loan A', short: 'TLA', rank: 2, security: 'Senior secured',
    floating: true, margin: 0.0275, coupon: 0, pik: 0, amort: 0.15, maturity: 6,
    sweep: true, blurb: 'Bank loan that amortises heavily every year. Cheapest term debt.',
  },
  tlb: {
    name: 'Term Loan B', short: 'TLB', rank: 3, security: 'Senior secured',
    floating: true, margin: 0.0375, coupon: 0, pik: 0, amort: 0.01, maturity: 7,
    sweep: true, blurb: 'Institutional loan, ~1% amortisation and a bullet at maturity.',
  },
  uni: {
    name: 'Unitranche (direct lending)', short: 'Unitranche', rank: 3, security: 'Senior secured',
    floating: true, margin: 0.0550, coupon: 0, pik: 0, amort: 0, maturity: 7,
    sweep: true, blurb: 'Single private-credit loan replacing senior + junior debt.',
  },
  snr: {
    name: 'Senior Notes (high yield)', short: 'HY Notes', rank: 4, security: 'Senior unsecured',
    floating: false, margin: 0, coupon: 0.0700, pik: 0, amort: 0, maturity: 8,
    sweep: false, blurb: 'Fixed-coupon bond, non-call period, repaid in one go.',
  },
  mezz: {
    name: 'Mezzanine', short: 'Mezz', rank: 5, security: 'Subordinated',
    floating: false, margin: 0, coupon: 0.0600, pik: 0.0400, amort: 0, maturity: 9,
    sweep: false, blurb: 'Junior debt: part cash coupon, part PIK that rolls into the balance.',
  },
  pik: {
    name: 'HoldCo PIK Note', short: 'PIK', rank: 6, security: 'Structurally subordinated',
    floating: false, margin: 0, coupon: 0, pik: 0.1100, amort: 0, maturity: 9,
    sweep: false, blurb: 'All interest capitalises. No cash cost, but the balance compounds.',
  },
};

export const TRANCHE_ORDER = ['rcf', 'tla', 'tlb', 'uni', 'snr', 'mezz', 'pik'];

/** Tranche with type defaults merged in. `size` is a multiple of entry EBITDA. */
export function makeTranche(type, overrides = {}) {
  const t = TRANCHE_TYPES[type];
  return {
    type, enabled: true, size: 0, drawnAtClose: 0,
    floating: t.floating, margin: t.margin, coupon: t.coupon, pik: t.pik,
    amort: t.amort, maturity: t.maturity, sweep: t.sweep,
    commitFee: t.commitFee || 0, revolver: !!t.revolver,
    ...overrides,
  };
}

export const SCENARIOS = {
  base: { label: 'Base case', growth: {}, margin: {} },
  mild: { label: 'Mild downturn (year 2)', growth: { 2: -0.08 }, margin: { 2: -0.02, 3: -0.01 } },
  severe: { label: 'Severe recession (year 2)', growth: { 2: -0.20, 3: 0.0 }, margin: { 2: -0.045, 3: -0.025 } },
};

export const DEFAULT_LBO = {
  revenue: 250,          // LTM revenue at entry
  margin: 0.20,          // EBITDA margin at entry  -> EBITDA 50
  growth: 0.05,          // revenue growth p.a.
  marginStep: 0.005,     // margin expansion p.a. (50 bps)
  da: 0.03,              // D&A, % revenue (only used for tax)
  capex: 0.035,          // capex, % revenue
  nwc: 0.10,             // NWC as % of the revenue increase
  tax: 0.25,             // Spanish corporate income tax
  interestCap: true,     // 30% EBITDA limit on interest deductibility
  entryMultiple: 10,
  exitMultiple: 10,
  hold: 5,
  txFees: 0.02,          // M&A advisory/DD fees, % EV
  finFees: 0.025,        // arrangement fees / OID, % of committed debt
  minCash: 10,
  base: 0.0225,          // 3M Euribor (illustrative)
  floor: 0,
  rateShock: 0,          // added to the base rate in every year of the hold
  sweep: 0.75,           // % of excess cash used to prepay sweepable loans
  maxLev: 6.5,           // maintenance covenant: net debt / EBITDA
  levStep: 0.25,         // covenant step-down per year
  minLevFloor: 4.5,
  minIcr: 2.0,           // EBITDA / cash interest
  scenario: 'base',
  tranches: [
    makeTranche('rcf', { size: 1.0 }),
    makeTranche('tlb', { size: 4.5 }),
    makeTranche('mezz', { size: 1.0 }),
  ],
};

const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);

/** Run the leveraged buyout model. */
export function runLBO(input) {
  const p = { ...DEFAULT_LBO, ...input };
  const sc = SCENARIOS[p.scenario] || SCENARIOS.base;
  const H = Math.max(1, Math.round(p.hold));
  const rev0 = p.revenue;
  const ebitda0 = rev0 * p.margin;
  const ev0 = ebitda0 * p.entryMultiple;

  const tranches = p.tranches
    .filter((t) => t.enabled && t.size > 0)
    .map((t) => ({ ...t, name: TRANCHE_TYPES[t.type].name, short: TRANCHE_TYPES[t.type].short }))
    .sort((a, b) => TRANCHE_ORDER.indexOf(a.type) - TRANCHE_ORDER.indexOf(b.type));

  // ---- Sources & uses at close -------------------------------------------
  for (const t of tranches) {
    t.commitment = t.size * ebitda0;
    t.original = t.revolver ? Math.min(t.commitment, Math.max(0, t.drawnAtClose) * ebitda0) : t.commitment;
    t.balance = t.original;
  }
  const debt0 = sum(tranches, (t) => t.original);
  const committed = sum(tranches, (t) => t.commitment);
  const txFees = ev0 * p.txFees;
  const finFees = committed * p.finFees;
  const uses = [
    { label: 'Purchase price (EV)', value: ev0 },
    { label: 'Transaction fees', value: txFees },
    { label: 'Financing fees', value: finFees },
    { label: 'Cash to balance sheet', value: p.minCash },
  ];
  const totalUses = sum(uses, (u) => u.value);
  const equity0 = totalUses - debt0;
  const sources = [
    ...tranches.filter((t) => t.original > 0).map((t) => ({ label: t.short, type: t.type, value: t.original })),
    { label: 'Sponsor equity', type: 'equity', value: equity0 },
  ];

  // ---- Annual projection ---------------------------------------------------
  const years = [];
  let rev = rev0;
  let cash = p.minCash;
  let nol = 0;
  const baseRate = Math.max(p.floor, p.base + p.rateShock);

  for (let y = 1; y <= H; y++) {
    const g = sc.growth[y] !== undefined ? sc.growth[y] : p.growth;
    const revPrev = rev;
    rev = revPrev * (1 + g);
    const margin = Math.max(0.01, p.margin + p.marginStep * y + (sc.margin[y] || 0));
    const ebitda = rev * margin;
    const da = rev * p.da;
    const capex = rev * p.capex;
    const dNwc = p.nwc * (rev - revPrev);

    // interest on opening balances
    const rows = tranches.map((t) => {
      const open = t.balance;
      const cashRate = t.floating ? baseRate + t.margin : t.coupon;
      const cashInt = open * cashRate;
      const pikInt = open * t.pik;
      const fee = t.revolver ? Math.max(0, t.commitment - open) * t.margin * t.commitFee : 0;
      return { t, open, cashRate, cashInt, pikInt, fee, mand: 0, sweep: 0, draw: 0 };
    });
    const cashInterest = sum(rows, (r) => r.cashInt + r.fee);
    const pikInterest = sum(rows, (r) => r.pikInt);
    const totalInterest = cashInterest + pikInterest;

    // tax
    const ebit = ebitda - da;
    const deductCap = p.interestCap ? Math.max(0.30 * ebitda, 1) : Infinity;
    const deductible = Math.min(totalInterest, deductCap);
    const disallowed = totalInterest - deductible;
    let taxable = ebit - deductible;
    if (taxable < 0) { nol += -taxable; taxable = 0; } else { const use = Math.min(nol, taxable); nol -= use; taxable -= use; }
    const taxes = taxable * p.tax;

    const fcf = ebitda - capex - dNwc - taxes;          // cash flow available for debt service
    const lfcf = fcf - cashInterest;                     // after cash interest

    // accrue PIK, then mandatory amortisation / maturities
    for (const r of rows) r.t.balance = r.open + r.pikInt;
    let mandatory = 0;
    for (const r of rows) {
      if (r.t.revolver) continue;
      let due = Math.min(r.t.balance, r.t.amort * r.t.original);
      if (y >= r.t.maturity) due = r.t.balance;           // bullet / final maturity
      r.mand = due; r.t.balance -= due; mandatory += due;
    }

    // liquidity: revolver first, then cash sweep
    let pre = cash + lfcf - mandatory;
    let excess = pre - p.minCash;
    const rcfRow = rows.find((r) => r.t.revolver);
    let rcfDraw = 0, rcfRepay = 0, sweep = 0, shortfall = 0;
    if (excess < 0) {
      if (rcfRow) {
        rcfDraw = Math.min(-excess, rcfRow.t.commitment - rcfRow.t.balance);
        rcfRow.t.balance += rcfDraw; rcfRow.draw = rcfDraw; excess += rcfDraw;
      }
      if (excess < 0) shortfall = -excess;               // cash falls below minimum
    } else {
      if (rcfRow && rcfRow.t.balance > 0) {
        rcfRepay = Math.min(excess, rcfRow.t.balance);
        rcfRow.t.balance -= rcfRepay; rcfRow.sweep = rcfRepay; excess -= rcfRepay;
      }
      let pool = excess * p.sweep;
      for (const r of rows) {
        if (pool <= 1e-9) break;
        if (r.t.revolver || !r.t.sweep || r.t.balance <= 0) continue;
        const pay = Math.min(pool, r.t.balance);
        r.t.balance -= pay; r.sweep += pay; pool -= pay; sweep += pay;
      }
      excess -= sweep;
    }
    cash = p.minCash + excess;                            // may sit below minCash on a shortfall

    const debt = sum(tranches, (t) => t.balance);
    const netDebt = debt - cash;
    const covLev = Math.max(p.minLevFloor, p.maxLev - p.levStep * (y - 1));
    const netLev = netDebt / ebitda;
    const icr = cashInterest > 0 ? ebitda / cashInterest : Infinity;
    const debtService = cashInterest + sum(rows, (r) => (r.t.revolver ? 0 : r.mand));
    const dscr = debtService > 0 ? fcf / debtService : Infinity;
    // How far EBITDA can fall before the leverage covenant breaks
    const levCushion = netDebt > 0 ? 1 - netDebt / (covLev * ebitda) : 1;

    years.push({
      year: y, revenue: rev, growth: g, margin, ebitda, da, capex, dNwc, taxes, ebit,
      cashInterest, pikInterest, totalInterest, deductible, disallowed,
      fcf, lfcf, mandatory, rcfDraw, rcfRepay, sweep, shortfall, cash, debt, netDebt,
      netLev, grossLev: debt / ebitda, icr, dscr, covLev, levCushion,
      levBreach: netLev > covLev + 1e-9, icrBreach: icr < p.minIcr - 1e-9,
      tranches: rows.map((r) => ({
        type: r.t.type, short: r.t.short, open: r.open, cashRate: r.cashRate,
        cashInt: r.cashInt + r.fee, pikInt: r.pikInt, mand: r.mand, sweep: r.sweep,
        draw: r.draw, close: r.t.balance,
      })),
    });
  }

  // ---- Exit & returns --------------------------------------------------------
  const last = years[H - 1];
  const evExit = last.ebitda * p.exitMultiple;
  const eqExitRaw = evExit - last.netDebt;
  const eqExit = Math.max(0, eqExitRaw);
  const moic = equity0 > 0 ? eqExit / equity0 : NaN;
  const irr = equity0 > 0 ? (eqExit > 0 ? Math.pow(moic, 1 / H) - 1 : -1) : NaN;

  const nd0 = debt0 - p.minCash;
  const bridge = [
    { label: 'Equity in', value: equity0, kind: 'start' },
    { label: 'EBITDA growth', value: (last.ebitda - ebitda0) * p.entryMultiple },
    { label: 'Multiple', value: (p.exitMultiple - p.entryMultiple) * last.ebitda },
    { label: 'Debt paydown', value: nd0 - last.netDebt },
    { label: 'Fees', value: -(txFees + finFees) },
  ];
  if (eqExitRaw < 0) bridge.push({ label: 'Wiped out', value: -eqExitRaw });
  bridge.push({ label: 'Equity out', value: eqExit, kind: 'end' });

  const breaches = years.filter((y) => y.levBreach || y.icrBreach).map((y) => y.year);
  const shortfalls = years.filter((y) => y.shortfall > 1e-6).map((y) => y.year);
  const maturing = tranches.filter((t) => t.maturity <= H && !t.revolver).map((t) => t.short);

  return {
    inputs: p, H, ebitda0, ev0, debt0, committed, equity0, totalUses, uses, sources,
    txFees, finFees, nd0,
    entryLev: debt0 / ebitda0, equityPct: equity0 / totalUses,
    years, evExit, eqExit, eqExitRaw, moic, irr, bridge,
    breaches, shortfalls, maturing,
    totalTaxes: sum(years, (y) => y.taxes),
    totalCashInterest: sum(years, (y) => y.cashInterest),
    totalPik: sum(years, (y) => y.pikInterest),
  };
}

/** Full model plus the all-equity comparison (same deal, no debt). */
export function analyseLBO(input) {
  const lev = runLBO(input);
  const unlev = runLBO({ ...input, tranches: [] });
  return {
    ...lev,
    unlevered: { irr: unlev.irr, moic: unlev.moic, equity0: unlev.equity0, totalTaxes: unlev.totalTaxes },
    leverageEffect: lev.irr - unlev.irr,
    taxShield: unlev.totalTaxes - lev.totalTaxes,
  };
}

/** IRR grid: exit multiple (rows) × total leverage at entry (columns, x EBITDA). */
export function sensitivity(input, exitMultiples, leverages) {
  const p = { ...DEFAULT_LBO, ...input };
  const active = p.tranches.filter((t) => t.enabled && t.size > 0 && !t.revolver);
  const baseLev = sum(active, (t) => t.size);
  return exitMultiples.map((m) => leverages.map((L) => {
    const k = baseLev > 0 ? L / baseLev : 0;
    const tranches = p.tranches.map((t) => (t.revolver ? t : { ...t, size: t.size * k }));
    const r = runLBO({ ...p, exitMultiple: m, tranches });
    return { exit: m, lev: L, irr: r.irr, moic: r.moic, breach: r.breaches.length > 0 || r.shortfalls.length > 0 };
  }));
}

// ===========================================================================
// Loan Lab: one loan, any amortisation profile.
// ===========================================================================

export const DEFAULT_LOAN = {
  principal: 100,
  floating: true,
  base: 0.0225,
  margin: 0.035,
  fixedRate: 0.06,
  years: 5,
  freq: 4,              // payments per year
  profile: 'annuity',   // annuity | linear | bullet | balloon
  balloon: 0.30,        // balloon as % of principal
  grace: 0,             // interest-only years at the start
  fee: 0.02,            // upfront fee, % of principal
};

export function loanRate(p) {
  return p.floating ? Math.max(0, p.base) + p.margin : p.fixedRate;
}

export function runLoan(input) {
  const p = { ...DEFAULT_LOAN, ...input };
  const m = p.freq;
  const n = Math.max(1, Math.round(p.years * m));
  const g = Math.min(n - 1, Math.max(0, Math.round(p.grace * m)));
  const rate = loanRate(p);
  const r = rate / m;
  const P = p.principal;
  const amortN = n - g;
  const fv = p.profile === 'balloon' ? P * p.balloon : 0;
  const annuityPmt = r === 0
    ? (P - fv) / amortN
    : (P - fv / Math.pow(1 + r, amortN)) * r / (1 - Math.pow(1 + r, -amortN));

  const rows = [];
  let bal = P;
  for (let k = 1; k <= n; k++) {
    const interest = bal * r;
    let principal = 0;
    if (k > g) {
      if (p.profile === 'annuity' || p.profile === 'balloon') principal = annuityPmt - interest;
      else if (p.profile === 'linear') principal = P / amortN;
      if (k === n) principal = bal;                       // bullet / balloon / rounding
    }
    principal = Math.min(principal, bal);
    rows.push({ k, t: k / m, open: bal, interest, principal, payment: interest + principal, close: bal - principal });
    bal -= principal;
  }

  const totalInterest = sum(rows, (x) => x.interest);
  const wal = sum(rows, (x) => x.t * x.principal) / P;
  const feeAmt = P * p.fee;
  const flows = [-(P - feeAmt), ...rows.map((x) => x.payment)];
  const periodic = irr(flows);
  const allIn = Math.pow(1 + periodic, m) - 1;
  const effective = Math.pow(1 + r, m) - 1;
  return {
    inputs: p, rate, rows, totalInterest, feeAmt, wal,
    totalCost: totalInterest + feeAmt,
    maxPayment: Math.max(...rows.map((x) => x.payment)),
    firstPayment: rows[0].payment,
    effective, allIn,
  };
}

export function compareProfiles(input) {
  return ['annuity', 'linear', 'bullet', 'balloon'].map((profile) => {
    const r = runLoan({ ...input, profile });
    return { profile, totalInterest: r.totalInterest, wal: r.wal, maxPayment: r.maxPayment, allIn: r.allIn };
  });
}

/** Periodic IRR by bisection (robust for one sign change). */
export function irr(flows) {
  const npv = (x) => flows.reduce((s, f, i) => s + f / Math.pow(1 + x, i), 0);
  let lo = -0.99, hi = 1;
  let fLo = npv(lo);
  if (fLo * npv(hi) > 0) return NaN;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const f = npv(mid);
    if (Math.abs(f) < 1e-10) return mid;
    if (f * fLo > 0) { lo = mid; fLo = f; } else hi = mid;
  }
  return (lo + hi) / 2;
}
