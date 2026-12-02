// Small SVG chart kit. Every chart is rendered at the container's real width,
// so labels never scale down or get cut off; app.js re-renders on resize.

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function niceStep(range, count) {
  const raw = range / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
}

export function ticks(min, max, count = 5) {
  if (max === min) max = min + 1;
  const step = niceStep(max - min, count);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(10));
  return out;
}

const scale = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);

/** Wrap a label into at most two lines that fit `w` px (approx. 6px per char). */
function wrap(label, w, cw = 6.2) {
  const max = Math.max(4, Math.floor(w / cw));
  if (label.length <= max) return [label];
  const words = label.split(' ');
  let a = '';
  while (words.length && (a + ' ' + words[0]).trim().length <= max) a = (a + ' ' + words.shift()).trim();
  if (!a) a = words.shift();
  let b = words.join(' ');
  if (b.length > max) b = b.slice(0, max - 1) + '…';
  return b ? [a, b] : [a];
}

function xLabels(cats, x, bw, y0, band) {
  const small = band < 50;
  return cats.map((c, i) => {
    const lines = wrap(c, band - 3, small ? 5.4 : 6.2);
    return `<text x="${x(i) + bw / 2}" y="${y0 + 16}" text-anchor="middle"${small ? ' style="font-size:9.5px"' : ''}>${lines.map((l, j) => `<tspan x="${x(i) + bw / 2}" dy="${j ? 12 : 0}">${esc(l)}</tspan>`).join('')}</text>`;
  }).join('');
}

/**
 * Stacked bars with optional line overlays on a right axis.
 * opts: { width, height, cats, series:[{name,color,values}], lines:[{name,color,values,dash,step}],
 *         fmt, rfmt, tip(i) -> html, segLabels, rightMin, rightMax, barMax }
 */
