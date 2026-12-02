import {
  TRANCHE_TYPES, TRANCHE_ORDER, SCENARIOS, DEFAULT_LBO, DEFAULT_LOAN,
  makeTranche, analyseLBO, sensitivity, runLoan, compareProfiles,
} from './engine.js?v=5';
import { stackedBars, waterfall, bars, loanChart, esc } from './charts.js?v=5';
import { CONCEPTS } from './concepts.js?v=5';

// ---------------------------------------------------------------- palette
const TC = {
  rcf: ['#260226', '#fff'], tla: ['#4A0F4A', '#fff'], tlb: ['#6C146C', '#fff'], uni: ['#8E3F8E', '#fff'],
  snr: ['#B98AB9', '#111827'], mezz: ['#C9A86A', '#111827'], pik: ['#E6D3A8', '#111827'],
  equity: ['#475569', '#fff'],
};
const USE_C = { 'Purchase price (EV)': ['#E8DCE8', '#260226'], 'Transaction fees': ['#D9A3A7', '#111827'], 'Financing fees': ['#C27B81', '#fff'], 'Cash to balance sheet': ['#94A3B8', '#111827'] };

// ---------------------------------------------------------------- formatters
const fx = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const M = (v, sign = false) => (Number.isFinite(v) ? `${sign && v > 0 ? '+' : v < 0 ? '−' : ''}€${Math.abs(v) >= 100 ? Math.abs(v).toFixed(0) : Math.abs(v).toFixed(1)}m` : '–');
const P = (v, d = 1) => (Number.isFinite(v) ? `${(v * 100).toFixed(d)}%` : '–');
const X = (v, d = 1) => (Number.isFinite(v) ? `${v.toFixed(d)}x` : '–');
const PP = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)} pts`;
const axisM = (v) => `€${Math.round(v)}m`;

// ---------------------------------------------------------------- presets
const T = makeTranche;
const PRESETS = {
  sponsor: {
    label: 'Mid-market sponsor deal',
    note: 'Senior TLB + mezzanine, ~5.5x leverage, ~50% equity.',
    lbo: () => structuredClone({ ...DEFAULT_LBO, tranches: [T('rcf', { size: 1 }), T('tlb', { size: 4.5 }), T('mezz', { size: 1 })] }),
  },
  unitranche: {
    label: 'Private credit unitranche',
    note: 'One direct-lending loan with a super-senior RCF. Higher margin, one lender.',
    lbo: () => structuredClone({ ...DEFAULT_LBO, sweep: 0.5, maxLev: 7.0, levStep: 0.25, minLevFloor: 5.0, minIcr: 1.75, tranches: [T('rcf', { size: 0.75 }), T('uni', { size: 5.25 })] }),
  },
  bank: {
    label: 'Conservative bank deal',
    note: 'Lower price, amortising TLA, tight covenants. Fast deleveraging.',
    lbo: () => structuredClone({ ...DEFAULT_LBO, entryMultiple: 8, exitMultiple: 8, sweep: 0.5, maxLev: 4.5, levStep: 0.25, minLevFloor: 3.0, minIcr: 3.0, tranches: [T('rcf', { size: 1 }), T('tla', { size: 2 }), T('tlb', { size: 1.75 })] }),
  },
  vintage21: {
    label: '2021 vintage (cheap money)',
    note: 'Euribor at 0%, 13x entry, 6x TLB + HoldCo PIK. Now add a rate shock.',
    lbo: () => structuredClone({ ...DEFAULT_LBO, base: 0, entryMultiple: 13, exitMultiple: 11, sweep: 0.5, maxLev: 9.5, levStep: 0, minLevFloor: 9.5, minIcr: 1.5, tranches: [T('rcf', { size: 1 }), T('tlb', { size: 6, margin: 0.035 }), T('pik', { size: 1.25, pik: 0.10 })] }),
  },
  hy: {
    label: 'Large-cap bond deal',
    note: 'TLB plus fixed-rate high-yield notes. Bonds are non-call: no sweep.',
    lbo: () => structuredClone({ ...DEFAULT_LBO, revenue: 1500, margin: 0.18, entryMultiple: 11, exitMultiple: 11, minCash: 50, maxLev: 8, levStep: 0, minLevFloor: 8, tranches: [T('rcf', { size: 1 }), T('tlb', { size: 3.5 }), T('snr', { size: 2 })] }),
  },
};

// ---------------------------------------------------------------- state
const STORE = 'pevc-debt-sim-v2';
const state = { tab: 'lbo', preset: 'sponsor', lbo: PRESETS.sponsor.lbo(), loan: { ...DEFAULT_LOAN }, cfYear: 1 };

function sanitize(s) {
  if (!s || typeof s !== 'object') return null;
  const out = { tab: s.tab === 'loan' ? 'loan' : 'lbo', preset: PRESETS[s.preset] ? s.preset : '', cfYear: 1 };
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  out.lbo = {};
  for (const [k, d] of Object.entries(DEFAULT_LBO)) {
    if (k === 'tranches') continue;
    const v = s.lbo?.[k];
    out.lbo[k] = typeof d === 'number' ? num(v, d) : typeof d === 'boolean' ? (typeof v === 'boolean' ? v : d) : (SCENARIOS[v] ? v : d);
  }
  out.lbo.tranches = (Array.isArray(s.lbo?.tranches) ? s.lbo.tranches : [])
    .filter((t) => t && TRANCHE_TYPES[t.type])
    .map((t) => {
      const base = T(t.type);
      const r = {};
      for (const [k, d] of Object.entries(base)) r[k] = typeof d === 'number' ? num(t[k], d) : typeof d === 'boolean' ? (typeof t[k] === 'boolean' ? t[k] : d) : d;
      return r;
    });
  out.loan = {};
  for (const [k, d] of Object.entries(DEFAULT_LOAN)) {
    const v = s.loan?.[k];
    out.loan[k] = typeof d === 'number' ? num(v, d) : typeof d === 'boolean' ? (typeof v === 'boolean' ? v : d) : (['annuity', 'linear', 'bullet', 'balloon'].includes(v) ? v : d);
  }
  return out;
}

function load() {
  try {
    const h = location.hash.match(/s=([^&]+)/);
    const raw = h ? decodeURIComponent(escape(atob(decodeURIComponent(h[1])))) : localStorage.getItem(STORE);
    const s = sanitize(JSON.parse(raw));
    if (s) Object.assign(state, s);
    if (h) history.replaceState(null, '', location.pathname + location.search);
  } catch { /* defaults */ }
}
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify({ tab: state.tab, preset: state.preset, lbo: state.lbo, loan: state.loan })); } catch { /* private mode */ } }, 300);
}
function shareLink() {
  const json = JSON.stringify({ tab: state.tab, preset: state.preset, lbo: state.lbo, loan: state.loan });
  const url = `${location.origin}${location.pathname}#s=${encodeURIComponent(btoa(unescape(encodeURIComponent(json))))}`;
  (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => toast('Link copied: it opens this exact scenario'), () => prompt('Copy this link', url));
}

// ---------------------------------------------------------------- dom helpers
const $ = (s, r = document) => r.querySelector(s);
const q = (id) => `<button type="button" class="q" data-concept="${id}" aria-label="Explain this concept">?</button>`;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2200);
}
const get = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
function set(obj, path, v) {
  const ks = path.split('.'); const last = ks.pop();
  ks.reduce((o, k) => o[k], obj)[last] = v;
}

// unit: pct (stored as decimal), x, m (€m), y (years), n (plain)
function toView(v, unit) { return unit === 'pct' ? +(v * 100).toFixed(4) : v; }
function fromView(v, unit) { return unit === 'pct' ? v / 100 : v; }
const UNIT_LABEL = { pct: '%', x: 'x', m: '€m', y: 'yrs', n: '' };

