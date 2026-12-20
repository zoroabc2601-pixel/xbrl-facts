import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { parseDocument, parseInlineXbrl, toXbrlJson } from '../src/index.js';

const INLINE = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"
  xmlns:ix="http://www.xbrl.org/2013/inlineXBRL"
  xmlns:xbrli="http://www.xbrl.org/2003/instance"
  xmlns:link="http://www.xbrl.org/2003/linkbase"
  xmlns:xlink="http://www.w3.org/1999/xlink"
  xmlns:iso4217="http://www.xbrl.org/2003/iso4217"
  xmlns:ixt="http://www.xbrl.org/inlineXBRL/transformation/2015-02-26"
  xmlns:ixt4="http://www.xbrl.org/inlineXBRL/transformation/2022-02-16"
  xmlns:ifrs-full="https://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full"
  xmlns:dei="http://xbrl.sec.gov/dei/2024">
<head><title>Example Annual Report 2026</title></head>
<body>
<div style="display:none">
<ix:header>
  <ix:references>
    <link:schemaRef xlink:type="simple" xlink:href="example-2026.xsd"/>
  </ix:references>
  <ix:resources>
    <xbrli:context id="c1">
      <xbrli:entity>
        <xbrli:identifier scheme="http://standards.iso.org/iso/17442">549300EXAMPLELEI1234</xbrli:identifier>
      </xbrli:entity>
      <xbrli:period><xbrli:instant>2026-12-31</xbrli:instant></xbrli:period>
    </xbrli:context>
    <xbrli:context id="c2">
      <xbrli:entity>
        <xbrli:identifier scheme="http://standards.iso.org/iso/17442">549300EXAMPLELEI1234</xbrli:identifier>
      </xbrli:entity>
      <xbrli:period>
        <xbrli:startDate>2026-01-01</xbrli:startDate>
        <xbrli:endDate>2027-01-01</xbrli:endDate>
      </xbrli:period>
    </xbrli:context>
    <xbrli:unit id="u-eur"><xbrli:measure>iso4217:EUR</xbrli:measure></xbrli:unit>
    <xbrli:unit id="u-pure"><xbrli:measure>xbrli:pure</xbrli:measure></xbrli:unit>
  </ix:resources>
  <ix:hidden>
    <ix:nonNumeric name="dei:EntityRegistrantName" contextRef="c1">Example Group SE</ix:nonNumeric>
  </ix:hidden>
  <ix:relationship fromRefs="f-revenue" toRefs="fn-rev"
    linkRole="http://www.xbrl.org/2003/role/footnote"
    arcrole="http://www.xbrl.org/2003/arcrole/fact-footnote"/>
</ix:header>
</div>

<p>Revenue was EUR
<ix:nonFraction id="f-revenue" name="ifrs-full:Revenue" contextRef="c2" unitRef="u-eur"
  decimals="-6" scale="6" format="ixt4:num-comma-decimal">987,0</ix:nonFraction> million.</p>

<p>Loss of EUR
<ix:nonFraction name="ifrs-full:ProfitLoss" contextRef="c2" unitRef="u-eur"
  decimals="-6" scale="6" sign="-" format="ixt:num-dot-decimal">12.5</ix:nonFraction> million.</p>

<p>Assets: <ix:nonFraction name="ifrs-full:Assets" contextRef="c1" unitRef="u-eur"
  decimals="-3" scale="3" format="ixt:num-dot-decimal">1,234,567</ix:nonFraction> thousand.</p>

<p>Margin: <ix:fraction name="ifrs-full:GrossProfitMargin" contextRef="c2" unitRef="u-pure" decimals="4">
  <ix:numerator format="ixt:num-dot-decimal">25</ix:numerator> /
  <ix:denominator format="ixt:num-dot-decimal">200</ix:denominator>
</ix:fraction></p>

<p>Report date: <ix:nonNumeric name="dei:DocumentPeriodEndDate" contextRef="c1"
  format="ixt:date-day-month-year">31 December 2026</ix:nonNumeric></p>

<p><ix:nonNumeric name="ifrs-full:DescriptionOfNatureOfEntitysOperationsAndPrincipalActivities"
  contextRef="c2" continuedAt="cont-1">The group manufactures<ix:exclude> (see note 4)</ix:exclude> widgets</ix:nonNumeric></p>
<p><ix:continuation id="cont-1"> and gadgets across Europe.</ix:continuation></p>

