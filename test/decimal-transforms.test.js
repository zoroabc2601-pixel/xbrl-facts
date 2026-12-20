import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { Decimal, applyTransform, hasTransform } from '../src/index.js';

describe('Decimal exactness', () => {
  test('parses and canonicalizes', () => {
    assert.equal(Decimal.parse('1234.5600').toString(), '1234.56');
    assert.equal(Decimal.parse('-0.001').toString(), '-0.001');
    assert.equal(Decimal.parse('1.5e6').toString(), '1500000');
    assert.equal(Decimal.parse('0').toString(), '0');
    assert.equal(Decimal.parse('-0.00').toString(), '0');
    assert.equal(Decimal.parse('.5').toString(), '0.5');
  });

  test('addition has no floating point error', () => {
    assert.equal(Decimal.parse('0.1').add('0.2').toString(), '0.3');
    assert.equal(
      Decimal.parse('12345678901234567890.12').add('0.88').toString(),
      '12345678901234567891',
    );
  });

  test('scaleBy applies Inline XBRL scale exactly', () => {
    assert.equal(Decimal.parse('1,234'.replace(',', '')).scaleBy(6).toString(), '1234000000');
    assert.equal(Decimal.parse('12.34').scaleBy(-2).toString(), '0.1234');
  });

  test('compare and equals', () => {
    assert.equal(Decimal.parse('2.0').compare('2'), 0);
    assert.ok(Decimal.parse('-5').compare('3') < 0);
    assert.ok(Decimal.parse('100').equals('1e2'));
  });

  test('rejects invalid input', () => {
    assert.throws(() => Decimal.parse('abc'), SyntaxError);
    assert.throws(() => Decimal.parse(''), SyntaxError);
    assert.throws(() => Decimal.parse('1.2.3'), SyntaxError);
  });
});

describe('ixt transforms', () => {
  test('num-dot-decimal (SEC style)', () => {
    assert.equal(applyTransform('ixt:num-dot-decimal', '1,234,567.89'), '1234567.89');
    assert.equal(applyTransform('ixt:num-dot-decimal', '(1,234)'), '-1234');
    assert.equal(applyTransform('ixt2:num-dot-decimal', '42'), '42');
  });

  test('num-comma-decimal (ESEF style)', () => {
    assert.equal(applyTransform('ixt4:num-comma-decimal', '1.234.567,89'), '1234567.89');
    assert.equal(applyTransform('ixt4:num-comma-decimal', '1 234,5'), '1234.5');
  });

  test('num-space-decimal and num-unit-decimal', () => {
    assert.equal(applyTransform('ixt:num-space-decimal', '1 234,56'), '1234.56');
    assert.equal(applyTransform('ixt:num-space-decimal', '1 234.56'), '1234.56');
    assert.equal(applyTransform('ixt:num-unit-decimal', '$12.34'), '12.34');
    assert.equal(applyTransform('ixt:num-unit-decimal', '12.34 USD'), '12.34');
  });

  test('zero dash and fixed values', () => {
    assert.equal(applyTransform('ixt:zerodash', '—'), '0');
    assert.equal(applyTransform('ixt4:zero-dash', '-'), '0');
    assert.equal(applyTransform('ixt:fixed-zero', ''), '0');
    assert.equal(applyTransform('ixt:fixed-true', 'Yes'), 'true');
    assert.equal(applyTransform('ixt:boolean-false', 'No'), 'false');
  });

  test('date transforms', () => {
    assert.equal(applyTransform('ixt:date-day-month-year', '31 December 2026'), '2026-12-31');
    assert.equal(applyTransform('ixt:date-month-day-year', 'December 31, 2026'), '2026-12-31');
    assert.equal(applyTransform('ixt:date-year-month-day', '2026-12-31'), '2026-12-31');
    assert.equal(applyTransform('ixt:date-day-month', '31 Dec'), '--12-31');
    assert.equal(applyTransform('ixt:date-month-year', 'December 2026'), '2026-12');
  });

  test('unknown transform throws, hasTransform reports support', () => {
    assert.throws(() => applyTransform('ixt:num-words-en', 'five'), SyntaxError);
    assert.equal(hasTransform('ixt:num-dot-decimal'), true);
    assert.equal(hasTransform('ixt:num-words-en'), false);
  });
});