function field(root, path, spec) {
  const v = toView(get(state[root], path), spec.unit);
  const id = `${root}-${path}`.replace(/\./g, '-');
  return `<div class="field">
    <label for="${id}">${esc(spec.label)} ${spec.c ? q(spec.c) : ''}</label>
    <div class="num-wrap"><input class="num" id="${id}" type="number" inputmode="decimal" step="${spec.step}" min="${spec.min}" max="${spec.max}" value="${v}" data-root="${root}" data-path="${path}" data-unit="${spec.unit}"><span class="unit">${UNIT_LABEL[spec.unit]}</span></div>
    <input type="range" step="${spec.step}" min="${spec.min}" max="${spec.max}" value="${v}" data-root="${root}" data-path="${path}" data-unit="${spec.unit}" aria-label="${esc(spec.label)}">
    ${spec.hint ? `<div class="hint" data-hint="${path}">${spec.hint}</div>` : ''}
  </div>`;
}
function mini(root, path, label, unit, step, min, max) {
  const v = toView(get(state[root], path), unit);
  return `<div class="field"><label>${label}</label><div class="num-wrap"><input class="num" type="number" inputmode="decimal" step="${step}" min="${min}" max="${max}" value="${v}" data-root="${root}" data-path="${path}" data-unit="${unit}" aria-label="${esc(label)}"><span class="unit">${UNIT_LABEL[unit]}</span></div></div>`;
}
const WIDE = () => matchMedia('(min-width: 1025px)').matches;
const group = (title, body, open = false) => `<details class="group" ${open ? 'open' : ''}><summary>${title}</summary><div class="group-body">${body}</div></details>`;

// ================================================================ LBO inputs
function lboInputs() {
  const s = state.lbo;
  const presetOpts = Object.entries(PRESETS).map(([k, p]) => `<option value="${k}" ${state.preset === k ? 'selected' : ''}>${p.label}</option>`).join('') + (state.preset ? '' : '<option value="" selected>Custom</option>');
  const scen = Object.entries(SCENARIOS).map(([k, v]) => `<button type="button" data-scenario="${k}" aria-pressed="${s.scenario === k}">${v.label.replace(' (year 2)', '')}</button>`).join('');

  const deal = `
    <div><div class="row-label" style="margin-bottom:5px">Start from a preset</div><select class="select" id="preset">${presetOpts}</select>
    <div class="hint" style="font-size:11.5px;color:var(--muted);margin-top:5px">${state.preset ? esc(PRESETS[state.preset].note) : 'Your own structure.'} Presets are illustrative, not market data.</div></div>
    <div><div class="row-label" style="margin-bottom:5px">Operating scenario ${q('cov')}</div><div class="seg">${scen}</div></div>
    ${field('lbo', 'rateShock', { label: 'Interest rate shock', unit: 'pct', step: 0.25, min: 0, max: 5, c: 'rates', hint: 'Added to Euribor in every year. Floating debt only.' })}`;

  const company = [
    field('lbo', 'revenue', { label: 'Revenue at entry', unit: 'm', step: 10, min: 20, max: 3000 }),
    field('lbo', 'margin', { label: 'EBITDA margin', unit: 'pct', step: 0.5, min: 5, max: 50, hint: `EBITDA at entry: <b>${M(s.revenue * s.margin)}</b>` }),
    field('lbo', 'growth', { label: 'Revenue growth per year', unit: 'pct', step: 0.5, min: -5, max: 25 }),
    field('lbo', 'marginStep', { label: 'Margin expansion per year', unit: 'pct', step: 0.1, min: -1, max: 2, hint: 'Percentage points of margin added each year (operational improvements).' }),
    field('lbo', 'capex', { label: 'Capex (% of revenue)', unit: 'pct', step: 0.25, min: 0, max: 15, c: 'fcf' }),
    field('lbo', 'nwc', { label: 'Working capital (% of revenue growth)', unit: 'pct', step: 1, min: 0, max: 40, c: 'fcf' }),
    field('lbo', 'da', { label: 'D&A (% of revenue)', unit: 'pct', step: 0.25, min: 0, max: 10, hint: 'Only affects taxes (it is not a cash cost).' }),
    field('lbo', 'tax', { label: 'Corporate tax rate', unit: 'pct', step: 0.5, min: 0, max: 40, c: 'tax' }),
    `<label class="check"><input type="checkbox" data-root="lbo" data-path="interestCap" ${s.interestCap ? 'checked' : ''}> Cap interest deductibility at 30% of EBITDA ${q('tax')}</label>`,
  ].join('');

  const tx = [
    field('lbo', 'entryMultiple', { label: 'Entry EV / EBITDA', unit: 'x', step: 0.25, min: 4, max: 20, c: 'ev', hint: `Enterprise value: <b>${M(s.revenue * s.margin * s.entryMultiple)}</b>` }),
    field('lbo', 'exitMultiple', { label: 'Exit EV / EBITDA', unit: 'x', step: 0.25, min: 4, max: 20, c: 'bridge' }),
    field('lbo', 'hold', { label: 'Holding period', unit: 'y', step: 1, min: 2, max: 8, c: 'returns' }),
    field('lbo', 'txFees', { label: 'Transaction fees (% of EV)', unit: 'pct', step: 0.25, min: 0, max: 6, c: 'su' }),
    field('lbo', 'finFees', { label: 'Financing fees (% of debt)', unit: 'pct', step: 0.25, min: 0, max: 6, c: 'su' }),
    field('lbo', 'minCash', { label: 'Minimum cash balance', unit: 'm', step: 1, min: 0, max: 200, c: 'sweep' }),
  ].join('');

  const included = new Set(s.tranches.map((t) => t.type));
  const addable = TRANCHE_ORDER.filter((k) => !included.has(k));
  const cards = s.tranches.map((t, i) => trancheCard(t, i)).join('');
  const debt = `
    ${field('lbo', 'base', { label: '3M Euribor (base rate)', unit: 'pct', step: 0.05, min: -0.5, max: 6, c: 'rates' })}
    <div class="hint" style="font-size:12px;color:var(--muted)">Size each tranche in turns of entry EBITDA ${q('stack')}</div>
    ${cards}
    ${addable.length ? `<select class="select" id="add-tranche"><option value="">+ Add a tranche…</option>${addable.map((k) => `<option value="${k}">${TRANCHE_TYPES[k].name}</option>`).join('')}</select>` : ''}`;

  const cov = [
    field('lbo', 'sweep', { label: 'Excess cash sweep', unit: 'pct', step: 5, min: 0, max: 100, c: 'sweep', hint: 'Share of cash above the minimum used to prepay loans.' }),
    field('lbo', 'maxLev', { label: 'Max net leverage (year 1)', unit: 'x', step: 0.25, min: 2, max: 12, c: 'cov' }),
    field('lbo', 'levStep', { label: 'Covenant step-down per year', unit: 'x', step: 0.05, min: 0, max: 1, c: 'cov' }),
    field('lbo', 'minLevFloor', { label: 'Step-down floor', unit: 'x', step: 0.25, min: 1, max: 12 }),
    field('lbo', 'minIcr', { label: 'Min interest cover', unit: 'x', step: 0.1, min: 1, max: 6, c: 'cov' }),
  ].join('');

  return group('Deal setup & stress test', deal, true)
    + group('Capital structure', debt, WIDE())
    + group('Price, exit & fees', tx, WIDE())
    + group('Operating model', company)
    + group('Sweep & covenants', cov);
}

