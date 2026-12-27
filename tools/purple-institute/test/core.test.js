import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  shuffle, presentation, isCorrect, filterBank, pickPractice, pickExam, updateStat, reviewQueue,
  progressBy, scoreSession, aliases, buildMatcher, linkTerms, isDebtQuestion, formatClock, LEVELS, MASTERED_BOX, refreshSaved, curly,
} from '../js/core.js';

const bank = JSON.parse(readFileSync(new URL('../data/questions.json', import.meta.url))).questions;
const terms = JSON.parse(readFileSync(new URL('../data/glossary.json', import.meta.url))).terms;

function seeded(seed = 1) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

test('question bank is well formed', () => {
  const ids = new Set();
  for (const q of bank) {
    assert.ok(!ids.has(q.id), `duplicate id ${q.id}`); ids.add(q.id);
    assert.ok(LEVELS.includes(q.difficulty), `level ${q.id}`);
    assert.ok(q.question && q.explanation, `text ${q.id}`);
    if (q.type === 'multiple_choice') {
      assert.equal(q.options.length, 4, `options ${q.id}`);
      assert.equal(new Set(q.options).size, 4, `unique options ${q.id}`);
      assert.ok(q.options.includes(q.answer), `answer in options ${q.id}`);
    } else if (q.type === 'true_false') {
      assert.equal(typeof q.answer, 'boolean');
    } else {
      assert.equal(q.type, 'sorting');
      assert.ok(q.order.length >= 3 && new Set(q.order).size === q.order.length, `order ${q.id}`);
    }
  }
});

test('true/false answers are balanced and the correct option is not a giveaway', () => {
  const tf = bank.filter((q) => q.type === 'true_false');
  const t = tf.filter((q) => q.answer).length;
  assert.ok(Math.abs(t / tf.length - 0.5) < 0.05, `true share ${t}/${tf.length}`);
  const mc = bank.filter((q) => q.type === 'multiple_choice');
  const blatant = mc.filter((q) => q.answer.length > 1.1 * Math.max(...q.options.filter((o) => o !== q.answer).map((o) => o.length)));
  assert.equal(blatant.length, 0, `correct option >10% longer than every distractor: ${blatant.map((q) => q.id)}`);
});

test('Fisher–Yates keeps elements and is roughly uniform', () => {
  const r = seeded(7);
  const counts = [0, 0, 0, 0];
  for (let i = 0; i < 40000; i++) counts[shuffle([0, 1, 2, 3], r).indexOf(0)]++;
  for (const c of counts) assert.ok(Math.abs(c / 40000 - 0.25) < 0.01, counts.join());
  assert.deepEqual(shuffle([3, 1, 2], r).sort(), [1, 2, 3]);
});

test('correct option lands in every position', () => {
  const q = bank.find((x) => x.type === 'multiple_choice');
  const r = seeded(3);
  const pos = new Set();
  for (let i = 0; i < 200; i++) pos.add(presentation(q, r).indexOf(q.answer));
  assert.deepEqual([...pos].sort(), [0, 1, 2, 3]);
});

test('sorting items are never presented already solved', () => {
  const q = bank.find((x) => x.type === 'sorting');
  const r = seeded(11);
  for (let i = 0; i < 300; i++) assert.notDeepEqual(presentation(q, r), q.order);
});

test('grading', () => {
  const mc = bank.find((x) => x.type === 'multiple_choice');
  const tf = bank.find((x) => x.type === 'true_false');
  const so = bank.find((x) => x.type === 'sorting');
  assert.ok(isCorrect(mc, mc.answer));
  assert.ok(!isCorrect(mc, mc.options.find((o) => o !== mc.answer)));
  assert.ok(isCorrect(tf, tf.answer) && !isCorrect(tf, !tf.answer) && !isCorrect(tf, null));
  assert.ok(isCorrect(so, [...so.order]) && !isCorrect(so, [...so.order].reverse()) && !isCorrect(so, so.order.slice(1)));
});

test('filtering, practice and exam picks', () => {
  const pe = filterBank(bank, { topics: ['Private Equity'], levels: ['pro'] });
  assert.ok(pe.length > 0 && pe.every((q) => q.topic === 'Private Equity' && q.difficulty === 'pro'));
  const stats = Object.fromEntries(bank.slice(0, 400).map((q) => [q.id, { n: 1 }]));
  const pick = pickPractice(bank, 20, stats, { rand: seeded(2) });
  assert.equal(pick.length, 20);
  assert.ok(pick.every((q) => !stats[q.id]), 'unseen first');
  const exam = pickExam(bank, 30, seeded(5));
  assert.equal(exam.length, 30);
  assert.equal(new Set(exam.map((q) => q.id)).size, 30);
  const topics = new Set(bank.map((q) => q.topic));
  assert.equal(new Set(exam.map((q) => q.topic)).size, topics.size, 'every topic represented');
  assert.equal(pickExam(pe, 30).length, pe.length, 'small pools are not padded');
});

test('Leitner boxes and review queue', () => {
  const now = Date.UTC(2026, 11, 2);
  let r = updateStat(undefined, false, now);
  assert.deepEqual([r.n, r.ok, r.box, r.wrong, r.due], [1, 0, 1, 1, now]);
  const q = bank[0];
  assert.deepEqual(reviewQueue(bank, { [q.id]: r }, now).map((x) => x.id), [q.id]);
  r = updateStat(r, true, now);
  assert.equal(r.box, 2);
  assert.equal(reviewQueue(bank, { [q.id]: r }, now).length, 0, 'not due yet');
  assert.equal(reviewQueue(bank, { [q.id]: r }, now + 3 * 86400000).length, 1, 'due after 3 days');
  for (let i = 0; i < 3; i++) r = updateStat(r, true, now);
  assert.ok(r.box >= MASTERED_BOX);
  assert.equal(reviewQueue(bank, { [q.id]: r }, now + 1e12).length, 0, 'mastered leaves the queue');
  assert.equal(updateStat(r, false, now).box, 1, 'a miss sends it back to box 1');
});

