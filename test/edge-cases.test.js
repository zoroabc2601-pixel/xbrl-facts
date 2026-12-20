import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { parseInlineXbrl, parseInstance } from '../src/index.js';

describe('edge cases', () => {
  test('tuple facts nest children and expose them flat', () => {
    const doc = `<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance"
      xmlns:ex="http://example.com/taxonomy">
      <xbrli:context id="c">
        <xbrli:entity><xbrli:identifier scheme="s">123</xbrli:identifier></xbrli:entity>
        <xbrli:period><xbrli:forever/></xbrli:period>
      </xbrli:context>
      <ex:Director>
        <ex:Name contextRef="c">Ada</ex:Name>
        <ex:Age contextRef="c">36</ex:Age>
      </ex:Director>
    </xbrli:xbrl>`;
    const report = parseInstance(doc);
    const director = report.factsByConcept('Director')[0];
    assert.equal(director.children.length, 2);
    assert.equal(report.factsByConcept('Name')[0].value, 'Ada');
    assert.deepEqual(report.contextById('c').period, { type: 'forever' });
  });

  test('typed dimensions and CDATA text', () => {
    const doc = `<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance"
      xmlns:xbrldi="http://xbrl.org/2006/xbrldi" xmlns:ex="http://example.com/taxonomy">
      <xbrli:context id="c">
        <xbrli:entity><xbrli:identifier scheme="s">123</xbrli:identifier></xbrli:entity>
        <xbrli:period><xbrli:instant>2026-12-31</xbrli:instant></xbrli:period>
        <xbrli:scenario>
          <xbrldi:typedMember dimension="ex:ProductAxis"><ex:Product>Widgets</ex:Product></xbrldi:typedMember>
        </xbrli:scenario>
      </xbrli:context>
      <ex:Note contextRef="c"><![CDATA[Revenue < expenses & rising]]></ex:Note>
    </xbrli:xbrl>`;
    const report = parseInstance(doc);
    const dim = report.contextById('c').dimensions[0];
    assert.equal(dim.member.type, 'typed');
    assert.equal(dim.member.value, 'Widgets');
    assert.equal(report.factsByConcept('Note')[0].value, 'Revenue < expenses & rising');
  });

  test('escaped Inline XBRL text facts serialize inner XHTML', () => {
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
      <ix:nonNumeric name="ex:Policy" contextRef="c" escape="true"><p>We use <b>IFRS</b> &amp; prudence.</p></ix:nonNumeric>
      </body></html>`;
    const report = parseInlineXbrl(doc);
    assert.equal(
      report.factsByConcept('Policy')[0].value,
      '<p>We use <b>IFRS</b> &amp; prudence.</p>',
    );
  });

  test('numeric character references and HTML entities decode', () => {
    const doc = `<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance"
      xmlns:ex="http://example.com/taxonomy">
      <xbrli:context id="c">
        <xbrli:entity><xbrli:identifier scheme="s">123</xbrli:identifier></xbrli:entity>
        <xbrli:period><xbrli:instant>2026-12-31</xbrli:instant></xbrli:period>
      </xbrli:context>
      <ex:Label contextRef="c">Caf&#233; &mdash; &#x20AC;5&nbsp;million</ex:Label>
    </xbrli:xbrl>`;
    const report = parseInstance(doc);
    assert.equal(report.factsByConcept('Label')[0].value, 'Café — €5\u00a0million');
  });

  test('mismatched tags fail with line and column', () => {
    assert.throws(
      () => parseInstance('<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance">\n</wrong>'),
      /Mismatched closing tag.*line 2/,
    );
  });
});