function trancheCard(t, i) {
  const d = TRANCHE_TYPES[t.type];
  const p = `tranches.${i}`;
  const e0 = state.lbo.revenue * state.lbo.margin;
  const rate = t.floating
    ? mini('lbo', `${p}.margin`, 'Margin', 'pct', 0.25, 0, 15)
    : mini('lbo', `${p}.coupon`, 'Cash coupon', 'pct', 0.25, 0, 20);
  const third = t.revolver
    ? mini('lbo', `${p}.drawnAtClose`, 'Drawn at close', 'x', 0.25, 0, 3)
    : mini('lbo', `${p}.amort`, 'Amort. / yr', 'pct', 0.5, 0, 50);
  return `<div class="tranche ${t.enabled ? '' : 'off'}" style="--c:${TC[t.type][0]}">
    <div class="tranche-head">
      <label class="switch" title="Include in the structure"><input type="checkbox" data-root="lbo" data-path="${p}.enabled" ${t.enabled ? 'checked' : ''} aria-label="Include ${esc(d.name)}"><span></span></label>
      <b>${esc(d.name)}</b>
      <span class="tag">${esc(d.security)}<br>${t.floating ? 'Euribor +' : 'Fixed'}</span>
      <button type="button" class="q" data-remove="${i}" aria-label="Remove ${esc(d.name)}" title="Remove">×</button>
    </div>
    <p class="blurb">${esc(d.blurb)}</p>
    ${field('lbo', `${p}.size`, { label: t.revolver ? 'Commitment (x EBITDA)' : 'Size (x EBITDA)', unit: 'x', step: 0.25, min: 0, max: 8, hint: `= <b>${M(t.size * e0)}</b>` })}
    <div class="mini">${rate}${mini('lbo', `${p}.pik`, 'PIK', 'pct', 0.25, 0, 20)}${third}</div>
    <div class="mini">${mini('lbo', `${p}.maturity`, 'Maturity', 'y', 1, 1, 12)}${!t.revolver && d.sweep ? `<label class="check" style="grid-column:span 2;font-size:12px"><input type="checkbox" data-root="lbo" data-path="${p}.sweep" ${t.sweep ? 'checked' : ''}> Prepaid by the cash sweep</label>` : `<div class="hint" style="grid-column:span 2;font-size:11px;color:var(--muted);align-self:center">${t.revolver ? 'Drawn automatically if cash runs short.' : 'Non-call: not swept.'}</div>`}</div>
  </div>`;
}

// ================================================================ LBO results
function lboMain() {
  return `
  <div class="intro"><h1>LBO debt structuring</h1>
    <p>Build the capital structure of a buyout, stress it, and see what it does to cash flow, covenants and the sponsor's return. Every chart updates as you move a slider. Click any <span class="q" style="display:inline-grid;place-items:center">?</span> to learn the concept behind it.</p></div>
  <div class="kpis" id="kpis"></div>
  <div class="card"><div class="card-head"><h2>What the numbers say</h2></div><ul class="insights" id="insights"></ul></div>
  <div class="grid2">
    <div class="card"><div class="card-head"><h2>Sources &amp; uses at closing</h2>${q('su')}</div><p class="card-sub">How the purchase is funded. Equity is the plug.</p><div class="chart" id="ch-su"></div><div class="legend" id="lg-su"></div></div>
    <div class="card"><div class="card-head"><h2>Debt paydown &amp; leverage</h2>${q('cov')}</div><p class="card-sub">Debt outstanding at each year-end (bars) and net leverage vs. the covenant (lines, right axis).</p><div class="chart" id="ch-debt"></div><div class="legend" id="lg-debt"></div></div>
    <div class="card"><div class="card-head"><div><h2>Where the cash goes</h2></div>${q('fcf')}</div><div class="card-sub" style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><span>From EBITDA to the change in cash.</span><div class="chips" id="cf-years"></div></div><div class="chart" id="ch-cf"></div></div>
    <div class="card"><div class="card-head"><h2>Value creation bridge</h2>${q('bridge')}</div><p class="card-sub">From the equity cheque to the equity value at exit.</p><div class="chart" id="ch-bridge"></div></div>
    <div class="card"><div class="card-head"><h2>Covenant headroom</h2>${q('cov')}</div><p class="card-sub">How far EBITDA can fall before the leverage covenant breaks. Below zero means breached.</p><div class="chart" id="ch-cov"></div><div class="table-wrap" id="tb-cov" style="margin-top:6px"></div></div>
    <div class="card"><div class="card-head"><h2>Equity IRR sensitivity</h2>${q('returns')}</div><p class="card-sub">Exit multiple (rows) × term debt at entry (columns). Outlined: your case. Wavy underline: covenant breach or cash shortfall.</p><div class="table-wrap" id="tb-sens"></div></div>
  </div>
  <div class="card"><div class="card-head"><h2>Annual model</h2><button type="button" class="btn" id="csv"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v3h16v-3"/></svg>CSV</button></div><p class="card-sub">€ millions. Year 0 is the closing balance sheet.</p><div class="table-wrap" id="tb-model"></div></div>
  <div class="card"><div class="card-head"><h2>Debt schedule by tranche</h2>${q('pik')}</div><p class="card-sub">Opening balance, interest, repayments and closing balance for each tranche.</p><div class="table-wrap" id="tb-debt"></div></div>`;
}