export function stackedBars(o) {
  const W = o.width, H = o.height || 280;
  const hasRight = (o.lines || []).length > 0;
  const m = { t: 14, r: hasRight ? 46 : 12, b: o.cats.some((c) => c.length > 10) ? 42 : 30, l: 46 };
  const n = o.cats.length;
  const totals = o.cats.map((_, i) => o.series.reduce((s, se) => s + Math.max(0, se.values[i] || 0), 0));
  const yT = ticks(0, Math.max(1e-6, ...totals), 5);
  const y = scale(0, yT.at(-1), H - m.b, m.t);
  const band = (W - m.l - m.r) / n;
  const bw = Math.min(o.barMax || 64, band * 0.62);
  const x = (i) => m.l + band * i + (band - bw) / 2;

  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(o.label || 'chart')}">`;
  s += yT.map((t) => `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${esc(o.fmt(t))}</text>`).join('');
  for (let i = 0; i < n; i++) {
    let acc = 0;
    const tip = o.tip ? esc(o.tip(i)) : '';
    s += `<g data-tip="${tip}">`;
    s += `<rect x="${x(i) - (band - bw) / 2}" y="${m.t}" width="${band}" height="${H - m.b - m.t}" fill="transparent"/>`;
    o.series.forEach((se) => {
      const v = Math.max(0, se.values[i] || 0);
      if (v <= 0) return;
      const y1 = y(acc + v), y0 = y(acc);
      s += `<rect x="${x(i)}" y="${y1}" width="${bw}" height="${Math.max(0.5, y0 - y1 - 1)}" rx="2" fill="${se.color}"/>`;
      if (o.segLabels && y0 - y1 > 26 && bw > 60) {
        s += `<text x="${x(i) + bw / 2}" y="${(y0 + y1) / 2 - 2}" text-anchor="middle" style="fill:${se.ink || '#fff'};font-weight:600">${esc(se.name)}</text>`;
        s += `<text x="${x(i) + bw / 2}" y="${(y0 + y1) / 2 + 11}" text-anchor="middle" style="fill:${se.ink || '#fff'};opacity:.85">${esc(o.fmt(v))}</text>`;
      }
      acc += v;
    });
    if (o.totals !== false && totals[i] > 0 && band >= 56) s += `<text class="lbl" x="${x(i) + bw / 2}" y="${y(totals[i]) - 5}" text-anchor="middle">${esc(o.fmt(totals[i]))}</text>`;
    s += `</g>`;
  }
  s += `<line class="axis" x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}"/>`;
  s += xLabels(o.cats, x, bw, H - m.b, band);

  if (hasRight) {
    const all = o.lines.flatMap((l) => l.values).filter(Number.isFinite);
    const rT = ticks(o.rightMin ?? 0, Math.max(o.rightMax ?? 0, ...all), 5);
    const yr = scale(rT[0], rT.at(-1), H - m.b, m.t);
    s += rT.map((t) => `<text x="${W - m.r + 8}" y="${yr(t) + 4}">${esc(o.rfmt(t))}</text>`).join('');
    for (const l of o.lines) {
      const pts = l.values.map((v, i) => [x(i) + bw / 2, yr(v)]);
      let d;
      if (l.step) d = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px - band / 2},${py}L${px + band / 2},${py}`).join('');
      else d = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join('');
      s += `<path d="${d}" fill="none" stroke="${l.color}" stroke-width="2.2" ${l.dash ? 'stroke-dasharray="5 4"' : ''} stroke-linejoin="round"/>`;
      if (!l.step) s += pts.map(([px, py]) => `<circle cx="${px}" cy="${py}" r="3.5" fill="#fff" stroke="${l.color}" stroke-width="2"/>`).join('');
    }
  }
  return s + '</svg>';
}

/** Waterfall. steps: [{label, value, kind:'start'|'end'|undefined, tip}] */
export function waterfall(o) {
  const W = o.width, H = o.height || 280;
  const m = { t: 18, r: 10, b: 44, l: 46 };
  let run = 0;
  const bars = o.steps.map((st) => {
    if (st.kind === 'start' || st.kind === 'end') { run = st.value; return { ...st, a: 0, b: st.value }; }
    const a = run; run += st.value; return { ...st, a, b: run };
  });
  const lo = Math.min(0, ...bars.map((b) => Math.min(b.a, b.b)));
  const hi = Math.max(...bars.map((b) => Math.max(b.a, b.b)));
  const yT = ticks(lo, hi, 5);
  const y = scale(yT[0], yT.at(-1), H - m.b, m.t);
  const band = (W - m.l - m.r) / bars.length;
  const bw = Math.min(56, band * 0.66);
  const x = (i) => m.l + band * i + (band - bw) / 2;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(o.label || 'waterfall')}">`;
  s += yT.map((t) => `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${esc(o.fmt(t))}</text>`).join('');
  bars.forEach((b, i) => {
    const total = b.kind === 'start' || b.kind === 'end';
    const color = total ? (o.totalColor || '#380538') : b.value >= 0 ? '#2F7D5B' : '#B4434A';
    const top = y(Math.max(b.a, b.b)), bot = y(Math.min(b.a, b.b));
    s += `<g data-tip="${esc(b.tip || `<b>${b.label}</b><br>${o.fmt(b.value, true)}`)}">`;
    s += `<rect x="${x(i) - (band - bw) / 2}" y="${m.t}" width="${band}" height="${H - m.b - m.t}" fill="transparent"/>`;
    s += `<rect x="${x(i)}" y="${top}" width="${bw}" height="${Math.max(1, bot - top)}" rx="2" fill="${color}" ${total ? '' : 'fill-opacity=".9"'}/>`;
    const vy = b.value >= 0 || total ? top - 5 : bot + 12;
    s += `<text class="lbl" x="${x(i) + bw / 2}" y="${vy}" text-anchor="middle">${esc(o.fmt(b.value, !total))}</text>`;
    if (i < bars.length - 1) s += `<line x1="${x(i) + bw}" x2="${x(i + 1)}" y1="${y(b.b)}" y2="${y(b.b)}" stroke="#94A3B8" stroke-dasharray="2 2"/>`;
    s += `</g>`;
  });
  s += `<line class="axis" x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}"/>`;
  s += xLabels(bars.map((b) => b.label), x, bw, H - m.b, band);
  return s + '</svg>';
}

