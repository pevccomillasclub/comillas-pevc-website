// Educational content for the Concepts drawer. Each "?" button in the app opens
// the matching entry. Keep the text short, exact and tied to what the model does.

export const CONCEPTS = [
  {
    id: 'lbo', title: 'What is a leveraged buyout?',
    body: `<p>A private equity fund buys a company using a mix of its own money (<b>equity</b>) and borrowed money (<b>debt</b>). The company's own cash flows repay the debt. At exit the fund sells the company and keeps the equity value.</p>
<p>Debt is cheaper than equity and the interest is tax-deductible, so using more of it raises the return on the equity cheque, up to the point where the company can no longer carry it.</p>`,
  },
  {
    id: 'ev', title: 'Enterprise value and multiples',
    body: `<p>Companies are priced as a multiple of EBITDA (earnings before interest, taxes, depreciation and amortisation), a proxy for operating cash generation.</p>
<div class="formula">Enterprise value = EBITDA × EV/EBITDA multiple</div>
<p>The model assumes a <b>cash-free, debt-free</b> purchase: the buyer pays the enterprise value and puts in its own capital structure.</p>
<p class="try">Try it: lower the exit multiple below the entry multiple ("multiple compression") and watch the returns bridge.</p>`,
  },
  {
    id: 'su', title: 'Sources and uses',
    body: `<p>The deal on one page. <b>Uses</b> is everything that has to be paid at closing; <b>sources</b> is how it is funded. They must be equal.</p>
<div class="formula">Uses    = EV + transaction fees + financing fees + minimum cash
Sources = Σ debt tranches + sponsor equity
Equity  = Uses − Debt   (the plug)</div>
<p>Fees are a real cost to the equity: they are paid on day one and never come back.</p>`,
  },
  {
    id: 'stack', title: 'The capital structure (debt stack)',
    body: `<p>Tranches rank by <b>seniority</b>: who gets paid first if the company fails. The more junior the tranche, the higher the price it charges.</p>
<ul>
<li><b>RCF</b>: revolving line for liquidity, super-senior, mostly undrawn. Undrawn amounts pay a commitment fee (here 35% of the margin).</li>
<li><b>Term Loan A</b>: bank debt that amortises heavily. Cheap, but it eats cash flow.</li>
<li><b>Term Loan B</b>: sold to institutional investors (CLOs, funds). Minimal amortisation, bullet at maturity, usually covenant-lite.</li>
<li><b>Unitranche</b>: one private-credit loan that replaces senior + junior debt. Faster and more certain, at a higher margin.</li>
<li><b>High-yield notes</b>: fixed-coupon bonds, unsecured, non-call for the first years (so no cash sweep).</li>
<li><b>Mezzanine</b>: subordinated, part cash coupon, part PIK.</li>
<li><b>HoldCo PIK</b>: sits above the operating company, so it is structurally subordinated to all opco debt. Fully PIK.</li>
</ul>
<p>Sizes are set as a multiple of entry EBITDA, which is how lenders actually quote leverage.</p>`,
  },
  {
    id: 'rates', title: 'Floating vs. fixed rates',
    body: `<p>Bank loans and private credit are <b>floating</b>: the rate resets with a reference rate (Euribor in Europe) plus a fixed <b>margin</b> (spread) that prices the borrower's credit risk.</p>
<div class="formula">Cash rate = max(Euribor, floor) + margin</div>
<p>Bonds and mezzanine usually pay a <b>fixed</b> coupon. A rate shock raises the interest bill on floating debt only; this is why sponsors buy interest-rate hedges (not modelled here).</p>
<p class="try">Try it: load the "2021 vintage" preset and add a 3–4% rate shock.</p>`,
  },
  {
    id: 'pik', title: 'PIK interest',
    body: `<p><b>Payment-in-kind</b> interest is not paid in cash: it is added to the loan balance and compounds.</p>
<div class="formula">Balance(t) = Balance(t−1) × (1 + PIK rate)</div>
<p>It protects cash flow today but the debt grows every year and is repaid at exit, out of the equity. PIK interest is still an interest expense for tax purposes.</p>`,
  },
  {
    id: 'fcf', title: 'Free cash flow and debt service',
    body: `<div class="formula">FCF (available for debt service) = EBITDA − capex − ΔNWC − cash taxes
Levered FCF = FCF − cash interest</div>
<p>Each year the model pays cash interest, then <b>mandatory amortisation</b> and any maturing tranche, then uses what is left (above the minimum cash) to repay the RCF and sweep the term loans.</p>
<p>ΔNWC is the cash tied up as the company grows: here, a fixed % of the revenue increase. Interest is charged on the <b>opening</b> balance of each year, which keeps the model free of circular references.</p>`,
  },
  {
    id: 'amort', title: 'Amortisation profiles',
    body: `<ul>
<li><b>Annuity (French)</b>: equal total payments. Interest-heavy at first, principal-heavy at the end. Typical for mortgages.</li>
<li><b>Linear</b>: equal principal repayments, so payments fall over time. Less total interest than an annuity.</li>
<li><b>Bullet</b>: interest only, all principal at maturity. Lowest payments, highest total interest, all the refinancing risk at the end.</li>
<li><b>Balloon</b>: annuity on part of the loan plus a large final payment.</li>
</ul>
<div class="formula">Annuity payment = (P − FV/(1+r)^n) × r / (1 − (1+r)^−n)</div>`,
  },
  {
    id: 'wal', title: 'Weighted average life (WAL)',
    body: `<p>The average time until each euro of principal is repaid. A 5-year bullet has a WAL of 5 years; an amortising 5-year loan is closer to 3. Lenders price and match funding on WAL, not on legal maturity.</p>
<div class="formula">WAL = Σ (time × principal repaid) / total principal</div>`,
  },
  {
    id: 'allin', title: 'All-in cost (with fees)',
    body: `<p>The nominal rate ignores fees. An upfront fee means the borrower receives less than the face value but repays all of it, so the true cost is higher.</p>
<div class="formula">All-in cost = annualised IRR of [ −(P − fee), payment₁, …, paymentₙ ]</div>
<p>With quarterly payments the effective annual rate is also above the nominal rate: (1 + r/4)⁴ − 1.</p>`,
  },
  {
    id: 'sweep', title: 'Cash sweep and the revolver',
    body: `<p>Loan agreements often require a share of <b>excess cash flow</b> to prepay debt. The model applies it in order of seniority, to prepayable loans only (RCF first, then TLA, TLB, unitranche). Bonds and mezzanine are non-call and are never swept.</p>
<p>If cash falls below the minimum, the <b>RCF</b> is drawn automatically. If the RCF is full, the model shows a <b>liquidity shortfall</b>: in real life, a default unless the sponsor injects equity.</p>
<p class="try">Try it: set the sweep to 0% and to 100% and compare IRR and exit leverage.</p>`,
  },
  {
    id: 'cov', title: 'Covenants',
    body: `<p>Financial covenants are tests the borrower must pass. Two classics:</p>
<div class="formula">Net leverage = (Debt − Cash) / EBITDA  ≤  maximum
Interest cover = EBITDA / cash interest  ≥  minimum</div>
<p><b>Maintenance</b> covenants (bank loans, TLA, unitranche) are tested every quarter, and the maximum usually steps down over time. <b>Covenant-lite</b> TLBs and bonds only have incurrence tests; there is often a "springing" covenant on the RCF when it is drawn.</p>
<p>The <b>EBITDA cushion</b> is how far EBITDA can fall before the leverage test is breached. Lenders like 25–35% at closing.</p>`,
  },
  {
    id: 'tax', title: 'Interest tax shield and the 30% cap',
    body: `<p>Interest is tax-deductible, so debt lowers taxes. The value of that saving is the <b>tax shield</b>: the model measures it against the same deal with no debt.</p>
<p>In Spain (Corporate Income Tax Law, art. 16) and across the EU (ATAD), net financial expense is only deductible up to <b>30% of EBITDA</b>, with a €1m safe harbour. Above that, extra debt stops saving tax.</p>
<p>Simplified here: disallowed interest is not carried forward, tax losses are carried forward without limit, and there is no separate limit on acquisition debt.</p>`,
  },
  {
    id: 'returns', title: 'IRR and MOIC',
    body: `<div class="formula">MOIC = equity at exit / equity invested
IRR  = MOIC^(1/years) − 1   (one cash in, one cash out)</div>
<p>MOIC says how much money you made; IRR says how fast. Holding longer usually raises MOIC but lowers IRR. As a rule of thumb, buyout funds underwrite to roughly 20%+ gross IRR and 2.0–3.0x MOIC.</p>
<p>The model compares the deal with an <b>all-equity</b> version: the difference is the leverage effect.</p>`,
  },
  {
    id: 'bridge', title: 'Value creation bridge',
    body: `<p>Where does the equity gain come from?</p>
<div class="formula">EBITDA growth   = (EBITDA_exit − EBITDA_entry) × entry multiple
Multiple change = (exit multiple − entry multiple) × EBITDA_exit
Debt paydown    = net debt_entry − net debt_exit
Fees            = − transaction and financing fees</div>
<p>The pieces add up exactly to the change in equity value. Funds want most of it from EBITDA growth, not from multiple expansion they cannot control.</p>`,
  },
  {
    id: 'refi', title: 'Maturities and refinancing risk',
    body: `<p>If a tranche matures before the exit, the model repays it from cash, drawing the RCF if needed. If that is not enough, you see a shortfall. In practice the company would have to refinance at whatever the market offers at the time, which is the risk many 2021 deals faced in 2023–24.</p>`,
  },
  {
    id: 'limits', title: 'What this model leaves out',
    body: `<ul>
<li>Annual periods, interest on opening balances, flat Euribor (plus an optional shock).</li>
<li>No hedging, no prepayment premiums or make-whole, no dividend recaps, no management equity.</li>
<li>Simplified tax (see the 30% cap entry). Exit at the end of the last year, no exit fees.</li>
<li>Presets are illustrative assumptions, not market data.</li>
</ul>
<p>It is a teaching and first-pass structuring tool, not an investment recommendation.</p>`,
  },
];