test('progress and session scores', () => {
  const qs = bank.slice(0, 4);
  const s = scoreSession(qs, [qs[0].type === 'sorting' ? qs[0].order : qs[0].answer, null, null, null]);
  assert.equal(s.ok, 1); assert.equal(s.total, 4);
  const p = progressBy(bank, { [bank[0].id]: { n: 2, ok: 1, box: 4 } }, 'topic');
  assert.equal(p[bank[0].topic].seen, 1);
  assert.equal(p[bank[0].topic].mastered, 1);
});

test('glossary linking', () => {
  assert.deepEqual(aliases('Value at Risk (VaR)'), ['Value at Risk (VaR)', 'Value at Risk', 'VaR']);
  const m = buildMatcher(terms);
  const segs = linkTerms('Conditional Value at Risk goes beyond VaR, and the var keyword is not it. VaR again.', m);
  const linked = segs.filter((s) => s.id != null).map((s) => s.text);
  assert.ok(linked.includes('Conditional Value at Risk'), linked.join('|'));
  assert.ok(linked.includes('VaR'));
  assert.ok(!linked.includes('var'));
  assert.equal(linked.filter((t) => t === 'VaR').length, 1, 'first occurrence only');
  assert.equal(segs.map((s) => s.text).join(''), 'Conditional Value at Risk goes beyond VaR, and the var keyword is not it. VaR again.');
  const withLinks = bank.filter((q) => linkTerms(q.explanation, m).some((s) => s.id != null)).length;
  assert.ok(withLinks / bank.length > 0.6, `explanations with glossary links: ${withLinks}/${bank.length}`);
});

test('debt questions and clock', () => {
  assert.ok(bank.some(isDebtQuestion));
  assert.ok(!isDebtQuestion({ topic: 'Venture Capital', question: 'debt', explanation: '' }));
  assert.equal(formatClock(61000), '1:01');
  assert.equal(formatClock(-5), '0:00');
});

test('a half-finished game with a corrected question is dealt again', () => {
  const byId = new Map(bank.map((q) => [q.id, q]));
  const mc = bank.find((q) => q.type === 'multiple_choice'), tf = bank.find((q) => q.type === 'true_false'), so = bank.find((q) => q.type === 'sorting');
  const kept = [...mc.options].reverse();
  const game = {
    ids: [mc.id, mc.id, tf.id, so.id],
    pres: [['an option that no longer exists', ...mc.options.slice(1)], kept, [true, false], [...so.order].reverse()],
    responses: ['an option that no longer exists', kept[2], true, null],
  };
  refreshSaved(game, byId, seeded(3));
  assert.deepEqual([...game.pres[0]].sort(), [...mc.options].sort(), 'corrected question gets its new options');
  assert.equal(game.responses[0], null, 'and has to be answered again');
  assert.deepEqual([game.pres[1], game.responses[1], game.responses[2]], [kept, kept[2], true], 'the others are untouched');
});

test('worked numbers are right', () => {
  const q = (id) => bank.find((x) => x.id === id), t = (id) => terms.find((x) => x.id === id).application;
  const near = (a, b, d = 0.06) => assert.ok(Math.abs(a - b) <= d, `${a} vs ${b}`);
  near(parseFloat(q(91).answer), (80 * 7 - 80) / 150);
  near(parseFloat(q(1025).answer), (80 * 8 - 180) / 120);
  near(parseFloat(q(1091).answer), (10 * 2 + 2 * 10 + 80) / 50);
  near(parseFloat(q(1031).answer) / 100, 0.2 * 0.85, 0.001);
  near(1.15 ** 5, 2.0); near(1.15 ** 2, 1.3);
  assert.match(t(27), /approximately 20%/); near(2.5 ** (1 / 5) - 1, 0.2, 0.005);
  assert.match(t(187), /44% IRR/); near(3 ** (1 / 3) - 1, 0.44, 0.005); near(3 ** (1 / 6) - 1, 0.2, 0.005);
  assert.match(t(146), /= 9%/); near(0.6 * 12 + 0.4 * 4.5, 9, 1e-9);
  assert.match(t(129), /about 64%/); near((60 * 1.2) / (60 * 1.2 + 40), 0.64, 0.005);
  assert.match(t(198), /\$7,000/); near((200 * 0.7) / 0.02, 7000, 1e-6);
});

test('house style: no em dashes in questions or glossary', () => {
  assert.ok(!JSON.stringify(bank).includes('\u2014') && !JSON.stringify(terms).includes('\u2014'));
});

test('quotation marks are typeset and typesetting twice changes nothing', () => {
  assert.equal(curly("An LP's view of 'DPI' ('realized') isn't '$1'"), 'An LP’s view of ‘DPI’ (‘realized’) isn’t ‘$1’');
  assert.deepEqual(curly(["'a'", true, null]), ['‘a’', true, null]);
  for (const v of [...bank.map((q) => q.question + q.explanation), ...terms.map((t) => t.definition + t.application)]) {
    const c = curly(v);
    assert.equal(curly(c), c);
    assert.ok(!c.includes("'") && (c.match(/‘/g) ?? []).length <= (c.match(/’/g) ?? []).length, c);
  }
});
