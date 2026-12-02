import test from 'node:test';
import assert from 'node:assert/strict';
import { SCRIPTURE_VERSES } from '../../src/lib/scriptureVerses.ts';

test('scripture feed contains 60 unique references with complete text', () => {
  assert.equal(SCRIPTURE_VERSES.length, 60);
  assert.equal(new Set(SCRIPTURE_VERSES.map((verse) => verse.reference)).size, 60);
  for (const verse of SCRIPTURE_VERSES) {
    assert.ok(verse.text.length > 10);
    assert.ok(verse.reference.length > 3);
  }
});

test('scripture feed has no known Korean typo artifacts', () => {
  const serialized = JSON.stringify(SCRIPTURE_VERSES);
  for (const typo of ['\uBCF4\uBB3C\uC640', '\uBCF4\uBB3C\uB97C', '진물을', '포도즙 틀에']) {
    assert.equal(serialized.includes(typo), false, `unexpected typo: ${typo}`);
  }
});