function kpiTile(k, v, s, cls = '', c = '') {
  return `<div class="kpi ${cls}"><div class="k">${k} ${c ? q(c) : ''}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
}

function renderLBO() {
  const a = analyseLBO(state.lbo);
  const p = a.inputs;
  const minCush = a.years.reduce((m, y) => (y.levCushion < m.levCushion ? y : m), a.years[0]);
  const lastY = a.years.at(-1);

  $('#kpis').innerHTML = [
    kpiTile('Equity IRR', P(a.irr), `${PP(a.leverageEffect)} vs. no debt`, 'hero', 'returns'),
    kpiTile('MOIC', X(a.moic, 2), `${a.H}-year hold`, '', 'returns'),
    kpiTile('Entry leverage', X(a.entryLev), `Debt ${M(a.debt0)}`, '', 'stack'),
    kpiTile('Equity cheque', M(a.equity0), `${P(a.equityPct, 0)} of total uses`, a.equity0 <= 0 ? 'bad' : '', 'su'),
    kpiTile('Covenant headroom', a.breaches.length ? `<span class="bad">Breach</span>` : P(minCush.levCushion, 0), a.breaches.length ? `Year ${a.breaches.join(', ')}` : `Tightest: year ${minCush.year}`, '', 'cov'),
    kpiTile('Exit net leverage', X(lastY.netLev), `From ${X(a.nd0 / a.ebitda0)} at entry`, '', 'cov'),
  ].join('');

  $('#insights').innerHTML = insights(a).map(([c, t]) => `<li class="${c}"><span>${t}</span></li>`).join('');

  // ---- sources & uses
  const W = (id) => Math.max(260, $(id).clientWidth);
  const su = [
    ...a.sources.map((x) => ({ name: x.label, color: TC[x.type][0], ink: TC[x.type][1], values: [x.value, 0] })),
    ...a.uses.map((u) => ({ name: u.label.replace('Purchase price (EV)', 'Enterprise value').replace('Cash to balance sheet', 'Cash'), color: USE_C[u.label][0], ink: USE_C[u.label][1], values: [0, u.value] })),
  ];
  $('#ch-su').innerHTML = stackedBars({
    width: W('#ch-su'), height: 300, cats: ['Sources', 'Uses'], series: su, fmt: axisM, segLabels: true, barMax: 150, label: 'Sources and uses',
    tip: (i) => (i === 0 ? a.sources : a.uses).map((x) => `${esc(x.label)}: <b>${M(x.value)}</b> (${P(x.value / a.totalUses, 0)})`).join('<br>'),
  });
  $('#lg-su').innerHTML = su.filter((s) => s.values.some((v) => v > 0)).map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('');

  // ---- debt paydown
  const types = [...new Set(a.years[0].tranches.map((t) => t.type))];
  const cats = ['Close', ...a.years.map((y) => `Y${y.year}`)];
  const dSeries = types.map((ty) => {
    const tr = (state.lbo.tranches.find((t) => t.type === ty));
    const open = a.years[0].tranches.find((t) => t.type === ty).open;
    return { name: TRANCHE_TYPES[ty].short, color: TC[ty][0], values: [open, ...a.years.map((y) => y.tranches.find((t) => t.type === ty).close)], tr };
  });
  $('#ch-debt').innerHTML = stackedBars({
    width: W('#ch-debt'), height: 300, cats, series: dSeries, fmt: axisM, rfmt: (v) => `${v.toFixed(1)}x`, label: 'Debt by tranche',
    lines: [
      { name: 'Net leverage', color: '#111827', values: [a.nd0 / a.ebitda0, ...a.years.map((y) => y.netLev)] },
      { name: 'Covenant', color: '#B4434A', dash: true, step: true, values: [p.maxLev, ...a.years.map((y) => y.covLev)] },
    ],
    tip: (i) => {
      const rows = dSeries.filter((s) => s.values[i] > 0.005).map((s) => `${s.name}: <b>${M(s.values[i])}</b>`);
      const y = i ? a.years[i - 1] : null;
      return `<b>${cats[i]}</b><br>${rows.join('<br>') || 'No debt'}<br>Net leverage: <b>${X(y ? y.netLev : a.nd0 / a.ebitda0)}</b>${y ? ` (max ${X(y.covLev, 2)})` : ''}`;
    },
  });
  $('#lg-debt').innerHTML = dSeries.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('') + '<span><i class="ln" style="background:#111827"></i>Net debt / EBITDA</span><span><i class="dash" style="border-color:#B4434A"></i>Covenant max</span>';

  // ---- cash flow waterfall
  state.cfYear = Math.min(Math.max(1, state.cfYear), a.H);
  $('#cf-years').innerHTML = a.years.map((y) => `<button type="button" data-cfyear="${y.year}" aria-pressed="${y.year === state.cfYear}">Y${y.year}</button>`).join('');
  const y = a.years[state.cfYear - 1];
  const steps = [
    { label: 'EBITDA', value: y.ebitda, kind: 'start' },
    { label: 'Capex', value: -y.capex },
    { label: 'NWC', value: -y.dNwc },
    { label: 'Taxes', value: -y.taxes, tip: `<b>Taxes</b><br>${M(-y.taxes, true)}<br>Interest deducted: ${M(y.deductible)}${y.disallowed > 0.05 ? `<br>Above the 30% cap: ${M(y.disallowed)}` : ''}` },
    { label: 'Interest', value: -y.cashInterest, tip: `<b>Cash interest</b><br>${M(-y.cashInterest, true)}${y.pikInterest > 0 ? `<br>Plus ${M(y.pikInterest)} PIK (not cash)` : ''}` },
    { label: 'Repaid', value: -y.mandatory, tip: `<b>Scheduled repayment</b><br>${M(-y.mandatory, true)}<br>Amortisation and maturities` },
  ];
  if (y.rcfDraw > 0.005 || y.rcfRepay > 0.005) steps.push({ label: y.rcfDraw > 0.005 ? 'RCF drawn' : 'RCF repaid', value: y.rcfDraw - y.rcfRepay });
  steps.push({ label: 'Sweep', value: -y.sweep, tip: `<b>Cash sweep</b><br>${M(-y.sweep, true)}<br>${P(p.sweep, 0)} of excess cash prepays loans` });
  steps.push({ label: 'Δ Cash', value: steps.slice(1).reduce((s, x) => s + x.value, y.ebitda), kind: 'end' });
  $('#ch-cf').innerHTML = waterfall({ width: W('#ch-cf'), height: 300, steps: steps.filter((s) => s.kind || Math.abs(s.value) > 0.005), fmt: (v, sg) => M(v, sg), totalColor: '#380538', label: `Cash flow year ${y.year}` });

  // ---- bridge
  $('#ch-bridge').innerHTML = waterfall({ width: W('#ch-bridge'), height: 300, steps: a.bridge, fmt: (v, sg) => M(v, sg), totalColor: '#475569', label: 'Value creation bridge' });

  // ---- covenants
  $('#ch-cov').innerHTML = bars({
    width: W('#ch-cov'), height: 230, cats: a.years.map((y) => `Y${y.year}`), values: a.years.map((y) => y.levCushion), fmt: (v) => P(v, 0),
    colors: a.years.map((y) => (y.levCushion < 0 ? '#B4434A' : y.levCushion < 0.15 ? '#B7791F' : '#2F7D5B')),
    refs: [{ value: 0, label: '', color: '#B4434A' }], label: 'EBITDA cushion',
    tip: (i) => { const yy = a.years[i]; return `<b>Year ${yy.year}</b><br>Net leverage ${X(yy.netLev, 2)} vs max ${X(yy.covLev, 2)}<br>EBITDA can fall <b>${P(yy.levCushion, 0)}</b> before breach<br>Interest cover ${X(yy.icr)} vs min ${X(p.minIcr)}`; },
  });
  $('#tb-cov').innerHTML = `<table class="fin"><thead><tr><th>Test</th>${a.years.map((y) => `<th>Y${y.year}</th>`).join('')}</tr></thead><tbody>
    <tr><td>Net debt / EBITDA</td>${a.years.map((y) => `<td class="${y.levBreach ? 'neg' : ''}">${X(y.netLev, 2)}</td>`).join('')}</tr>
    <tr class="sub"><td>Maximum</td>${a.years.map((y) => `<td>${X(y.covLev, 2)}</td>`).join('')}</tr>
    <tr><td>EBITDA / cash interest</td>${a.years.map((y) => `<td class="${y.icrBreach ? 'neg' : ''}">${Number.isFinite(y.icr) ? X(y.icr) : 'n/a'}</td>`).join('')}</tr>
    <tr class="sub"><td>Minimum</td>${a.years.map(() => `<td>${X(p.minIcr)}</td>`).join('')}</tr></tbody></table>`;

  // ---- sensitivity
  const termLev = state.lbo.tranches.filter((t) => t.enabled && !t.revolver).reduce((s, t) => s + t.size, 0);
  const levs = [-2, -1, 0, 1, 2].map((d) => +(termLev + d).toFixed(2)).filter((v) => v >= 0);
  const exits = [-2, -1, 0, 1, 2].map((d) => p.exitMultiple + d).filter((v) => v > 0);
  const grid = sensitivity(state.lbo, exits, levs);
  const heat = (r) => {
    if (!Number.isFinite(r)) return '#F1F5F9';
    const t = Math.max(-1, Math.min(1, (r - 0.15) / 0.12));
    return t >= 0 ? `rgba(47,125,91,${0.12 + 0.55 * t})` : `rgba(180,67,74,${0.12 + 0.55 * -t})`;
  };
  $('#tb-sens').innerHTML = `<table class="fin heat"><thead><tr><th>Exit ↓ / Debt →</th>${levs.map((l) => `<th>${X(l, 2)}</th>`).join('')}</tr></thead><tbody>${grid.map((row, i) => `<tr><th>${X(exits[i], 2)}</th>${row.map((c) => `<td style="background:${heat(c.irr)}" class="${c.exit === p.exitMultiple && Math.abs(c.lev - termLev) < 1e-9 ? 'base' : ''} ${c.breach ? 'breach' : ''}" data-tip="${esc(`Exit ${X(c.exit, 2)}, term debt ${X(c.lev, 2)}<br>IRR <b>${P(c.irr)}</b>, MOIC <b>${X(c.moic, 2)}</b>${c.breach ? '<br>Covenant breach or cash shortfall' : ''}`)}">${Number.isFinite(c.irr) ? P(c.irr) : 'n/a'}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

  // ---- annual model
  const yrs = a.years;
  const row = (label, f, cls = '', y0 = '') => `<tr class="${cls}"><td>${label}</td><td>${y0}</td>${yrs.map((yy) => { const v = f(yy); return `<td class="${typeof v === 'number' && v < -0.0005 ? 'neg' : ''}">${typeof v === 'number' ? fx(v) : v}</td>`; }).join('')}</tr>`;
  const sec = (t) => `<tr class="sec"><td colspan="${yrs.length + 2}">${t}</td></tr>`;
  $('#tb-model').innerHTML = `<table class="fin"><thead><tr><th></th><th>Y0</th>${yrs.map((yy) => `<th>Y${yy.year}</th>`).join('')}</tr></thead><tbody>
    ${sec('Operations')}
    ${row('Revenue', (yy) => yy.revenue, '', fx(p.revenue))}
    ${row('Growth', (yy) => P(yy.growth), 'sub')}
    ${row('EBITDA', (yy) => yy.ebitda, 'total', fx(a.ebitda0))}
    ${row('Margin', (yy) => P(yy.margin), 'sub', P(p.margin))}
    ${row('Capex', (yy) => -yy.capex)}
    ${row('Increase in working capital', (yy) => -yy.dNwc)}
    ${row('Cash taxes', (yy) => -yy.taxes)}
    ${row('Free cash flow for debt service', (yy) => yy.fcf, 'total')}
    ${sec('Debt service')}
    ${row('Cash interest and fees', (yy) => -yy.cashInterest)}
    ${row('PIK interest (non-cash)', (yy) => yy.pikInterest, 'sub')}
    ${row('Interest above the 30% cap', (yy) => yy.disallowed, 'sub')}
    ${row('Scheduled repayments', (yy) => -yy.mandatory)}
    ${row('RCF drawn / (repaid)', (yy) => yy.rcfDraw - yy.rcfRepay)}
    ${row('Cash sweep', (yy) => -yy.sweep)}
    ${row('Cash shortfall', (yy) => (yy.shortfall > 0.005 ? -yy.shortfall : 0))}
    ${sec('Balance sheet')}
    ${row('Closing cash', (yy) => yy.cash, '', fx(p.minCash))}
    ${row('Total debt', (yy) => yy.debt, 'total', fx(a.debt0))}
    ${row('Net debt', (yy) => yy.netDebt, '', fx(a.nd0))}
    ${sec('Credit ratios')}
    ${row('Net debt / EBITDA', (yy) => X(yy.netLev, 2), '', X(a.nd0 / a.ebitda0, 2))}
    ${row('EBITDA / cash interest', (yy) => (Number.isFinite(yy.icr) ? X(yy.icr) : 'n/a'))}
    ${row('Debt service cover (DSCR)', (yy) => (Number.isFinite(yy.dscr) ? X(yy.dscr, 2) : 'n/a'))}
    ${sec('Exit')}
    <tr><td>Enterprise value at exit</td><td></td>${yrs.map((yy, i) => `<td>${i === yrs.length - 1 ? fx(a.evExit) : ''}</td>`).join('')}</tr>
    <tr><td>Less net debt</td><td></td>${yrs.map((yy, i) => `<td class="neg">${i === yrs.length - 1 ? fx(-yy.netDebt) : ''}</td>`).join('')}</tr>
    <tr class="total"><td>Equity value</td><td class="neg">${fx(-a.equity0)}</td>${yrs.map((yy, i) => `<td>${i === yrs.length - 1 ? fx(a.eqExit) : ''}</td>`).join('')}</tr>
  </tbody></table>`;

  // ---- debt schedule
  $('#tb-debt').innerHTML = `<table class="fin"><thead><tr><th></th>${yrs.map((yy) => `<th>Y${yy.year}</th>`).join('')}</tr></thead><tbody>${types.map((ty) => {
    const tt = (yy) => yy.tranches.find((t) => t.type === ty);
    const r = (label, f, cls = '') => `<tr class="${cls}"><td>${label}</td>${yrs.map((yy) => `<td>${f(tt(yy))}</td>`).join('')}</tr>`;
    return `<tr class="sec"><td colspan="${yrs.length + 1}"><i style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${TC[ty][0]};margin-right:6px"></i>${TRANCHE_TYPES[ty].name}</td></tr>
      ${r('Opening balance', (t) => fx(t.open))}
      ${r('Cash rate', (t) => P(t.cashRate, 2), 'sub')}
      ${r('Cash interest', (t) => fx(t.cashInt), 'sub')}
      ${r('PIK accrued', (t) => fx(t.pikInt), 'sub')}
      ${r('Drawn', (t) => fx(t.draw), 'sub')}
      ${r('Scheduled repayment', (t) => fx(-t.mand), 'sub')}
      ${r('Prepaid (sweep)', (t) => fx(-t.sweep), 'sub')}
      ${r('Closing balance', (t) => fx(t.close), 'total')}`;
  }).join('')}</tbody></table>`;

  $('#mbar').innerHTML = `<div><small>IRR</small><b>${P(a.irr)}</b></div><div><small>MOIC</small><b>${X(a.moic, 2)}</b></div><div><small>Leverage</small><b>${X(a.entryLev)}</b></div><div><small>Covenants</small><b>${a.breaches.length ? 'Breach' : 'Pass'}</b></div>`;
  lastLBO = a;
}
let lastLBO = null;

function insights(a) {
  const L = [];
  const p = a.inputs;
  if (a.equity0 <= 0) L.push(['bad', `Debt covers more than the whole purchase price: the equity cheque is ${M(a.equity0)}. No lender would fund this; reduce the tranche sizes.`]);
  L.push([a.irr >= 0.2 ? 'good' : a.irr >= 0.12 ? '' : 'bad', `The sponsor turns <b>${M(a.equity0)}</b> into <b>${M(a.eqExit)}</b> in ${a.H} years: <b>${P(a.irr)}</b> IRR, <b>${X(a.moic, 2)}</b> MOIC. As a rule of thumb, buyout funds target 20%+ gross IRR and 2.0–3.0x.`]);
  if (Number.isFinite(a.leverageEffect)) {
    L.push([a.leverageEffect >= 0 ? '' : 'bad', a.leverageEffect >= 0
      ? `Debt adds <b>${PP(a.leverageEffect)}</b> of IRR compared with buying the company with equity only (${P(a.unlevered.irr)}). Part of that is the tax shield: interest saves <b>${M(a.taxShield)}</b> of tax over the hold.`
      : `Debt <b>reduces</b> the IRR by ${PP(-a.leverageEffect).slice(1)}: the cost of debt is above what the business returns, so leverage works against the equity.`]);
  }
  const drivers = a.bridge.filter((b) => !b.kind && b.label !== 'Fees');
  const gain = drivers.filter((d) => d.value > 0).reduce((s, d) => s + d.value, 0);
  const top = drivers.reduce((m, d) => (d.value > m.value ? d : m), drivers[0]);
  if (gain > 0 && top.value > 0) L.push(['', `<b>${top.label === 'Multiple' ? 'Multiple expansion' : top.label}</b> is the largest source of value (${P(top.value / gain, 0)} of the gross gain).${p.exitMultiple < p.entryMultiple ? ` Multiple compression costs ${M(-(p.exitMultiple - p.entryMultiple) * a.years.at(-1).ebitda)}.` : ''}`]);
  const lb = a.years.filter((y) => y.levBreach);
  const ib = a.years.filter((y) => y.icrBreach);
  if (lb.length) L.push(['bad', `Leverage covenant <b>breached in year ${lb.map((y) => y.year).join(', ')}</b> (${X(lb[0].netLev, 2)} vs. a ${X(lb[0].covLev, 2)} maximum). Lenders could call the loans: the sponsor would need to inject equity or pay for a waiver.`]);
  if (ib.length) L.push(['bad', `Interest cover <b>below ${X(p.minIcr)} in year ${ib.map((y) => y.year).join(', ')}</b>: the company barely earns its interest bill.`]);
  if (!lb.length && !ib.length) {
    const m = a.years.reduce((mm, y) => (y.levCushion < mm.levCushion ? y : mm), a.years[0]);
    L.push([m.levCushion < 0.15 ? 'warn' : 'good', `All covenants pass. Tightest point: year ${m.year}, where EBITDA could fall <b>${P(m.levCushion, 0)}</b> before the leverage test breaks.${m.levCushion < 0.15 ? ' That is thin; lenders usually want 25–35% at closing.' : ''}`]);
  }
  const draws = a.years.filter((y) => y.rcfDraw > 0.05);
  if (draws.length) L.push(['warn', `The revolver is drawn in year ${draws.map((y) => y.year).join(', ')} (${M(draws.reduce((s, y) => s + y.rcfDraw, 0))}) to keep cash at the minimum.`]);
  if (a.shortfalls.length) L.push(['bad', `<b>Cash shortfall</b> in year ${a.shortfalls.join(', ')} even after drawing the RCF (${M(Math.max(...a.years.map((y) => y.shortfall)))}). The company cannot pay its debt: a default unless the sponsor adds equity.`]);
  if (a.maturing.length) L.push(['warn', `${a.maturing.join(', ')} matures before the exit and has to be repaid or refinanced from the company's cash.`]);
  const dis = a.years.reduce((s, y) => s + y.disallowed, 0);
  if (dis > 0.05) L.push(['warn', `${M(dis)} of interest is above the 30%-of-EBITDA limit and gets no tax deduction. Past that point, extra debt stops saving tax.`]);
  if (a.totalPik > 0.05) L.push(['', `PIK interest adds <b>${M(a.totalPik)}</b> to the debt without using any cash. It is repaid at exit, out of the equity value.`]);
  return L;
}

// ================================================================ Loan Lab
function loanInputs() {
  const s = state.loan;
  const prof = [['annuity', 'Annuity'], ['linear', 'Linear'], ['bullet', 'Bullet'], ['balloon', 'Balloon']]
    .map(([k, l]) => `<button type="button" data-profile="${k}" aria-pressed="${s.profile === k}">${l}</button>`).join('');
  const freq = [[1, 'Annual'], [2, 'Semi-annual'], [4, 'Quarterly'], [12, 'Monthly']]
    .map(([k, l]) => `<button type="button" data-freq="${k}" aria-pressed="${s.freq === k}">${l}</button>`).join('');
  const loanBody = [
    field('loan', 'principal', { label: 'Amount borrowed', unit: 'm', step: 1, min: 1, max: 1000 }),
    field('loan', 'years', { label: 'Maturity', unit: 'y', step: 1, min: 1, max: 30 }),
    `<div><div class="row-label" style="margin-bottom:5px">Repayment profile ${q('amort')}</div><div class="seg">${prof}</div></div>`,
    s.profile === 'balloon' ? field('loan', 'balloon', { label: 'Balloon at maturity', unit: 'pct', step: 5, min: 0, max: 90 }) : '',
    s.profile !== 'bullet' ? field('loan', 'grace', { label: 'Grace period (interest only)', unit: 'y', step: 1, min: 0, max: Math.max(0, s.years - 1) }) : '',
    `<div><div class="row-label" style="margin-bottom:5px">Payment frequency</div><div class="seg">${freq}</div></div>`,
  ].join('');
  const rateBody = [
    `<div class="seg"><button type="button" data-floating="1" aria-pressed="${s.floating}">Floating</button><button type="button" data-floating="0" aria-pressed="${!s.floating}">Fixed</button></div>`,
    s.floating ? field('loan', 'base', { label: 'Euribor', unit: 'pct', step: 0.05, min: -0.5, max: 6, c: 'rates' }) + field('loan', 'margin', { label: 'Margin', unit: 'pct', step: 0.05, min: 0, max: 12, c: 'rates' })
      : field('loan', 'fixedRate', { label: 'Fixed rate', unit: 'pct', step: 0.05, min: 0, max: 20, c: 'rates' }),
    field('loan', 'fee', { label: 'Upfront fee', unit: 'pct', step: 0.25, min: 0, max: 6, c: 'allin' }),
  ].join('');
  return group('The loan', loanBody, true) + group('Pricing', rateBody, WIDE());
}

function loanMain() {
  return `
  <div class="intro"><h1>Loan Lab</h1><p>One loan, every repayment profile. See how the shape of the repayments changes the interest bill, the size of each payment and the true cost once fees are included. This is the building block of every tranche in the LBO structurer.</p></div>
  <div class="kpis" id="kpis"></div>
  <div class="card"><div class="card-head"><h2>Payments and balance</h2>${q('amort')}</div><p class="card-sub">Each column is one payment: <span style="color:#C9A86A;font-weight:700">interest</span> + <span style="color:#380538;font-weight:700">principal</span>. The dashed line is the balance still owed (right axis).</p><div class="chart" id="ch-loan"></div></div>
  <div class="grid2">
    <div class="card"><div class="card-head"><h2>Same loan, four profiles</h2>${q('wal')}</div><p class="card-sub">Total interest paid over the life of the loan. The longer the money stays borrowed (WAL), the more interest you pay.</p><div class="chart" id="ch-cmp"></div><div class="table-wrap" id="tb-cmp"></div></div>
    <div class="card"><div class="card-head"><h2>What the numbers say</h2></div><ul class="insights" id="insights"></ul></div>
  </div>
  <div class="card"><div class="card-head"><h2>Repayment schedule</h2></div><p class="card-sub">€ millions.</p><div class="table-wrap" id="tb-loan" style="max-height:480px;overflow-y:auto"></div></div>`;
}

function renderLoan() {
  const r = runLoan(state.loan);
  const s = r.inputs;
  const per = { 1: 'year', 2: 'half-year', 4: 'quarter', 12: 'month' }[s.freq];
  $('#kpis').innerHTML = [
    kpiTile('All-in cost', P(r.allIn, 2), `Rate + ${P(s.fee, 2)} fee`, 'hero', 'allin'),
    kpiTile('Nominal rate', P(r.rate, 2), s.floating ? `Euribor ${P(s.base, 2)} + ${P(s.margin, 2)}` : 'Fixed', '', 'rates'),
    kpiTile('Total interest', M(r.totalInterest), `${P(r.totalInterest / s.principal, 0)} of principal`),
    kpiTile('First payment', M(r.firstPayment), `per ${per}`, '', 'amort'),
    kpiTile('Largest payment', M(r.maxPayment), r.maxPayment > r.firstPayment * 1.5 ? 'at maturity' : `per ${per}`, '', 'amort'),
    kpiTile('Avg. life (WAL)', `${fx(r.wal, 2)}y`, `Legal maturity ${s.years}y`, '', 'wal'),
  ].join('');

  const W = (id) => Math.max(260, $(id).clientWidth);
  const lbl = (i) => { const row = r.rows[i]; return s.freq === 1 ? `Y${row.k}` : `${fx(row.t, s.freq === 12 ? 2 : 1)}y`; };
  $('#ch-loan').innerHTML = loanChart({
    width: W('#ch-loan'), height: 300, fmt: axisM,
    interest: r.rows.map((x) => x.interest), principal: r.rows.map((x) => x.principal), balance: r.rows.map((x) => x.close),
    xLabel: (i) => (s.freq === 1 ? `Y${i + 1}` : Number.isInteger(r.rows[i].t) ? `Y${r.rows[i].t}` : ''),
    tip: (i) => { const x = r.rows[i]; return `<b>Payment ${x.k}</b> (${lbl(i)})<br>Interest: <b>${M(x.interest)}</b><br>Principal: <b>${M(x.principal)}</b><br>Total: <b>${M(x.payment)}</b><br>Balance after: ${M(x.close)}`; },
  });

  const cmp = compareProfiles(state.loan);
  const names = { annuity: 'Annuity', linear: 'Linear', bullet: 'Bullet', balloon: 'Balloon' };
  $('#ch-cmp').innerHTML = bars({
    width: W('#ch-cmp'), height: 220, cats: cmp.map((c) => names[c.profile]), values: cmp.map((c) => c.totalInterest), fmt: (v) => M(v),
    colors: cmp.map((c) => (c.profile === s.profile ? '#380538' : '#D8C4D8')), barMax: 56, label: 'Interest by profile',
    tip: (i) => `<b>${names[cmp[i].profile]}</b><br>Total interest ${M(cmp[i].totalInterest)}<br>WAL ${fx(cmp[i].wal, 2)} years<br>Largest payment ${M(cmp[i].maxPayment)}`,
  });
  $('#tb-cmp').innerHTML = `<table class="fin"><thead><tr><th>Profile</th><th>Interest</th><th>WAL</th><th>Largest payment</th></tr></thead><tbody>${cmp.map((c) => `<tr style="${c.profile === s.profile ? 'font-weight:700' : ''}"><td>${names[c.profile]}</td><td>${fx(c.totalInterest)}</td><td>${fx(c.wal, 2)}y</td><td>${fx(c.maxPayment)}</td></tr>`).join('')}</tbody></table>`;

  const best = cmp.reduce((m, c) => (c.totalInterest < m.totalInterest ? c : m), cmp[0]);
  const L = [];
  L.push(['', `You borrow <b>${M(s.principal)}</b>${s.fee > 0 ? ` but receive ${M(s.principal - r.feeAmt)} after the ${P(s.fee, 2)} fee` : ''} and repay <b>${M(s.principal + r.totalInterest)}</b> over ${s.years} years.`]);
  if (s.fee > 0) L.push(['warn', `The fee lifts the true cost from ${P(r.effective, 2)} to <b>${P(r.allIn, 2)}</b> a year. A fee hurts more on short or fast-amortising loans, because it is spread over less time.`]);
  if (s.freq > 1) L.push(['', `Paying every ${per} compounds the rate: ${P(r.rate, 2)} nominal is ${P(r.effective, 2)} effective per year.`]);
  L.push(['', `With this profile the money is outstanding for <b>${fx(r.wal, 2)} years</b> on average. ${names[best.profile]} is the cheapest in total interest (${M(best.totalInterest)}) because it repays principal fastest.`]);
  if (s.profile === 'bullet' || s.profile === 'balloon') L.push(['warn', `${M(r.rows.at(-1).principal)} falls due at maturity. The borrower must refinance or sell assets to repay it: this is refinancing risk.`]);
  if (s.floating) L.push(['', `Floating rate: if Euribor rises 2 points, the rate becomes ${P(r.rate + 0.02, 2)} and the bill moves with it. Try it with the Euribor slider.`]);
  $('#mbar').innerHTML = `<div><small>All-in cost</small><b>${P(r.allIn, 2)}</b></div><div><small>Interest</small><b>${M(r.totalInterest)}</b></div><div><small>1st payment</small><b>${M(r.firstPayment)}</b></div>`;
  $('#insights').innerHTML = L.map(([c, t]) => `<li class="${c}"><span>${t}</span></li>`).join('');

  $('#tb-loan').innerHTML = `<table class="fin"><thead><tr><th>#</th><th>Time</th><th>Opening</th><th>Interest</th><th>Principal</th><th>Payment</th><th>Closing</th></tr></thead><tbody>${r.rows.map((x) => `<tr><td>${x.k}</td><td>${fx(x.t, 2)}y</td><td>${fx(x.open, 2)}</td><td>${fx(x.interest, 2)}</td><td>${fx(x.principal, 2)}</td><td>${fx(x.payment, 2)}</td><td>${fx(x.close, 2)}</td></tr>`).join('')}
    <tr class="total"><td>Total</td><td></td><td></td><td>${fx(r.totalInterest, 2)}</td><td>${fx(s.principal, 2)}</td><td>${fx(r.totalInterest + s.principal, 2)}</td><td></td></tr></tbody></table>`;
}

// ================================================================ shell
function renderInputs() {
  $('#side').innerHTML = state.tab === 'lbo' ? lboInputs() : loanInputs();
}
function renderMainShell() {
  $('#main').innerHTML = state.tab === 'lbo' ? lboMain() : loanMain();
  document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', t.dataset.tab === state.tab));
  document.title = `${state.tab === 'lbo' ? 'LBO Structurer' : 'Loan Lab'} · Debt Structure Simulator · Comillas PE&VC Club`;
}
let raf = 0;
function render() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    try { state.tab === 'lbo' ? renderLBO() : renderLoan(); } catch (e) { console.error(e); }
    save();
  });
}
function full() { renderInputs(); renderMainShell(); render(); }