/** Simple bars with per-bar colour and dashed reference lines. */
export function bars(o) {
  const W = o.width, H = o.height || 240;
  const m = { t: 16, r: 12, b: 30, l: 46 };
  const vals = o.values;
  const refs = o.refs || [];
  const lo = Math.min(0, ...vals, ...refs.map((r) => r.value));
  const hi = Math.max(0, ...vals, ...refs.map((r) => r.value));
  const yT = ticks(lo, hi, 5);
  const y = scale(yT[0], yT.at(-1), H - m.b, m.t);
  const band = (W - m.l - m.r) / vals.length;
  const bw = Math.min(o.barMax || 48, band * 0.6);
  const x = (i) => m.l + band * i + (band - bw) / 2;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(o.label || 'bars')}">`;
  s += yT.map((t) => `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${esc(o.fmt(t))}</text>`).join('');
  vals.forEach((v, i) => {
    const top = y(Math.max(0, v)), bot = y(Math.min(0, v));
    s += `<g data-tip="${esc(o.tip ? o.tip(i) : o.fmt(v))}">`;
    s += `<rect x="${x(i) - (band - bw) / 2}" y="${m.t}" width="${band}" height="${H - m.b - m.t}" fill="transparent"/>`;
    s += `<rect x="${x(i)}" y="${top}" width="${bw}" height="${Math.max(1, bot - top)}" rx="2" fill="${o.colors[i]}"/>`;
    s += `<text class="lbl" x="${x(i) + bw / 2}" y="${v >= 0 ? top - 5 : bot + 12}" text-anchor="middle">${esc(o.fmt(v))}</text></g>`;
  });
  s += `<line class="axis" x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}"/>`;
  for (const r of refs) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(r.value)}" y2="${y(r.value)}" stroke="${r.color}" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${W - m.r}" y="${y(r.value) - 5}" text-anchor="end" style="fill:${r.color};font-weight:600">${esc(r.label)}</text>`;
  s += xLabels(o.cats, x, bw, H - m.b, band);
  return s + '</svg>';
}

/** Area (balance) + stacked columns (interest, principal) for the Loan Lab. */
export function loanChart(o) {
  const W = o.width, H = o.height || 280;
  const m = { t: 14, r: 50, b: 30, l: 46 };
  const n = o.balance.length;
  const pay = o.interest.map((v, i) => v + o.principal[i]);
  const yT = ticks(0, Math.max(...pay), 5);
  const y = scale(0, yT.at(-1), H - m.b, m.t);
  const bT = ticks(0, Math.max(...o.balance), 5);
  const yb = scale(0, bT.at(-1), H - m.b, m.t);
  const band = (W - m.l - m.r) / n;
  const bw = Math.max(1, Math.min(28, band * 0.7));
  const cx = (i) => m.l + band * i + band / 2;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Loan schedule">`;
  s += yT.map((t) => `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${esc(o.fmt(t))}</text>`).join('');
  s += bT.map((t) => `<text x="${W - m.r + 8}" y="${yb(t) + 4}">${esc(o.fmt(t))}</text>`).join('');
  const area = `M${cx(0)},${yb(0)}` + o.balance.map((v, i) => `L${cx(i)},${yb(v)}`).join('') + `L${cx(n - 1)},${yb(0)}Z`;
  s += `<path d="${area}" fill="#6C146C" fill-opacity=".08"/>`;
  s += `<path d="${o.balance.map((v, i) => `${i ? 'L' : 'M'}${cx(i)},${yb(v)}`).join('')}" fill="none" stroke="#6C146C" stroke-width="2" stroke-dasharray="5 3"/>`;
  for (let i = 0; i < n; i++) {
    const yi = y(o.interest[i]), yp = y(pay[i]);
    s += `<g data-tip="${esc(o.tip(i))}"><rect x="${cx(i) - band / 2}" y="${m.t}" width="${band}" height="${H - m.b - m.t}" fill="transparent"/>`;
    s += `<rect x="${cx(i) - bw / 2}" y="${yi}" width="${bw}" height="${Math.max(0, H - m.b - yi)}" fill="#C9A86A"/>`;
    s += `<rect x="${cx(i) - bw / 2}" y="${yp}" width="${bw}" height="${Math.max(0, yi - yp)}" fill="#380538"/></g>`;
  }
  s += `<line class="axis" x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}"/>`;
  const every = Math.ceil(n / Math.max(1, Math.floor((W - m.l - m.r) / 44)));
  for (let i = 0; i < n; i++) if ((i + 1) % every === 0 || n <= 12) s += `<text x="${cx(i)}" y="${H - m.b + 16}" text-anchor="middle">${esc(o.xLabel(i))}</text>`;
  return s + '</svg>';
}
