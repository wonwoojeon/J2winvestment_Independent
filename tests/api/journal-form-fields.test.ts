import test from 'node:test';
import assert from 'node:assert/strict';

import {
  formatZeroableNumberInput,
  journalFormTone,
  parseNumberInputValue,
} from '../../src/lib/journalFormFields.ts';

test('formatZeroableNumberInput renders zero as an empty field', () => {
  assert.equal(formatZeroableNumberInput(0), '');
  assert.equal(formatZeroableNumberInput(undefined), '');
  assert.equal(formatZeroableNumberInput(12), '12');
  assert.equal(formatZeroableNumberInput(12.5), '12.5');
});

test('parseNumberInputValue converts empty and invalid values to zero', () => {
  assert.equal(parseNumberInputValue(''), 0);
  assert.equal(parseNumberInputValue('  '), 0);
  assert.equal(parseNumberInputValue('10'), 10);
  assert.equal(parseNumberInputValue('10.5'), 10.5);
  assert.equal(parseNumberInputValue('abc'), 0);
});

test('journal form tone uses the accessible dark terminal theme consistently', () => {
  assert.match(journalFormTone.pageShell, /\bbg-transparent\b/);
  assert.match(journalFormTone.pageShell, /\btext-stone-200\b/);
  assert.ok(journalFormTone.input.includes('bg-[#10110f]'));
  assert.ok(journalFormTone.input.includes('text-stone-100'));
  assert.ok(journalFormTone.input.includes('min-h-11'));
  assert.ok(journalFormTone.panel.includes('bg-[#171815]'));
  assert.match(journalFormTone.panel, /\bborder-stone-800\b/);
});
