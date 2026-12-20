import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { parseDocument, parseInstance, unitToString } from '../src/index.js';

const INSTANCE = `<?xml version="1.0" encoding="UTF-8"?>
<xbrli:xbrl
  xmlns:xbrli="http://www.xbrl.org/2003/instance"
  xmlns:link="http://www.xbrl.org/2003/linkbase"
  xmlns:xlink="http://www.w3.org/1999/xlink"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:iso4217="http://www.xbrl.org/2003/iso4217"
  xmlns:ifrs-full="https://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full"
  xmlns:ex="http://example.com/taxonomy">
  <link:schemaRef xlink:type="simple" xlink:href="example-2026.xsd"/>
  <xbrli:context id="c-instant">
    <xbrli:entity>
      <xbrli:identifier scheme="http://standards.iso.org/iso/17442">549300EXAMPLELEI1234</xbrli:identifier>
    </xbrli:entity>
    <xbrli:period><xbrli:instant>2026-12-31</xbrli:instant></xbrli:period>
  </xbrli:context>
  <xbrli:context id="c-duration-dim">
    <xbrli:entity>
      <xbrli:identifier scheme="http://standards.iso.org/iso/17442">549300EXAMPLELEI1234</xbrli:identifier>
      <xbrli:segment>
        <ex:SegmentAxis xmlns:xbrldi="http://xbrl.org/2006/xbrldi"/>
      </xbrli:segment>
    </xbrli:entity>
    <xbrli:period>
      <xbrli:startDate>2026-01-01</xbrli:startDate>
      <xbrli:endDate>2027-01-01</xbrli:endDate>
    </xbrli:period>
    <xbrli:scenario>
      <xbrldi:explicitMember xmlns:xbrldi="http://xbrl.org/2006/xbrldi"
        dimension="ifrs-full:ConsolidatedAndSeparateFinancialStatementsAxis">ifrs-full:ConsolidatedMember</xbrldi:explicitMember>
    </xbrli:scenario>
  </xbrli:context>
  <xbrli:unit id="u-eur"><xbrli:measure>iso4217:EUR</xbrli:measure></xbrli:unit>
  <xbrli:unit id="u-eur-per-share">
    <xbrli:divide>
      <xbrli:unitNumerator><xbrli:measure>iso4217:EUR</xbrli:measure></xbrli:unitNumerator>
      <xbrli:unitDenominator><xbrli:measure>xbrli:shares</xbrli:measure></xbrli:unitDenominator>
    </xbrli:divide>
  </xbrli:unit>
  <ifrs-full:Assets id="f-assets" contextRef="c-instant" unitRef="u-eur" decimals="-6">1234000000</ifrs-full:Assets>
  <ifrs-full:Revenue contextRef="c-duration-dim" unitRef="u-eur" decimals="-6">987000000</ifrs-full:Revenue>
  <ifrs-full:BasicEarningsLossPerShare contextRef="c-duration-dim" unitRef="u-eur-per-share" decimals="2">3.42</ifrs-full:BasicEarningsLossPerShare>
  <ex:ExactCount contextRef="c-instant" unitRef="u-eur" decimals="INF">7</ex:ExactCount>
  <ex:MissingValue contextRef="c-instant" xsi:nil="true"/>
  <ex:CompanyName contextRef="c-instant" xml:lang="en">Example &amp; Co</ex:CompanyName>
  <link:footnoteLink xlink:type="extended" xlink:role="http://www.xbrl.org/2003/role/footnote">
    <link:loc xlink:type="locator" xlink:href="#f-assets" xlink:label="loc-assets"/>
    <link:footnote xlink:type="resource" xlink:label="note-1" id="fn1" xml:lang="en">Restated for IFRS 18.</link:footnote>
    <link:footnoteArc xlink:type="arc" xlink:from="loc-assets" xlink:to="note-1"
      xlink:arcrole="http://www.xbrl.org/2003/arcrole/fact-footnote"/>
  </link:footnoteLink>
</xbrli:xbrl>`;

