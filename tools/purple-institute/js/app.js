// Purple Institute — UI. Pure logic lives in core.js.
import * as C from './core.js?v=2';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (x) => `${Math.round(x * 100)}%`;
const KEY = 'pi.v2';
const main = $('#main');

let bank = [];
let byId = new Map();
let terms = [];
let termById = new Map();
let matcher;
let TOPICS = [];
let sortDraft = null; // { i, order: [] } for the sorting question on screen
let timerId = null;
let glFilter = { q: '', topic: '', starred: false, limit: 60 };

/* ---------- Storage ---------- */
function defaults() {
  return { stats: {}, starred: [], history: [], prefs: { topics: null, levels: null, count: 20, unseenFirst: true, examLevel: 'all' }, session: null, exam: null, lastSession: null, lastExam: null, migrated: false };
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    const d = defaults();
    return { ...d, ...s, prefs: { ...d.prefs, ...(s.prefs || {}) }, stats: s.stats || {} };
  } catch { return defaults(); }
}
const store = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private mode */ } }

/* ---------- Helpers ---------- */
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('on'), 2200);
}
function linked(text, skip = []) {
  return C.linkTerms(text, matcher, { skip }).map((s) => (s.id == null ? esc(s.text) : `<button type="button" class="term" data-act="term" data-id="${s.id}">${esc(s.text)}</button>`)).join('');
}
function optLabel(v) { return v === true ? 'True' : v === false ? 'False' : String(v); }
function answerText(q) { return q.type === 'sorting' ? q.order.join(' → ') : optLabel(q.answer); }
function responseText(q, r) {
  if (r == null || (Array.isArray(r) && !r.length)) return '<i>No answer</i>';
  return esc(Array.isArray(r) ? r.join(' → ') : optLabel(r));
}
function debtLink(q) {
  if (!C.isDebtQuestion(q)) return '';
  const lbo = /\b(LBOs?|buyouts?|sponsor|leveraged)\b/i.test(`${q.question} ${q.explanation}`);
  return `<a class="tool-link" href="/tools/debt-simulator/${lbo ? '#lbo' : ''}" target="_blank" rel="noopener">${lbo ? 'Build this LBO in the Debt Simulator' : 'Model the debt in the Debt Simulator'} →</a>`;
}
function pills(q, extra = '') {
  return `<div class="pills"><span class="pill">${esc(q.topic)}</span><span class="pill lvl-${q.difficulty}">${C.LEVEL_LABEL[q.difficulty]}</span>${q.type === 'sorting' ? '<span class="pill">Order</span>' : ''}${extra}</div>`;
}
function fmtDate(t) { return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
function bar(label, seen, ok, total, right) {
  return `<div class="bar-row"><span>${esc(label)}</span><span>${right}</span><div class="bar"><i class="ok" style="width:${(ok / total) * 100}%"></i><i class="seen" style="width:${((seen - ok) / total) * 100}%"></i></div></div>`;
}

/* ---------- Routing ---------- */
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, arg] = h.split('/');
  return { name: name || 'practice', arg };
}
function go(hash) { if (location.hash === `#${hash}`) render(); else location.hash = hash; }