function refreshHints() {
  // dependent hints next to inputs (EBITDA, EV, € size of tranches)
  if (state.tab !== 'lbo') return;
  const s = state.lbo, e0 = s.revenue * s.margin;
  const h = (path, html) => { const el = document.querySelector(`[data-hint="${path}"]`); if (el) el.innerHTML = html; };
  h('margin', `EBITDA at entry: <b>${M(e0)}</b>`);
  h('entryMultiple', `Enterprise value: <b>${M(e0 * s.entryMultiple)}</b>`);
  s.tranches.forEach((t, i) => h(`tranches.${i}.size`, `= <b>${M(t.size * e0)}</b>`));
}

function onInput(e) {
  const el = e.target;
  if (!el.dataset || !el.dataset.path) return;
  const root = state[el.dataset.root];
  if (el.type === 'checkbox') {
    set(root, el.dataset.path, el.checked);
    if (el.dataset.root === 'lbo') state.preset = '';
    if (/\.enabled$/.test(el.dataset.path)) el.closest('.tranche')?.classList.toggle('off', !el.checked);
    render(); return;
  }
  let v = parseFloat(el.value);
  if (!Number.isFinite(v)) return;
  const min = parseFloat(el.min), max = parseFloat(el.max);
  if (e.type === 'change' || el.type === 'range') v = Math.min(max, Math.max(min, v));
  set(root, el.dataset.path, fromView(v, el.dataset.unit));
  if (el.dataset.root === 'lbo' && state.preset && el.dataset.path !== 'rateShock') { state.preset = ''; const sel = $('#preset'); if (sel && !sel.querySelector('option[value=""]')) sel.insertAdjacentHTML('beforeend', '<option value="" selected>Custom</option>'); else if (sel) sel.value = ''; }
  // keep the twin control in sync
  document.querySelectorAll(`[data-root="${el.dataset.root}"][data-path="${el.dataset.path}"]`).forEach((o) => { if (o !== el && o.type !== 'checkbox') o.value = toView(get(root, el.dataset.path), el.dataset.unit); });
  if (e.type === 'change' && el.type === 'number') el.value = toView(get(root, el.dataset.path), el.dataset.unit);
  if (el.dataset.root === 'loan' && el.dataset.path === 'years') { renderInputs(); }
  refreshHints();
  render();
}

