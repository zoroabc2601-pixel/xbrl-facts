import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import {
  applyTransform,
  hasTransform,
  parseDocument,
  parseInstance,
  unitToString,
} from '../src/index.js';

// Reduced excerpts of Apple Inc. Form 10-Q for the quarterly period ended
// 2026-06-27 (SEC accession 0000320193-26-000020); see fixtures/README.md
// for provenance and the full-document validation results. Expected values
// below are the SEC's own extracted-instance values for the same facts.
const inline = parseDocument(
  readFileSync(new URL('./fixtures/aapl-10q-20260627-excerpt.htm', import.meta.url), 'utf8'),
);
const instance = parseInstance(
  readFileSync(new URL('./fixtures/aapl-10q-20260627-instance-excerpt.xml', import.meta.url), 'utf8'),
);
const byId = (report, id) => report.facts.find((f) => f.id === id);

describe('real SEC filing excerpt (Apple 10-Q 2026-06-27)', () => {
  test('parses clean: 23 facts, 14 contexts, 4 units, no diagnostics', () => {
    assert.equal(inline.kind, 'inline');
    assert.equal(inline.facts.length, 23);
    assert.equal(inline.contexts.size, 14);
    assert.equal(inline.units.size, 4);
    assert.deepEqual(inline.diagnostics, []);
    assert.deepEqual(inline.schemaRefs, ['aapl-20260627.xsd']);
    assert.deepEqual(inline.contextById('c-1').entity, {
      scheme: 'http://www.sec.gov/CIK',
      identifier: '0000320193',
    });
  });

  test('SEC registry transforms produce the extracted-instance values', () => {
    // ixt:date-monthname-day-year-en (Transformation Registry 5 suffix)
    assert.equal(byId(inline, 'f-3').value, '2026-06-27');
    // ixt-sec:stateprovnameen "California", exchnameen
    // "The Nasdaq Stock Market LLC", entityfilercategoryen
    assert.equal(byId(inline, 'f-7').value, 'CA');
    assert.equal(byId(inline, 'f-17').value, 'NASDAQ');
    assert.equal(byId(inline, 'f-38').value, 'Large Accelerated Filer');
    // ixt-sec:durmonth "12", duryear "16", duryear "2.7"
    assert.equal(byId(inline, 'f-615').value, 'P12M');
    assert.equal(byId(inline, 'f-616').value, 'P16Y');
    assert.equal(byId(inline, 'f-713').value, 'P2Y8M12D');
    // ixt-sec:numwordsen "one", nested facts included, decimals INF
    for (const id of ['f-628', 'f-629']) {
      const fact = byId(inline, id);
      assert.equal(fact.value, '1');
      assert.equal(fact.numeric.toString(), '1');
      assert.equal(fact.decimals, 'INF');
      assert.equal(unitToString(inline.unitOf(fact)), 'aapl:Customer');
    }
  });

  test('financial facts are exact, with scale, sign, dimensions, units', () => {
    const revenue = byId(inline, 'f-48');
    assert.equal(revenue.numeric.toString(), '78678000000');
    assert.equal(revenue.scale, 6);
    assert.equal(revenue.decimals, -6);
    assert.deepEqual(inline.contextOf(revenue).period, {
      type: 'duration',
      start: '2026-03-29',
      end: '2026-06-27',
    });
    assert.deepEqual(
      inline.contextOf(revenue).dimensions.map(
        (d) => `${d.dimension.qname}=${d.member.qname}`,
      ),
      ['srt:ProductOrServiceAxis=us-gaap:ProductMember'],
    );
    const eps = byId(inline, 'f-112');
    assert.equal(eps.numeric.toString(), '2.02');
    assert.equal(unitToString(inline.unitOf(eps)), 'iso4217:USD/xbrli:shares');
    assert.equal(byId(inline, 'f-42').numeric.toString(), '14594180000');
    assert.equal(byId(inline, 'f-93').numeric.toString(), '-171000000'); // sign="-"
    assert.equal(byId(inline, 'f-238').numeric.toString(), '0'); // ixt:fixed-zero
    assert.equal(byId(inline, 'f-2').value, 'true'); // ixt:fixed-true
    assert.equal(byId(inline, 'f-210').nil, true);
    assert.equal(byId(inline, 'f-210').value, null);
    for (const id of ['f-43', 'f-44', 'f-45']) assert.equal(byId(inline, id).hidden, true);
  });

  test('escaped text block follows continuedAt and unwraps nested ix facts', () => {
    const textBlock = byId(inline, 'f-356');
    // Heading inside the fact, body in ix:continuation f-356-1, which also
    // nests the f-357/f-358 text-block facts. Byte-identical to the SEC
    // extracted instance value.
    assert.equal(textBlock.value.length, 2160);
    assert.ok(textBlock.value.startsWith('Summary of Significant Accounting Policies<div'));
    assert.ok(textBlock.value.endsWith('quarters, months and periods of those fiscal years.</span></div>'));
    assert.ok(!textBlock.value.includes('<ix:'));
    assert.equal(byId(inline, 'f-357').value.length, 1427);
    assert.equal(byId(inline, 'f-358').value.length, 691);
  });

  test('context dimensions are in canonical order', () => {
    // Document order in c-78 is FinancialInstrumentAxis first; the SEC
    // extraction (and this parser) sort by dimension QName.
    assert.deepEqual(
      inline.contextById('c-78').dimensions.map(
        (d) => `${d.dimension.qname}=${d.member.qname}`,
      ),
      [
        'us-gaap:FairValueByFairValueHierarchyLevelAxis=us-gaap:FairValueInputsLevel1Member',
        'us-gaap:FinancialInstrumentAxis=us-gaap:MoneyMarketFundsMember',
      ],
    );
    assert.equal(byId(inline, 'f-430').numeric.toString(), '7840000000');
  });

  test('extracted-instance excerpt: unprefixed measures, same values', () => {
    assert.deepEqual(instance.diagnostics, []);
    // <measure>shares</measure> against the default namespace.
    assert.equal(unitToString(instance.unitById('shares')), 'xbrli:shares');
    assert.equal(unitToString(instance.unitById('usdPerShare')), 'iso4217:USD/xbrli:shares');
    assert.equal(unitToString(instance.unitById('number')), 'xbrli:pure');
    for (const id of ['f-3', 'f-42', 'f-112', 'f-430']) {
      assert.equal(byId(instance, id).value, byId(inline, id).value);
    }
    assert.deepEqual(
      instance.contextById('c-78').dimensions.map((d) => d.dimension.qname),
      inline.contextById('c-78').dimensions.map((d) => d.dimension.qname),
    );
  });
});