function render() {
  clearInterval(timerId);
  const { name, arg } = route();
  const views = { practice: viewPractice, quiz: viewQuiz, results: viewResults, exam: viewExam, 'exam-results': viewExamResults, review: viewReview, glossary: viewGlossary };
  (views[name] || viewPractice)(arg);
  const tab = { quiz: store.session?.mode === 'review' ? 'review' : 'practice', results: store.lastSession?.mode === 'review' ? 'review' : 'practice', 'exam-results': 'exam' }[name] || (views[name] ? name : 'practice');
  document.querySelectorAll('.tab').forEach((t) => (t.dataset.tab === tab ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current')));
  const due = C.reviewQueue(bank, store.stats).length;
  const badge = $('#review-badge');
  badge.hidden = !due;
  badge.textContent = due;
}

/* ---------- Practice setup ---------- */
function viewPractice() {
  const p = store.prefs;
  const topics = p.topics ?? TOPICS;
  const levels = p.levels ?? C.LEVELS;
  const pool = C.filterBank(bank, { topics, levels });
  const levelPool = C.filterBank(bank, { levels });
  const s = store.session;
  const all = C.progressBy(bank, store.stats, 'topic');
  const seen = Object.keys(store.stats).filter((id) => byId.has(+id));
  const n = seen.reduce((a, id) => a + store.stats[id].n, 0);
  const ok = seen.reduce((a, id) => a + store.stats[id].ok, 0);
  const mastered = seen.filter((id) => store.stats[id].box >= C.MASTERED_BOX).length;
  const byLevel = C.progressBy(bank, store.stats, 'difficulty');
  const counts = [10, 20, 30, 0];

  main.innerHTML = `
    <section class="intro">
      <h1>Purple Institute</h1>
      <p>${bank.length} practice questions on alternative investments, written by the club. Pick your topics and level, answer at your own pace and read why each answer is right. Anything you miss comes back in <a href="#review">Review</a> on a spaced schedule.</p>
    </section>
    ${s ? `<div class="banner"><b>Session in progress</b><span class="muted">${s.responses.filter((r) => r != null).length} of ${s.ids.length} answered${s.mode === 'review' ? ' · review' : ''}</span><span class="spacer"></span><button class="btn" data-act="discard">Discard</button><a class="btn primary" href="#quiz">Resume</a></div>` : ''}
    <div class="cols">
      <section class="card">
        <h2>Practice session</h2>
        <p class="card-sub">Instant feedback and an explanation after every question.</p>
        <div class="label">Topics <span><button class="link" data-act="topics-all">All</button> · <button class="link" data-act="topics-none">None</button></span></div>
        <div class="chips">${TOPICS.map((t) => `<button class="chip" data-act="topic" data-v="${esc(t)}" aria-pressed="${topics.includes(t)}">${esc(t)} <small>${levelPool.filter((q) => q.topic === t).length}</small></button>`).join('')}</div>
        <div class="label">Levels</div>
        <div class="chips">${C.LEVELS.map((l) => `<button class="chip" data-act="level" data-v="${l}" aria-pressed="${levels.includes(l)}">${C.LEVEL_LABEL[l]} <small>${C.filterBank(bank, { topics, levels: [l] }).length}</small></button>`).join('')}</div>
        <div class="label">Questions</div>
        <div class="seg">${counts.map((c) => `<button data-act="count" data-v="${c}" aria-pressed="${p.count === c}">${c || 'All'}</button>`).join('')}</div>
        <div class="label">Order</div>
        <label class="check"><input type="checkbox" data-act="unseen" ${p.unseenFirst ? 'checked' : ''}/> Questions I have not seen yet first</label>
        <div class="start-row">
          <button class="btn primary big" data-act="start" ${pool.length ? '' : 'disabled'}>Start ${p.count ? Math.min(p.count, pool.length) : pool.length} questions</button>
          <span class="muted">${pool.length} match your filters</span>
        </div>
      </section>
      <section class="card">
        <h2>Your progress</h2>
        <p class="card-sub">A question counts as mastered after four correct answers in a row on the spaced schedule (three after a miss).</p>
        <div class="kpis">
          <div class="kpi"><small>Seen</small><b>${seen.length}</b><span class="muted"> / ${bank.length}</span></div>
          <div class="kpi"><small>Accuracy</small><b>${n ? pct(ok / n) : '–'}</b></div>
          <div class="kpi"><small>Mastered</small><b>${mastered}</b></div>
        </div>
        <div class="label">By topic</div>
        <div class="bars">${TOPICS.map((t) => { const o = all[t]; return bar(t, o.seen, o.mastered, o.total, `${o.seen}/${o.total}${o.n ? ` · ${pct(o.ok / o.n)}` : ''}`); }).join('')}</div>
        <div class="label">By level</div>
        <div class="bars">${C.LEVELS.map((l) => { const o = byLevel[l]; return bar(C.LEVEL_LABEL[l], o.seen, o.mastered, o.total, `${o.seen}/${o.total}${o.n ? ` · ${pct(o.ok / o.n)}` : ''}`); }).join('')}</div>
        <div class="legend"><span><i style="background:var(--purple-hi)"></i>Mastered</span><span><i style="background:#D9C4D9"></i>Seen</span><span class="spacer"></span>${seen.length ? '<button class="link" data-act="reset-progress">Reset progress</button>' : ''}</div>
      </section>
    </div>`;
}

function startSession(questions, mode) {
  store.session = { mode, ids: questions.map((q) => q.id), pres: questions.map((q) => C.presentation(q)), responses: questions.map(() => null), i: 0, started: Date.now() };
  sortDraft = null;
  save();
  go('quiz');
}

/* ---------- Quiz (practice + review) ---------- */
function viewQuiz() {
  const s = store.session;
  if (!s) { go(store.lastSession ? 'results' : 'practice'); return; }
  const q = byId.get(s.ids[s.i]);
  const pres = s.pres[s.i];
  const resp = s.responses[s.i];
  const answered = resp != null;
  const done = s.responses.filter((r) => r != null).length;
  const right = s.ids.reduce((a, id, i) => a + (s.responses[i] != null && C.isCorrect(byId.get(id), s.responses[i]) ? 1 : 0), 0);
  const last = s.i === s.ids.length - 1;
  const correct = answered && C.isCorrect(q, resp);

  main.innerHTML = `
    <div class="quiz">
      <div class="quiz-top">
        <button class="btn ghost" data-act="end">✕ End</button>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${s.ids.length}" aria-valuenow="${done}"><i style="width:${(done / s.ids.length) * 100}%"></i></div>
        <span class="count">${s.i + 1} / ${s.ids.length} · ✓ ${right}</span>
      </div>
      <article class="card">
        ${pills(q, s.mode === 'review' ? '<span class="pill flagged">Review</span>' : '')}
        <h2 class="qtext">${esc(q.question)}</h2>
        ${questionBody(q, pres, resp, { answered, live: false, index: s.i })}
        ${answered ? `
          <div class="feedback ${correct ? 'ok' : 'ko'}">
            <h3>${correct ? '✓ Correct' : '✗ Not quite'}</h3>
            ${q.type === 'sorting' && !correct ? `<p style="margin-bottom:8px">Correct order:</p><ol class="solution">${q.order.map((x) => `<li>${esc(x)}</li>`).join('')}</ol><p style="margin-top:8px"></p>` : ''}
            <p>${linked(q.explanation)}</p>
            ${debtLink(q)}
          </div>
          <div class="actions"><button class="btn primary big" data-act="next" id="next">${last ? 'See results' : 'Next question'} →</button><span class="kbd"><kbd>Enter</kbd> to continue</span></div>`
        : `<div class="actions">${q.type === 'sorting' ? `<button class="btn primary" data-act="check" ${sortDraft?.order.length === pres.length ? '' : 'disabled'}>Check order</button><button class="btn" data-act="sort-reset">Start again</button>` : `<span class="kbd">${q.type === 'true_false' ? '<kbd>T</kbd> / <kbd>F</kbd>' : '<kbd>1</kbd>–<kbd>4</kbd>'} to answer</span>`}</div>`}
      </article>
    </div>`;
  if (answered) $('#next')?.focus({ preventScroll: true });
}

function questionBody(q, pres, resp, { answered, live, index }) {
  if (q.type === 'sorting') return sortingBody(q, pres, resp, { answered, live, index });
  const isTF = q.type === 'true_false';
  const opts = pres.map((o, k) => {
    let cls = '';
    if (answered) cls = o === q.answer ? 'right' : o === resp ? 'wrong' : 'dim';
    else if (live && o === resp) cls = 'selected';
    const key = isTF ? (o ? 'T' : 'F') : 'ABCD'[k];
    return `<button class="opt ${cls}" data-act="pick" data-k="${k}" ${answered ? 'disabled' : ''}><span class="key">${key}</span><span>${esc(optLabel(o))}</span></button>`;
  }).join('');
  return `<div class="options ${isTF ? 'tf' : ''}">${opts}</div>`;
}

function sortingBody(q, pres, resp, { answered, live, index }) {
  if (answered) {
    return `<div class="options">${resp.map((x, k) => `<div class="sort-item ${x === q.order[k] ? 'right' : 'wrong'}"><span class="n">${k + 1}</span>${esc(x)}</div>`).join('')}</div>`;
  }
  if (!sortDraft || sortDraft.i !== index) sortDraft = { i: index, order: live && Array.isArray(resp) ? [...resp] : [] };
  const left = pres.filter((x) => !sortDraft.order.includes(x));
  return `
    <p class="sort-help">Tap the items in order, first to last. Tap a placed item to take it back.</p>
    <div class="sort-cols">
      <div><h3>Your order</h3><div class="sort-list">${sortDraft.order.map((x, k) => `<button class="sort-item" data-act="unplace" data-k="${k}"><span class="n">${k + 1}</span>${esc(x)}</button>`).join('') || '<div class="sort-empty">Nothing placed yet</div>'}</div></div>
      <div><h3>Items</h3><div class="sort-list">${left.map((x) => `<button class="sort-item" data-act="place" data-v="${esc(x)}"><span class="n" style="background:var(--purple-border);color:var(--purple)">+</span>${esc(x)}</button>`).join('') || '<div class="sort-empty">All placed</div>'}</div></div>
    </div>`;
}

function answerPractice(resp) {
  const s = store.session;
  if (s.responses[s.i] != null) return;
  const q = byId.get(s.ids[s.i]);
  s.responses[s.i] = resp;
  store.stats[q.id] = C.updateStat(store.stats[q.id], C.isCorrect(q, resp));
  sortDraft = null;
  save();
  render();
}

function nextPractice() {
  const s = store.session;
  if (s.responses[s.i] == null) return;
  if (s.i < s.ids.length - 1) { s.i++; sortDraft = null; save(); render(); window.scrollTo({ top: 0 }); return; }
  finishSession();
}

function finishSession() {
  const s = store.session;
  const answeredIdx = s.responses.map((r, i) => (r != null ? i : -1)).filter((i) => i >= 0);
  if (answeredIdx.length) {
    const qs = answeredIdx.map((i) => byId.get(s.ids[i]));
    const sc = C.scoreSession(qs, answeredIdx.map((i) => s.responses[i]));
    store.history.unshift({ t: Date.now(), mode: s.mode, ok: sc.ok, total: sc.total });
    store.history = store.history.slice(0, 50);
    store.lastSession = { ...s, ids: answeredIdx.map((i) => s.ids[i]), responses: answeredIdx.map((i) => s.responses[i]) };
  }
  store.session = null;
  save();
  go(answeredIdx.length ? 'results' : 'practice');
}

function resultsBlock(ids, responses, { title, sub, actions }) {
  const qs = ids.map((id) => byId.get(id));
  const sc = C.scoreSession(qs, responses);
  const topics = Object.entries(sc.byTopic).sort((a, b) => b[1].total - a[1].total);
  return `
    <section class="card">
      <div class="score">
        <div class="ring" style="--p:${Math.round(sc.pct * 100)}"><span>${pct(sc.pct)}</span></div>
        <div><h2>${title(sc)}</h2><p class="card-sub" style="margin:4px 0 12px">${sub}</p><div class="row">${actions}</div></div>
      </div>
    </section>
    <div class="cols">
      <section class="card"><h2>Answers</h2><p class="card-sub">Open any question to see the explanation.</p>
        <div class="missed">${qs.map((q, i) => { const c = C.isCorrect(q, responses[i]); return `
          <details><summary><span class="mark ${c ? 'ok-mark' : 'ko-mark'}">${c ? '✓' : '✗'}</span><span>${esc(q.question)}</span></summary>
            <div class="body">${c ? '' : `<p><b>Your answer:</b> ${responseText(q, responses[i])}</p>`}<p><b>Correct:</b> ${esc(answerText(q))}</p><p>${linked(q.explanation)}</p>${debtLink(q)}</div>
          </details>`; }).join('')}</div>
      </section>
      <section class="card"><h2>By topic</h2><p class="card-sub">Share answered correctly.</p>
        <div class="bars">${topics.map(([t, o]) => bar(t, o.total, o.ok, o.total, `${o.ok}/${o.total}`)).join('')}</div>
        <div class="legend"><span><i style="background:var(--purple-hi)"></i>Correct</span><span><i style="background:#D9C4D9"></i>Missed</span></div>
      </section>
    </div>`;
}

function viewResults() {
  const s = store.lastSession;
  if (!s) { go('practice'); return; }
  const missed = s.ids.filter((id, i) => !C.isCorrect(byId.get(id), s.responses[i])).length;
  main.innerHTML = resultsBlock(s.ids, s.responses, {
    title: (sc) => `${sc.ok} of ${sc.total} correct`,
    sub: missed ? `${missed} question${missed > 1 ? 's' : ''} added to Review. They come back until you get them right on the spaced schedule.` : 'Clean sheet. Nothing new to review.',
    actions: `<a class="btn primary" href="#practice">New session</a>${missed ? '<a class="btn" href="#review">Review mistakes</a>' : ''}`,
  });
}

/* ---------- Review ---------- */
function viewReview() {
  const due = C.reviewQueue(bank, store.stats);
  const pending = C.pendingMistakes(bank, store.stats);
  const mastered = Object.values(store.stats).filter((r) => r.box >= C.MASTERED_BOX && r.wrong > 0).length;
  const next = pending.filter((q) => store.stats[q.id].due > Date.now()).sort((a, b) => store.stats[a.id].due - store.stats[b.id].due)[0];
  main.innerHTML = `
    <section class="intro">
      <h1>Review your mistakes</h1>
      <p>Every question you miss lands here. Get it right and it comes back after 3 days, then after 7. Three correct answers in a row and it counts as mastered and leaves the list. Miss it again and it starts over.</p>
    </section>
    <section class="card">
      <div class="kpis">
        <div class="kpi"><small>Due now</small><b>${due.length}</b></div>
        <div class="kpi"><small>Scheduled</small><b>${pending.length - due.length}</b></div>
        <div class="kpi"><small>Fixed for good</small><b>${mastered}</b></div>
      </div>
      ${due.length ? `<div class="start-row"><button class="btn primary big" data-act="start-review">Review ${Math.min(20, due.length)} question${due.length === 1 ? '' : 's'}</button>${due.length > 20 ? `<span class="muted">Most overdue first. ${due.length - 20} more after this round.</span>` : ''}</div>`
        : `<div class="empty"><h2>${pending.length ? 'Nothing due today' : Object.keys(store.stats).length ? 'No open mistakes' : 'Nothing to review yet'}</h2><p>${next ? `Next review: ${fmtDate(store.stats[next.id].due)}.` : 'Questions you get wrong in practice or in an exam will appear here.'}</p><a class="btn primary" href="#practice">Practice</a></div>`}
    </section>
    ${store.history.length ? `<section class="card"><h2>Recent sessions</h2><table class="history"><thead><tr><th>Date</th><th>Mode</th><th>Score</th></tr></thead><tbody>${store.history.slice(0, 10).map((h) => `<tr><td>${fmtDate(h.t)}</td><td>${h.mode === 'exam' ? 'Exam' : h.mode === 'review' ? 'Review' : 'Practice'}</td><td>${h.ok}/${h.total} · ${pct(h.ok / h.total)}</td></tr>`).join('')}</tbody></table></section>` : ''}`;
}

/* ---------- Exam ---------- */
const EXAM_Q = 30;
function examPool(level) { return level === 'all' ? bank : C.filterBank(bank, { levels: [level] }); }

function viewExam() {
  const e = store.exam;
  if (e) return viewExamLive();
  const lvl = store.prefs.examLevel;
  const n = Math.min(EXAM_Q, examPool(lvl).length);
  const exams = store.history.filter((h) => h.mode === 'exam');
  main.innerHTML = `
    <section class="intro">
      <h1>Exam mode</h1>
      <p>A timed paper across all eight topics, weighted by how much of the bank each topic covers. No feedback until you hand it in; then a score by topic and the explanation for every question.</p>
    </section>
    <div class="cols">
      <section class="card">
        <h2>New exam</h2>
        <div class="label">Level</div>
        <div class="seg">${['all', ...C.LEVELS].map((l) => `<button data-act="exam-level" data-v="${l}" aria-pressed="${lvl === l}">${l === 'all' ? 'Mixed' : C.LEVEL_LABEL[l]}</button>`).join('')}</div>
        <div class="label">Format</div>
        <ul class="facts">
          <li>${n} questions, ${Math.round((n * C.SECONDS_PER_EXAM_Q) / 60)} minutes (90 seconds each)</li>
          <li>Move freely between questions and flag the ones to revisit</li>
          <li>Submits itself when time runs out</li>
          <li>Misses go to Review, like in practice</li>
        </ul>
        <div class="start-row"><button class="btn primary big" data-act="start-exam">Start exam</button></div>
      </section>
      <section class="card">
        <h2>Past exams</h2>
        ${exams.length ? `<table class="history"><thead><tr><th>Date</th><th>Level</th><th>Score</th></tr></thead><tbody>${exams.slice(0, 10).map((h) => `<tr><td>${fmtDate(h.t)}</td><td>${h.level === 'all' || !h.level ? 'Mixed' : C.LEVEL_LABEL[h.level]}</td><td>${h.ok}/${h.total} · ${pct(h.ok / h.total)}</td></tr>`).join('')}</tbody></table>${store.lastExam ? '<p style="margin:12px 0 0"><a href="#exam-results">See the last paper in full →</a></p>' : ''}` : '<p class="muted" style="margin:0">Your scores will appear here.</p>'}
      </section>
    </div>`;
}

function startExam() {
  const qs = C.pickExam(examPool(store.prefs.examLevel), EXAM_Q);
  const now = Date.now();
  store.exam = { level: store.prefs.examLevel, ids: qs.map((q) => q.id), pres: qs.map((q) => C.presentation(q)), responses: qs.map(() => null), flags: qs.map(() => false), i: 0, started: now, deadline: now + qs.length * C.SECONDS_PER_EXAM_Q * 1000 };
  sortDraft = null;
  save();
  render();
}

function examAnswered(e, i) {
  const r = e.responses[i];
  const q = byId.get(e.ids[i]);
  return q.type === 'sorting' ? Array.isArray(r) && r.length === q.order.length : r != null;
}

function viewExamLive() {
  const e = store.exam;
  if (Date.now() >= e.deadline) { submitExam(true); return; }
  const q = byId.get(e.ids[e.i]);
  const answered = e.ids.filter((_, i) => examAnswered(e, i)).length;
  main.innerHTML = `
    <div class="exam-grid">
      <article class="card">
        <div class="row mobile-only" style="margin-bottom:10px"><span class="timer" data-timer>${C.formatClock(e.deadline - Date.now())}</span><span class="spacer"></span><span class="count">${answered}/${e.ids.length} answered</span></div>
        ${pills(q, e.flags[e.i] ? '<span class="pill flagged">Flagged</span>' : '')}
        <div class="count" style="margin-bottom:6px">Question ${e.i + 1} of ${e.ids.length}</div>
        <h2 class="qtext">${esc(q.question)}</h2>
        ${questionBody(q, e.pres[e.i], e.responses[e.i], { answered: false, live: true, index: e.i })}
        <div class="actions">
          <button class="btn" data-act="exam-prev" ${e.i ? '' : 'disabled'}>← Previous</button>
          <button class="btn" data-act="exam-flag">${e.flags[e.i] ? 'Unflag' : '⚑ Flag'}</button>
          <span class="spacer"></span>
          ${e.i < e.ids.length - 1 ? '<button class="btn primary" data-act="exam-next">Next →</button>' : '<button class="btn primary" data-act="exam-submit">Hand in</button>'}
        </div>
      </article>
      <aside class="exam-side">
        <section class="card">
          <div class="row desk-only"><span class="timer" data-timer>${C.formatClock(e.deadline - Date.now())}</span><span class="spacer"></span><span class="count">${answered}/${e.ids.length} answered</span></div>
          <div class="label">Questions</div>
          <div class="qnav">${e.ids.map((_, i) => `<button data-act="exam-go" data-k="${i}" class="${examAnswered(e, i) ? 'done' : ''} ${i === e.i ? 'cur' : ''} ${e.flags[i] ? 'flag' : ''}" aria-label="Question ${i + 1}${e.flags[i] ? ', flagged' : ''}">${i + 1}</button>`).join('')}</div>
          <div class="start-row" style="margin-top:14px"><button class="btn primary" style="width:100%" data-act="exam-submit">Hand in</button></div>
          <div class="start-row" style="margin-top:6px"><button class="btn ghost" style="width:100%" data-act="exam-abandon">Abandon exam</button></div>
        </section>
      </aside>
    </div>`;
  timerId = setInterval(() => {
    const left = e.deadline - Date.now();
    if (left <= 0) { clearInterval(timerId); submitExam(true); return; }
    document.querySelectorAll('[data-timer]').forEach((t) => { t.textContent = C.formatClock(left); t.classList.toggle('low', left < 5 * 60000); });
  }, 1000);
}

function submitExam(timeUp = false) {
  const e = store.exam;
  if (!e) return;
  const unanswered = e.ids.filter((_, i) => !examAnswered(e, i)).length;
  if (!timeUp && unanswered && !confirm(`${unanswered} question${unanswered > 1 ? 's are' : ' is'} unanswered. Hand in anyway?`)) return;
  clearInterval(timerId);
  const now = Date.now();
  const qs = e.ids.map((id) => byId.get(id));
  const responses = e.ids.map((_, i) => (examAnswered(e, i) ? e.responses[i] : null));
  qs.forEach((q, i) => { store.stats[q.id] = C.updateStat(store.stats[q.id], C.isCorrect(q, responses[i]), now); });
  const sc = C.scoreSession(qs, responses);
  store.history.unshift({ t: now, mode: 'exam', level: e.level, ok: sc.ok, total: sc.total });
  store.history = store.history.slice(0, 50);
  store.lastExam = { ids: e.ids, responses, level: e.level, used: Math.min(now, e.deadline) - e.started, timeUp };
  store.exam = null;
  sortDraft = null;
  save();
  if (timeUp) toast('Time is up. Your paper was handed in.');
  go('exam-results');
}

function viewExamResults() {
  const x = store.lastExam;
  if (!x) { go('exam'); return; }
  const mins = Math.round(x.used / 60000);
  main.innerHTML = resultsBlock(x.ids, x.responses, {
    title: (sc) => `${sc.ok} of ${sc.total} correct`,
    sub: `${x.level === 'all' ? 'Mixed levels' : C.LEVEL_LABEL[x.level]} · ${x.timeUp ? 'time ran out' : mins < 1 ? 'under a minute' : `${mins} minute${mins === 1 ? '' : 's'}`}. Misses were added to Review.`,
    actions: '<button class="btn primary" data-act="start-exam">New exam</button><a class="btn" href="#review">Review mistakes</a>',
  });
}

/* ---------- Glossary ---------- */
function viewGlossary(arg) {
  const focus = arg ? termById.get(+arg) : null;
  if (focus) glFilter = { q: '', topic: '', starred: false, limit: Infinity };
  main.innerHTML = `
    <section class="intro">
      <h1>Glossary</h1>
      <p>${terms.length} terms, each with a worked example. Star the ones you want to keep and export your list as a text file. Terms are also linked from every explanation.</p>
    </section>
    <section class="card">
      <div class="gl-tools">
        <input class="search" id="gl-q" type="search" placeholder="Search terms and definitions…" value="${esc(glFilter.q)}" aria-label="Search the glossary" />
        <button class="chip" data-act="gl-starred" aria-pressed="${glFilter.starred}">★ My glossary <small id="star-count">${store.starred.length}</small></button>
        <button class="btn" data-act="gl-export">Export</button>
      </div>
      <div class="chips" style="margin-top:12px">${['', ...TOPICS].map((t) => `<button class="chip" data-act="gl-topic" data-v="${esc(t)}" aria-pressed="${glFilter.topic === t}">${t ? esc(t) : 'All topics'}</button>`).join('')}</div>
    </section>
    <p class="muted" id="gl-count" style="margin:0"></p>
    <div class="gl-list" id="gl-list"></div>
    <div class="more" id="gl-more"></div>`;
  $('#gl-q').addEventListener('input', (ev) => { glFilter.q = ev.target.value; glFilter.limit = 60; renderGlossaryList(); });
  renderGlossaryList();
  if (focus) {
    const el = document.getElementById(`t-${focus.id}`);
    if (el) { el.classList.add('hl'); el.scrollIntoView({ block: 'center' }); }
  }
}

function glossaryMatches() {
  const q = C.curly(glFilter.q.trim().toLowerCase());
  return terms.filter((t) => (!glFilter.topic || t.topics.includes(glFilter.topic)) && (!glFilter.starred || store.starred.includes(t.id)) && (!q || t.term.toLowerCase().includes(q) || t.definition.toLowerCase().includes(q)))
    .sort((a, b) => (q ? (b.term.toLowerCase().includes(q) - a.term.toLowerCase().includes(q)) : 0) || a.term.localeCompare(b.term));
}

function termCard(t) {
  const on = store.starred.includes(t.id);
  return `<article class="gl-item" id="t-${t.id}">
    <div class="gl-head"><h3>${esc(t.term)}</h3><button class="star" data-act="star" data-id="${t.id}" aria-pressed="${on}" aria-label="${on ? 'Remove from' : 'Add to'} my glossary">${on ? '★' : '☆'}</button></div>
    <p>${linked(t.definition, [t.id])}</p>
    <p class="gl-ex"><b>Example.</b> ${esc(t.application)}</p>
    <div class="gl-topics">${t.topics.map((x) => `<span>${esc(x)}</span>`).join('')}</div>
  </article>`;
}

function renderGlossaryList() {
  const list = glossaryMatches();
  $('#gl-count').textContent = `${list.length} term${list.length === 1 ? '' : 's'}${glFilter.starred ? ' in your glossary' : ''}`;
  $('#gl-list').innerHTML = list.slice(0, glFilter.limit).map(termCard).join('') || `<div class="card empty" style="grid-column:1/-1"><h2>${glFilter.starred ? 'Your glossary is empty' : 'No matches'}</h2><p>${glFilter.starred ? 'Star terms with ☆ to collect them here.' : 'Try a shorter search or another topic.'}</p></div>`;
  $('#gl-more').innerHTML = list.length > glFilter.limit ? `<button class="btn" data-act="gl-more">Show all ${list.length}</button>` : '';
}

function exportGlossary() {
  const list = glFilter.starred || store.starred.length === 0 ? glossaryMatches() : terms.filter((t) => store.starred.includes(t.id));
  const blob = new Blob([C.glossaryMarkdown(list)], { type: 'text/markdown' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = store.starred.length ? 'my-glossary.md' : 'purple-institute-glossary.md';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Exported ${list.length} terms`);
}

function toggleStar(id) {
  const i = store.starred.indexOf(id);
  if (i >= 0) store.starred.splice(i, 1); else store.starred.push(id);
  save();
  document.querySelectorAll(`[data-act="star"][data-id="${id}"]`).forEach((b) => { const on = store.starred.includes(id); b.setAttribute('aria-pressed', on); b.textContent = on ? '★' : '☆'; });
  const c = $('#star-count');
  if (c) c.textContent = store.starred.length;
  if (glFilter.starred && $('#gl-list')) renderGlossaryList();
}

/* ---------- Drawer ---------- */
function openTerm(id) {
  const t = termById.get(id);
  if (!t) return;
  const on = store.starred.includes(id);
  $('#drawer-title').textContent = t.term;
  $('#drawer-body').innerHTML = `
    <p>${linked(t.definition, [t.id])}</p>
    <p class="gl-ex"><b>Example.</b> ${esc(t.application)}</p>
    <div class="gl-topics">${t.topics.map((x) => `<span>${esc(x)}</span>`).join('')}</div>
    <div class="row" style="margin-top:6px"><button class="btn" data-act="star" data-id="${t.id}" aria-pressed="${on}">${on ? '★' : '☆'}</button><a class="btn" href="#glossary/${t.id}" data-act="close-drawer">Open in glossary</a></div>`;
  $('#drawer').classList.add('on');
  $('#drawer').setAttribute('aria-hidden', 'false');
  $('#scrim').classList.add('on');
  $('#close-drawer').focus();
}
function closeDrawer() {
  $('#drawer').classList.remove('on');
  $('#drawer').setAttribute('aria-hidden', 'true');
  $('#scrim').classList.remove('on');
}

/* ---------- Events ---------- */
function toggleIn(arr, v) { return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]; }

function onPick(k) {
  const { name } = route();
  if (name === 'quiz' && store.session) {
    const s = store.session;
    const q = byId.get(s.ids[s.i]);
    if (q.type === 'sorting' || s.responses[s.i] != null) return;
    answerPractice(s.pres[s.i][k]);
  } else if (name === 'exam' && store.exam) {
    const e = store.exam;
    if (byId.get(e.ids[e.i]).type === 'sorting') return;
    e.responses[e.i] = e.pres[e.i][k];
    save();
    render();
  }
}

function onSort(act, el) {
  const { name } = route();
  const ctx = name === 'exam' ? store.exam : store.session;
  if (!ctx || !sortDraft) return;
  if (act === 'place') sortDraft.order.push(el.dataset.v);
  if (act === 'unplace') sortDraft.order.splice(+el.dataset.k, 1);
  if (act === 'sort-reset') sortDraft.order = [];
  if (name === 'exam') { ctx.responses[ctx.i] = [...sortDraft.order]; save(); }
  render();
}

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const p = store.prefs;
  switch (act) {
    case 'topic': p.topics = toggleIn(p.topics ?? TOPICS, el.dataset.v); save(); render(); break;
    case 'topics-all': p.topics = [...TOPICS]; save(); render(); break;
    case 'topics-none': p.topics = []; save(); render(); break;
    case 'level': p.levels = toggleIn(p.levels ?? C.LEVELS, el.dataset.v); save(); render(); break;
    case 'count': p.count = +el.dataset.v; save(); render(); break;
    case 'start': {
      const pool = C.filterBank(bank, { topics: p.topics ?? TOPICS, levels: p.levels ?? C.LEVELS });
      startSession(C.pickPractice(pool, p.count || pool.length, store.stats, { unseenFirst: p.unseenFirst }), 'practice');
      break;
    }
    case 'discard': store.session = null; sortDraft = null; save(); render(); break;
    case 'reset-progress':
      if (confirm('Reset all progress, review schedule and history? Starred glossary terms are kept.')) {
        Object.assign(store, { stats: {}, history: [], session: null, lastSession: null, lastExam: null });
        save(); render(); toast('Progress reset');
      }
      break;
    case 'pick': onPick(+el.dataset.k); break;
    case 'place': case 'unplace': case 'sort-reset': onSort(act, el); break;
    case 'check': if (sortDraft) answerPractice([...sortDraft.order]); break;
    case 'next': nextPractice(); break;
    case 'end': finishSession(); break;
    case 'start-review': startSession(C.reviewQueue(bank, store.stats).slice(0, 20), 'review'); break;
    case 'exam-level': p.examLevel = el.dataset.v; save(); render(); break;
    case 'start-exam': if (location.hash !== '#exam') history.replaceState(null, '', '#exam'); startExam(); break;
    case 'exam-prev': store.exam.i--; sortDraft = null; save(); render(); break;
    case 'exam-next': store.exam.i++; sortDraft = null; save(); render(); window.scrollTo({ top: 0 }); break;
    case 'exam-go': store.exam.i = +el.dataset.k; sortDraft = null; save(); render(); break;
    case 'exam-flag': store.exam.flags[store.exam.i] = !store.exam.flags[store.exam.i]; save(); render(); break;
    case 'exam-submit': submitExam(false); break;
    case 'exam-abandon': if (confirm('Abandon this exam? Nothing will be scored.')) { store.exam = null; save(); render(); } break;
    case 'term': openTerm(+el.dataset.id); break;
    case 'close-drawer': closeDrawer(); break;
    case 'star': toggleStar(+el.dataset.id); break;
    case 'gl-starred': glFilter.starred = !glFilter.starred; glFilter.limit = 60; el.setAttribute('aria-pressed', glFilter.starred); renderGlossaryList(); break;
    case 'gl-topic': glFilter.topic = el.dataset.v; glFilter.limit = 60; document.querySelectorAll('[data-act="gl-topic"]').forEach((b) => b.setAttribute('aria-pressed', b === el)); renderGlossaryList(); break;
    case 'gl-more': glFilter.limit = Infinity; renderGlossaryList(); break;
    case 'gl-export': exportGlossary(); break;
    default: break;
  }
});
document.addEventListener('change', (ev) => {
  if (ev.target.dataset.act === 'unseen') { store.prefs.unseenFirst = ev.target.checked; save(); }
});
$('#close-drawer').addEventListener('click', closeDrawer);
$('#scrim').addEventListener('click', closeDrawer);

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && $('#drawer').classList.contains('on')) { closeDrawer(); return; }
  if (ev.metaKey || ev.ctrlKey || ev.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName) || $('#drawer').classList.contains('on')) return;
  const { name } = route();
  const ctx = name === 'quiz' ? store.session : name === 'exam' ? store.exam : null;
  if (!ctx) return;
  const q = byId.get(ctx.ids[ctx.i]);
  const k = ev.key.toLowerCase();
  if (q.type === 'multiple_choice') {
    const idx = '1234'.indexOf(k) >= 0 ? '1234'.indexOf(k) : 'abcd'.indexOf(k);
    if (idx >= 0) { onPick(idx); ev.preventDefault(); return; }
  }
  if (q.type === 'true_false' && /^[tf12]$/.test(k)) { onPick(ctx.pres[ctx.i].indexOf(k === 't' || k === '1')); ev.preventDefault(); return; }
  if (name === 'quiz' && (ev.key === 'Enter' || ev.key === 'ArrowRight') && ctx.responses[ctx.i] != null && ev.target.tagName !== 'BUTTON') { nextPractice(); ev.preventDefault(); }
  if (name === 'exam' && ev.key === 'ArrowRight' && ctx.i < ctx.ids.length - 1) { ctx.i++; sortDraft = null; save(); render(); }
  if (name === 'exam' && ev.key === 'ArrowLeft' && ctx.i > 0) { ctx.i--; sortDraft = null; save(); render(); }
});

window.addEventListener('hashchange', () => { closeDrawer(); render(); main.focus({ preventScroll: true }); if (!/^#glossary\/\d/.test(location.hash)) window.scrollTo({ top: 0 }); });

/* ---------- Boot ---------- */
async function boot() {
  main.innerHTML = '<p class="muted">Loading questions…</p>';
  try {
    const [qd, gd] = await Promise.all([fetch('data/questions.json?v=3').then((r) => r.json()), fetch('data/glossary.json?v=2').then((r) => r.json())]);
    const typeset = (x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, C.curly(v)]));
    bank = qd.questions.map(typeset);
    byId = new Map(bank.map((q) => [q.id, q]));
    TOPICS = qd.metadata.topics;
    terms = gd.terms.map(typeset);
    termById = new Map(terms.map((t) => [t.id, t]));
    matcher = C.buildMatcher(terms);
  } catch {
    main.innerHTML = '<div class="card empty"><h2>Could not load the questions</h2><p>Check your connection and reload the page.</p></div>';
    return;
  }
  // Drop saved state that points at questions no longer in the bank.
  for (const k of ['session', 'exam']) if (store[k] && !store[k].ids.every((id) => byId.has(id))) store[k] = null;
  for (const k of ['lastSession', 'lastExam']) if (store[k] && !store[k].ids.every((id) => byId.has(id))) store[k] = null;
  // Games saved before the texts were typeset or corrected.
  for (const k of ['session', 'exam', 'lastSession', 'lastExam']) for (const f of ['pres', 'responses']) if (store[k]?.[f]) store[k][f] = C.curly(store[k][f]);
  for (const k of ['session', 'exam']) if (store[k]) C.refreshSaved(store[k], byId);
  // One-time import of the old app's "My Glossary" (stored by term name).
  if (!store.migrated) {
    try {
      const old = JSON.parse(localStorage.getItem('my_glossary') || '[]');
      const ids = terms.filter((t) => old.includes(t.term)).map((t) => t.id);
      store.starred = [...new Set([...store.starred, ...ids])];
    } catch { /* nothing to import */ }
    store.migrated = true;
    save();
  }
  render();
}
boot();
