// H1-04 (QA11): prompt, ngân sách độ dài và timeline dùng CÙNG một tốc độ đọc.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {SYLLABLES_PER_SEC, SEC_PER_BEAT, readingBudget, speechSec} from '../core/script.mjs';
import {chapterPrompt, revisePrompt} from '../core/prompts.mjs';
import {durationBudget} from '../core/budget.mjs';

const nums = (txt) => [...txt.matchAll(/khoảng (\d+(?:[.,]\d+)?) chữ mỗi giây/g)].map((m) => Number(m[1].replace(',', '.')));

test('H1-04-a: mọi câu "chữ mỗi giây" trong prompt = SYLLABLES_PER_SEC', () => {
  const ch = chapterPrompt({brief: 'b', option: {title: 't'}, length: {min: 1, max: 2}, chapter: {sec: 120, i: 0, n: 1, first: true, last: true}, segments: ''});
  const rv = revisePrompt({brief: 'b', script: {}, request: 'r', segments: ''});
  for (const t of [ch, rv]) {
    const xs = nums(t);
    assert.ok(xs.length > 0, 'prompt phải nêu tốc độ đọc');
    for (const x of xs) assert.equal(x, SYLLABLES_PER_SEC);
  }
  const src = fs.readFileSync(new URL('../core/prompts.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /khoảng \d+ chữ mỗi giây/, 'không được viết cứng con số tốc độ đọc trong prompts.mjs');
});

test('H1-04-b: số chữ/câu trong prompt chương = ngân sách độ dài = timeline', () => {
  const sec = 150;
  const rb = readingBudget(sec, {minBeats: 2});
  const ch = chapterPrompt({brief: 'b', option: {title: 't'}, length: {min: 2, max: 3}, chapter: {sec, i: 0, n: 1, first: true, last: true}, segments: ''});
  assert.match(ch, new RegExp(`khoảng ${rb.words} chữ, khoảng ${rb.beats} câu`));
  assert.equal(rb.beats, Math.round(sec / SEC_PER_BEAT));
  const b = durationBudget({settings: {length: {min: 2.5, max: 2.5}}}, [{dur: 600, q: 'A'}]);
  assert.equal(b.words, Math.round(b.length.targetSec * SYLLABLES_PER_SEC));
  // timeline: một câu đúng số chữ ngân sách thì đọc đúng số giây đó
  assert.equal(speechSec(Array(rb.words).fill('a').join(' ')), sec);
});