function onClick(e) {
  const b = e.target.closest('button, a[data-concept]');
  if (!b) return;
  if (b.dataset.concept) { e.preventDefault(); openConcept(b.dataset.concept); return; }
  if (b.dataset.tab) { state.tab = b.dataset.tab; full(); window.scrollTo({ top: 0 }); return; }
  if (b.dataset.scenario) { state.lbo.scenario = b.dataset.scenario; state.preset = state.preset; renderInputs(); render(); return; }
  if (b.dataset.cfyear) { state.cfYear = +b.dataset.cfyear; render(); return; }
  if (b.dataset.remove !== undefined) { state.lbo.tranches.splice(+b.dataset.remove, 1); state.preset = ''; renderInputs(); render(); return; }
  if (b.dataset.profile) { state.loan.profile = b.dataset.profile; renderInputs(); render(); return; }
  if (b.dataset.freq) { state.loan.freq = +b.dataset.freq; renderInputs(); render(); return; }
  if (b.dataset.floating) { state.loan.floating = b.dataset.floating === '1'; renderInputs(); render(); return; }
  if (b.id === 'csv') { downloadCSV(); return; }
  if (b.id === 'share') { shareLink(); return; }
  if (b.id === 'reset') {
    if (state.tab === 'lbo') { state.preset = 'sponsor'; state.lbo = PRESETS.sponsor.lbo(); } else state.loan = { ...DEFAULT_LOAN };
    full(); toast('Back to the default case'); return;
  }
  if (b.id === 'open-concepts') { openConcept(); return; }
  if (b.id === 'close-concepts') { closeConcepts(); }
}

