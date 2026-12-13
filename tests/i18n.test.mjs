// Unit tests for money formatting, language fallback and dates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGS, money, t } from '../app/js/i18n.js';

test('three languages are offered: Hindi, Marathi, English', () => {
  assert.deepEqual(Object.keys(LANGS).sort(), ['en', 'hi', 'mr']);
});

test('money uses the rupee sign and Indian digit grouping', () => {
  assert.equal(money(125000), '₹1,25,000');
  assert.equal(money(50), '₹50');
});

test('money shows a negative amount without a minus sign', () => {
  assert.equal(money(-300), '₹300');
});

test('an unknown language falls back to Hindi strings', () => {
  assert.equal(t('xx'), t('hi'));
});

test('every language has every string (none falls back to undefined)', () => {
  const keys = l => Object.keys(t(l)).sort();
  assert.deepEqual(keys('mr'), keys('hi'));
  assert.deepEqual(keys('en'), keys('hi'));
  for (const l of Object.keys(LANGS)) assert.equal(typeof t(l).lastBackup('x'), 'string');
});

test('each language has different strings', () => {
  assert.notEqual(t('hi').tagline ?? t('hi').tagline, t('en').tagline ?? t('en').tagline);
});
