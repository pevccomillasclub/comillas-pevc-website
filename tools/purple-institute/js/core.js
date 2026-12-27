// Purple Institute — pure logic (no DOM). Tested in test/core.test.js.

export const LEVELS = ['first_steps', 'basic', 'pro', 'expert'];
export const LEVEL_LABEL = { first_steps: 'First steps', basic: 'Basic', pro: 'Pro', expert: 'Expert' };
const DAY = 86400000;
// Leitner boxes 1..5: days until the next review after a correct answer from that box.
export const INTERVAL_DAYS = { 1: 1, 2: 3, 3: 7, 4: 16, 5: 35 };
export const MASTERED_BOX = 4;

/** Fisher–Yates shuffle; returns a new array. `rand` is injectable for tests. */
export function shuffle(arr, rand = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Per-question presentation order (options or sorting items), fixed for the whole session. */
// Straight apostrophes and quotation marks as a printer would set them: don’t, ‘DPI’ (same rule as scripts/content.py).
export const curly = (v) => (Array.isArray(v) ? v.map(curly) : typeof v === 'string' ? v.replace(/(^|[\s([“])'(?=[\w$])/g, '$1‘').replace(/'/g, '’') : v);

export function presentation(q, rand = Math.random) {
  if (q.type === 'multiple_choice') return shuffle(q.options, rand);
  if (q.type === 'true_false') return [true, false];
  let items = shuffle(q.order, rand);
  // Never hand out a sorting question already in the right order.
  for (let k = 0; k < 5 && items.every((x, i) => x === q.order[i]); k++) items = shuffle(q.order, rand);
  return items;
}

// A half-finished game keeps its options as text. If a question has been corrected since then, deal it again.
export function refreshSaved(game, byId, rand = Math.random) {
  game.ids.forEach((id, i) => {
    const q = byId.get(id), was = game.pres[i] ?? [];
    const now = q.type === 'multiple_choice' ? q.options : q.type === 'sorting' ? q.order : [true, false];
    if (was.length === now.length && now.every((x) => was.includes(x))) return;
    game.pres[i] = presentation(q, rand);
    game.responses[i] = null;
  });
  return game;
}

export function isCorrect(q, response) {
  if (response == null) return false;
  if (q.type === 'sorting') return Array.isArray(response) && response.length === q.order.length && response.every((x, i) => x === q.order[i]);
  return response === q.answer;
}

/** Filter the bank by topics/levels (empty list = all). */
export function filterBank(bank, { topics = [], levels = [] } = {}) {
  return bank.filter((q) => (!topics.length || topics.includes(q.topic)) && (!levels.length || levels.includes(q.difficulty)));
}

/** Practice pick: unseen questions first (if asked), each group shuffled. */
export function pickPractice(pool, count, stats = {}, { unseenFirst = true, rand = Math.random } = {}) {
  const s = shuffle(pool, rand);
  const ordered = unseenFirst ? [...s.filter((q) => !stats[q.id]), ...s.filter((q) => stats[q.id])] : s;
  return ordered.slice(0, Math.min(count, ordered.length));
}

/** Exam pick: `count` questions spread across topics in proportion to the pool (largest remainder). */
export function pickExam(pool, count, rand = Math.random) {
  const byTopic = new Map();
  for (const q of shuffle(pool, rand)) {
    if (!byTopic.has(q.topic)) byTopic.set(q.topic, []);
    byTopic.get(q.topic).push(q);
  }
  const n = Math.min(count, pool.length);
  const topics = [...byTopic.keys()];
  const exact = topics.map((t) => (byTopic.get(t).length / pool.length) * n);
  const take = exact.map(Math.floor);
  let left = n - take.reduce((a, b) => a + b, 0);
  topics.map((t, i) => [exact[i] - take[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0 && take[i] < byTopic.get(topics[i]).length) { take[i]++; left--; } });
  return shuffle(topics.flatMap((t, i) => byTopic.get(t).slice(0, take[i])), rand);
}

/** Leitner update for one answer. Returns the new record. */
export function updateStat(rec, correct, now = Date.now()) {
  const r = { n: 0, ok: 0, box: 0, due: 0, wrong: 0, ...(rec || {}) };
  r.n += 1;
  r.last = now;
  if (correct) {
    r.ok += 1;
    r.box = Math.min((r.box || 0) + 1, 5);
    r.due = now + INTERVAL_DAYS[r.box] * DAY;
  } else {
    r.wrong += 1;
    r.box = 1;
    r.due = now; // due for review straight away
  }
  return r;
}

/** Questions to review: answered wrong at some point, not yet mastered, and due. Most overdue first. */
export function reviewQueue(bank, stats, now = Date.now()) {
  return bank
    .filter((q) => { const r = stats[q.id]; return r && r.wrong > 0 && r.box < MASTERED_BOX && r.due <= now; })
    .sort((a, b) => stats[a.id].due - stats[b.id].due);
}

/** Mistakes not yet mastered, due or not (for the counter shown on the Review tab). */
export function pendingMistakes(bank, stats) {
  return bank.filter((q) => { const r = stats[q.id]; return r && r.wrong > 0 && r.box < MASTERED_BOX; });
}

/** Aggregate progress by a key ('topic' or 'difficulty'). */
export function progressBy(bank, stats, key) {
  const out = {};
  for (const q of bank) {
    const k = q[key];
    const o = (out[k] ||= { total: 0, seen: 0, ok: 0, n: 0, mastered: 0 });
    o.total++;
    const r = stats[q.id];
    if (r) { o.seen++; o.ok += r.ok; o.n += r.n; if (r.box >= MASTERED_BOX) o.mastered++; }
  }
  return out;
}

/** Score a finished session: overall and by topic. */
export function scoreSession(questions, responses) {
  const byTopic = {};
  let ok = 0;
  questions.forEach((q, i) => {
    const c = isCorrect(q, responses[i]);
    if (c) ok++;
    const t = (byTopic[q.topic] ||= { ok: 0, total: 0 });
    t.total++;
    if (c) t.ok++;
  });
  return { ok, total: questions.length, pct: questions.length ? ok / questions.length : 0, byTopic };
}

/* ---------- Glossary linking ---------- */

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Aliases for a term: "Value at Risk (VaR)" → ["Value at Risk (VaR)", "Value at Risk", "VaR"]. */
export function aliases(term) {
  const out = new Set([term]);
  const m = term.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (m) { out.add(m[1].trim()); out.add(m[2].trim()); }
  return [...out].filter((a) => a.length >= 3);
}

/** Build one matcher over all glossary terms (longest alias first so "Conditional VaR" beats "VaR"). */
export function buildMatcher(terms) {
  const map = new Map();
  for (const t of terms) for (const a of aliases(t.term)) if (!map.has(a.toLowerCase())) map.set(a.toLowerCase(), t.id);
  const keys = [...map.keys()].sort((a, b) => b.length - a.length);
  // Acronyms (all caps) must match case-sensitively; words match case-insensitively.
  const parts = keys.map((k) => escRe(k));
  const re = new RegExp(`(?<![\\w-])(${parts.join('|')})(?![\\w-])`, 'gi');
  const acronym = new Set(terms.flatMap((t) => aliases(t.term)).filter((a) => /^[A-Z0-9&/]{2,6}s?$/.test(a)));
  return { re, map, acronym };
}

/**
 * Split text into segments, linking the first occurrence of each glossary term.
 * Returns [{ text }, { text, id }].
 */
export function linkTerms(text, matcher, { max = 6, skip = [] } = {}) {
  const segs = [];
  const used = new Set(skip);
  let last = 0;
  let links = 0;
  matcher.re.lastIndex = 0;
  for (const m of text.matchAll(matcher.re)) {
    const word = m[0];
    const id = matcher.map.get(word.toLowerCase());
    if (id == null || used.has(id) || links >= max) continue;
    const canonical = [...matcher.acronym].find((a) => a.toLowerCase() === word.toLowerCase());
    if (canonical && canonical !== word) continue; // "var" in prose is not VaR
    if (m.index > last) segs.push({ text: text.slice(last, m.index) });
    segs.push({ text: word, id });
    used.add(id);
    links++;
    last = m.index + word.length;
  }
  if (last < text.length) segs.push({ text: text.slice(last) });
  return segs;
}

/** Debt/LBO questions get a link to the Debt Simulator. */
const DEBT_RE = /\b(LBOs?|leveraged buyouts?|leverage|debt|loans?|mezzanine|unitranche|covenants?|amorti[sz]\w*|refinanc\w*|interest coverage|dividend recap\w*|senior secured|second lien|term loan)\b/i;
export function isDebtQuestion(q) {
  return DEBT_RE.test(`${q.question} ${q.explanation}`) && ['Private Equity', 'Portfolio Management', 'Risk Management', 'Real Assets', 'Foundations of Alternative Investments'].includes(q.topic);
}

/** Exam timing: 90 seconds per question. */
export const SECONDS_PER_EXAM_Q = 90;
export function formatClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Glossary export as Markdown. */
export function glossaryMarkdown(terms) {
  return `# Purple Institute glossary\n\nComillas PE&VC Club · comillaspevcclub.es/tools/purple-institute/\n\n` +
    terms.map((t) => `## ${t.term}\n\n${t.definition}\n\n*Example:* ${t.application}\n\n*Topics:* ${t.topics.join(', ')}\n`).join('\n');
}