<p id="fn-rev"><ix:footnote id="fn-rev">Revenue restated for IFRS 18 presentation.</ix:footnote></p>
</body>
</html>`;

describe('parseInlineXbrl', () => {
  const report = parseInlineXbrl(INLINE);

  test('detects inline format via parseDocument', () => {
    assert.equal(parseDocument(INLINE).kind, 'inline');
    assert.deepEqual(report.schemaRefs, ['example-2026.xsd']);
  });

  test('scale, sign and comma-decimal transform produce exact values', () => {
    const revenue = report.factsByConcept('Revenue')[0];
    assert.equal(revenue.numeric.toString(), '987000000');
    assert.equal(revenue.scale, 6);
    const loss = report.factsByConcept('ProfitLoss')[0];
    assert.equal(loss.numeric.toString(), '-12500000');
    assert.equal(loss.sign, -1);
    const assets = report.factsByConcept('Assets')[0];
    assert.equal(assets.numeric.toString(), '1234567000');
  });

  test('hidden facts are flagged, visible facts are not', () => {
    const hidden = report.factsByConcept('EntityRegistrantName')[0];
    assert.equal(hidden.hidden, true);
    assert.equal(hidden.value, 'Example Group SE');
    assert.equal(report.factsByConcept('Revenue')[0].hidden, false);
  });

  test('fraction facts keep exact numerator and denominator', () => {
    const margin = report.factsByConcept('GrossProfitMargin')[0];
    assert.equal(margin.fraction.numerator.toString(), '25');
    assert.equal(margin.fraction.denominator.toString(), '200');
    assert.equal(margin.value, '25/200');
  });

  test('date transform on nonNumeric facts', () => {
    assert.equal(report.factsByConcept('DocumentPeriodEndDate')[0].value, '2026-12-31');
  });

  test('ix:exclude is dropped and continuedAt chains append', () => {
    const description = report.factsByConcept(
      'DescriptionOfNatureOfEntitysOperationsAndPrincipalActivities',
    )[0];
    assert.equal(description.value, 'The group manufactures widgets and gadgets across Europe.');
  });

  test('footnote relationships attach to facts', () => {
    const revenue = report.factsByConcept('Revenue')[0];
    assert.deepEqual(revenue.footnotes, ['fn-rev']);
    assert.match(report.footnotes.get('fn-rev').text, /IFRS 18/);
  });

  test('contexts and units resolve from ix:resources', () => {
    const revenue = report.factsByConcept('Revenue')[0];
    assert.deepEqual(report.contextOf(revenue).period, {
      type: 'duration',
      start: '2026-01-01',
      end: '2027-01-01',
    });
    assert.equal(report.unitOf(revenue).measures[0].local, 'EUR');
    assert.deepEqual(report.diagnostics, []);
  });

  test('unknown transform keeps raw text and records a diagnostic', () => {
    const doc = INLINE.replace('ixt4:num-comma-decimal', 'ixt:num-words-en');
    const r = parseInlineXbrl(doc);
    assert.ok(r.diagnostics.some((d) => d.code === 'unknown-transform'));
  });
});

describe('toXbrlJson (xBRL-JSON / OIM)', () => {
  const report = parseInlineXbrl(INLINE);
  const json = toXbrlJson(report);

  test('documentInfo carries type, namespaces and taxonomy', () => {
    assert.equal(json.documentInfo.documentType, 'https://xbrl.org/2021/xbrl-json');
    assert.deepEqual(json.documentInfo.taxonomy, ['example-2026.xsd']);
    assert.equal(
      json.documentInfo.namespaces['ifrs-full'],
      'https://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full',
    );
  });

  test('facts carry value, decimals and dimensions', () => {
    const entries = Object.values(json.facts);
    const revenue = entries.find((f) => f.dimensions.concept === 'ifrs-full:Revenue');
    assert.equal(revenue.value, 987000000);
    assert.equal(revenue.decimals, -6);
    assert.equal(revenue.dimensions.period, '2026-01-01/2027-01-01');
    assert.equal(revenue.dimensions.unit, 'iso4217:EUR');
    assert.equal(
      revenue.dimensions.entity,
      'http://standards.iso.org/iso/17442:549300EXAMPLELEI1234',
    );
  });

  test('numericAsString preserves exact values', () => {
    const stringJson = toXbrlJson(report, { numericAsString: true });
    const revenue = Object.values(stringJson.facts).find(
      (f) => f.dimensions.concept === 'ifrs-full:Revenue',
    );
    assert.equal(revenue.value, '987000000');
  });
});