function onChangeSelect(e) {
  if (e.target.id === 'preset' && e.target.value) {
    state.preset = e.target.value; state.lbo = PRESETS[state.preset].lbo(); renderInputs(); render();
    $('#side').querySelectorAll('details.group')[1]?.setAttribute('open', '');
  }
  if (e.target.id === 'add-tranche' && e.target.value) {
    const ty = e.target.value;
    state.lbo.tranches.push(T(ty, { size: ty === 'rcf' ? 1 : 1 }));
    state.lbo.tranches.sort((a, b) => TRANCHE_ORDER.indexOf(a.type) - TRANCHE_ORDER.indexOf(b.type));
    state.preset = ''; renderInputs(); render();
  }
}

function downloadCSV() {
  const a = lastLBO; if (!a) return;
  const ys = a.years;
  const rows = [['€m', 'Y0', ...ys.map((y) => `Y${y.year}`)]];
  const add = (label, f, y0 = '') => rows.push([label, y0, ...ys.map((y) => f(y))]);
  add('Revenue', (y) => y.revenue, a.inputs.revenue);
  add('EBITDA', (y) => y.ebitda, a.ebitda0);
  add('Capex', (y) => -y.capex);
  add('Increase in NWC', (y) => -y.dNwc);
  add('Cash taxes', (y) => -y.taxes);
  add('FCF for debt service', (y) => y.fcf);
  add('Cash interest and fees', (y) => -y.cashInterest);
  add('PIK interest', (y) => y.pikInterest);
  add('Scheduled repayments', (y) => -y.mandatory);
  add('RCF drawn / (repaid)', (y) => y.rcfDraw - y.rcfRepay);
  add('Cash sweep', (y) => -y.sweep);
  add('Closing cash', (y) => y.cash, a.inputs.minCash);
  for (const ty of new Set(ys[0].tranches.map((t) => t.type))) add(`${TRANCHE_TYPES[ty].short} closing balance`, (y) => y.tranches.find((t) => t.type === ty).close, ys[0].tranches.find((t) => t.type === ty).open);
  add('Total debt', (y) => y.debt, a.debt0);
  add('Net debt / EBITDA', (y) => y.netLev, a.nd0 / a.ebitda0);
  add('Covenant max', (y) => y.covLev);
  add('EBITDA / cash interest', (y) => y.icr);
  rows.push([]);
  rows.push(['Equity invested', a.equity0]); rows.push(['Equity at exit', a.eqExit]); rows.push(['MOIC', a.moic]); rows.push(['IRR', a.irr]);
  const csv = rows.map((r) => r.map((v) => (typeof v === 'number' ? (Number.isFinite(v) ? v.toFixed(4) : '') : `"${String(v).replace(/"/g, '""')}"`)).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'lbo-debt-model.csv' });
  document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------- concepts drawer