describe('SEC transforms beyond the filing (constructed cases)', () => {
  test('numwordsen parses compound English numbers exactly', () => {
    assert.equal(applyTransform('ixt-sec:numwordsen', 'twenty-one'), '21');
    assert.equal(applyTransform('ixt-sec:numwordsen', 'one hundred and five'), '105');
    assert.equal(applyTransform('ixt-sec:numwordsen', 'two thousand twenty-six'), '2026');
    assert.equal(applyTransform('ixt-sec:numwordsen', 'three million'), '3000000');
    assert.throws(() => applyTransform('ixt-sec:numwordsen', 'several'), SyntaxError);
  });

  test('duration transforms cascade fractions exactly', () => {
    assert.equal(applyTransform('ixt-sec:durweek', '2'), 'P14D');
    assert.equal(applyTransform('ixt-sec:durday', '1.5'), 'P1DT12H');
    assert.equal(applyTransform('ixt-sec:durmonth', '1.5'), 'P1M15D');
    assert.equal(applyTransform('ixt-sec:duryear', '0'), 'P0D');
    assert.equal(applyTransform('ixt-sec:duryear', '1.25'), 'P1Y3M');
    assert.throws(() => applyTransform('ixt-sec:duryear', 'soon'), SyntaxError);
  });

  test('name transforms map to dei enumeration values, unknown throws', () => {
    assert.equal(applyTransform('ixt-sec:stateprovnameen', 'British Columbia'), 'BC');
    assert.equal(applyTransform('ixt-sec:stateprovnameen', 'New York'), 'NY');
    assert.equal(applyTransform('ixt-sec:exchnameen', 'NYSE American LLC'), 'NYSEAMER');
    assert.equal(applyTransform('ixt-sec:exchnameen', 'New York Stock Exchange'), 'NYSE');
    assert.equal(
      applyTransform('ixt-sec:entityfilercategoryen', 'Non-accelerated filer'),
      'Non-accelerated Filer',
    );
    assert.throws(() => applyTransform('ixt-sec:exchnameen', 'London Stock Exchange'), SyntaxError);
    assert.throws(() => applyTransform('ixt-sec:stateprovnameen', 'Bavaria'), SyntaxError);
  });

  test('language-suffixed date transforms resolve to the base transform', () => {
    assert.equal(hasTransform('ixt:date-monthname-day-year-en'), true);
    assert.equal(applyTransform('ixt:date-monthname-day-year-en', 'June 27, 2026'), '2026-06-27');
    assert.equal(applyTransform('ixt:date-day-monthname-year-en', '27 June 2026'), '2026-06-27');
    assert.equal(hasTransform('ixt:date-monthname-day-year-de'), false); // non-English stays unknown
    assert.equal(hasTransform('ixt:num-words-en'), false);
  });
});

describe('escaped serialization edge cases (constructed)', () => {
  test('nested continuation unwraps, ix:exclude drops, empty cells expand', () => {
    const doc = `<html xmlns="http://www.w3.org/1999/xhtml"
      xmlns:ix="http://www.xbrl.org/2013/inlineXBRL"
      xmlns:xbrli="http://www.xbrl.org/2003/instance"
      xmlns:ex="http://example.com/taxonomy">
      <body>
      <div style="display:none"><ix:header><ix:resources>
        <xbrli:context id="c">
          <xbrli:entity><xbrli:identifier scheme="s">123</xbrli:identifier></xbrli:entity>
          <xbrli:period><xbrli:instant>2026-12-31</xbrli:instant></xbrli:period>
        </xbrli:context>
      </ix:resources></ix:header></div>
      <ix:nonNumeric name="ex:Table" contextRef="c" escape="true"><ix:continuation id="other-1"><table><tr><td style="width:1%"/><td>42</td></tr></table></ix:continuation><p>Note<ix:exclude> (draft)</ix:exclude><br/></p></ix:nonNumeric>
      </body></html>`;
    const report = parseDocument(doc);
    assert.equal(
      report.factsByConcept('Table')[0].value,
      '<table><tr><td style="width:1%"></td><td>42</td></tr></table><p>Note<br/></p>',
    );
  });
});