describe('parseInstance', () => {
  const report = parseInstance(INSTANCE);

  test('reads schema refs and namespaces', () => {
    assert.deepEqual(report.schemaRefs, ['example-2026.xsd']);
    assert.equal(report.namespaces['ifrs-full'], 'https://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full');
  });

  test('resolves contexts: entity, instant and duration periods', () => {
    const instant = report.contextById('c-instant');
    assert.equal(instant.entity.identifier, '549300EXAMPLELEI1234');
    assert.deepEqual(instant.period, { type: 'instant', instant: '2026-12-31' });
    const duration = report.contextById('c-duration-dim');
    assert.deepEqual(duration.period, { type: 'duration', start: '2026-01-01', end: '2027-01-01' });
  });

  test('resolves explicit dimensions from scenario', () => {
    const duration = report.contextById('c-duration-dim');
    const dim = duration.dimensions.find((d) => d.member.type === 'explicit');
    assert.equal(dim.dimension.local, 'ConsolidatedAndSeparateFinancialStatementsAxis');
    assert.equal(dim.member.local, 'ConsolidatedMember');
    assert.equal(dim.member.ns, 'https://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full');
  });

  test('parses simple and divide units', () => {
    assert.equal(unitToString(report.unitById('u-eur')), 'iso4217:EUR');
    assert.equal(unitToString(report.unitById('u-eur-per-share')), 'iso4217:EUR/xbrli:shares');
  });

  test('facts carry exact numeric values and decimals', () => {
    const assets = report.factsByConcept('Assets')[0];
    assert.equal(assets.numeric.toString(), '1234000000');
    assert.equal(assets.decimals, -6);
    assert.equal(report.contextOf(assets).period.instant, '2026-12-31');
    const eps = report.factsByConcept('ifrs-full:BasicEarningsLossPerShare')[0];
    assert.equal(eps.numeric.toString(), '3.42');
    assert.equal(report.factsByConcept('ExactCount')[0].decimals, 'INF');
  });

  test('nil and text facts', () => {
    const missing = report.factsByConcept('MissingValue')[0];
    assert.equal(missing.nil, true);
    assert.equal(missing.value, null);
    const name = report.factsByConcept('CompanyName')[0];
    assert.equal(name.value, 'Example & Co');
    assert.equal(name.lang, 'en');
    assert.equal(name.numeric, null);
  });

  test('footnotes link back to facts', () => {
    const assets = report.factsByConcept('Assets')[0];
    assert.deepEqual(assets.footnotes, ['fn1']);
    assert.equal(report.footnotes.get('fn1').text, 'Restated for IFRS 18.');
  });

  test('no diagnostics on a clean document', () => {
    assert.deepEqual(report.diagnostics, []);
  });

  test('parseDocument detects instance format', () => {
    assert.equal(parseDocument(INSTANCE).kind, 'instance');
  });

  test('unknown references become diagnostics, not crashes', () => {
    const broken = INSTANCE.replace('contextRef="c-instant" unitRef="u-eur" decimals="-6"',
      'contextRef="nope" unitRef="gone" decimals="-6"');
    const r = parseInstance(broken);
    assert.ok(r.diagnostics.some((d) => d.code === 'unknown-context'));
    assert.ok(r.diagnostics.some((d) => d.code === 'unknown-unit'));
  });

  test('rejects non-instance roots and malformed XML', () => {
    assert.throws(() => parseInstance('<html></html>'), /Expected XBRL instance/);
    assert.throws(() => parseInstance('<xbrli:xbrl'), /Unterminated|Unclosed/);
  });

  test('duplicate detection flags inconsistent values', () => {
    const dup = INSTANCE.replace(
      '</xbrli:xbrl>',
      '<ifrs-full:Assets contextRef="c-instant" unitRef="u-eur" decimals="-6">999</ifrs-full:Assets></xbrli:xbrl>',
    );
    const groups = parseInstance(dup).duplicates();
    assert.equal(groups.length, 1);
    assert.equal(groups[0].consistent, false);
  });
});