let lastFocus = null;
function buildConcepts() {
  $('#drawer-nav').innerHTML = CONCEPTS.map((c) => `<a href="#c-${c.id}" data-jump="${c.id}">${esc(c.title.replace(/\?$/, '').replace('What is a leveraged buyout', 'LBO'))}</a>`).join('');
  $('#drawer-body').innerHTML = CONCEPTS.map((c) => `<section class="concept" id="c-${c.id}"><h3>${esc(c.title)}</h3>${c.body}</section>`).join('');
  $('#drawer-nav').addEventListener('click', (e) => { const a = e.target.closest('[data-jump]'); if (!a) return; e.preventDefault(); jump(a.dataset.jump); });
}
function jump(id) {
  const el = document.getElementById(`c-${id}`); if (!el) return;
  el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
}
function openConcept(id) {
  lastFocus = document.activeElement;
  $('#drawer').classList.add('on'); $('#scrim').classList.add('on');
  $('#drawer').setAttribute('aria-hidden', 'false');
  $('#close-concepts').focus({ preventScroll: true });
  if (id) setTimeout(() => jump(id), 60); else $('#drawer-body').scrollTop = 0;
}
function closeConcepts() {
  $('#drawer').classList.remove('on'); $('#scrim').classList.remove('on');
  $('#drawer').setAttribute('aria-hidden', 'true');
  lastFocus?.focus?.({ preventScroll: true });
}

// ---------------------------------------------------------------- tooltip
function initTips() {
  const tip = $('#tip');
  const move = (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (!t || !t.getAttribute('data-tip')) { tip.classList.remove('on'); return; }
    tip.innerHTML = t.getAttribute('data-tip');
    tip.classList.add('on');
    const pad = 14, w = tip.offsetWidth, h = tip.offsetHeight;
    let x = e.clientX + pad, y = e.clientY + pad;
    if (x + w > innerWidth - 8) x = e.clientX - w - pad;
    if (y + h > innerHeight - 8) y = e.clientY - h - pad;
    tip.style.left = `${Math.max(8, x)}px`; tip.style.top = `${Math.max(8, y)}px`;
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerdown', move);
  document.addEventListener('scroll', () => tip.classList.remove('on'), { passive: true });
}

// ---------------------------------------------------------------- boot
load();
buildConcepts();
full();
initTips();
document.addEventListener('input', onInput);
document.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') onChangeSelect(e); else if (e.target.type === 'number') onInput(e); });
document.addEventListener('click', onClick);
$('#scrim').addEventListener('click', closeConcepts);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#drawer').classList.contains('on')) closeConcepts(); });
let lastW = innerWidth;
new ResizeObserver(() => { if (Math.abs(innerWidth - lastW) > 4) { lastW = innerWidth; render(); } }).observe(document.body);
