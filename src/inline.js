// Inline XBRL 1.1 (iXBRL) parser: facts embedded in XHTML, as filed with
// the SEC (US GAAP / IFRS) and under ESEF in the EU.

import { Decimal } from './decimal.js';
import { NS, Report, makeFact, parseContext, parseDecimals, parseUnit } from './model.js';
import { applyTransform, hasTransform } from './transforms.js';
import { XbrlParseError, innerXml, parseXml } from './xml.js';

const isIx = (el, local) => el.ns === NS.ix && (local === undefined || el.local === local);

export function parseInlineXbrl(source) {
  const root = parseXml(source);
  const headers = root.descendants((el) => isIx(el, 'header'));
  if (root.local === 'xbrl' && root.ns === NS.xbrli) {
    throw new XbrlParseError('Document is an XBRL instance, not Inline XBRL; use parseInstance', 0, source);
  }
  const report = new Report('inline');
  for (const [prefix, uri] of root.nsScope) {
    if (prefix && prefix !== 'xml') report.namespaces[prefix] = uri;
  }

  // Continuations and footnotes can appear anywhere; index them first.
  const continuations = new Map();
  for (const el of root.descendants((e) => isIx(e, 'continuation'))) {
    continuations.set(el.attr('id'), el);
  }
  for (const el of root.descendants((e) => isIx(e, 'footnote'))) {
    const id = el.attr('id');
    if (id) {
      report.footnotes.set(id, {
        id,
        text: factText(el, continuations).trim(),
        lang: el.attr('lang', 'http://www.w3.org/XML/1998/namespace'),
      });
    }
  }

  const relationships = [];
  for (const header of headers) {
    const target = header.attr('target');
    for (const el of header.descendants(() => true)) {
      if (el.ns === NS.link && el.local === 'schemaRef') {
        report.schemaRefs.push(el.attr('href', NS.xlink) ?? el.attr('href'));
      } else if (el.ns === NS.link && el.local === 'linkbaseRef') {
        report.linkbaseRefs.push({
          href: el.attr('href', NS.xlink) ?? el.attr('href'),
          role: el.attr('role', NS.xlink) ?? el.attr('role'),
          arcrole: el.attr('arcrole', NS.xlink) ?? el.attr('arcrole'),
        });
      } else if (el.ns === NS.xbrli && el.local === 'context') {
        report.addContext(parseContext(el, target));
      } else if (el.ns === NS.xbrli && el.local === 'unit') {
        report.addUnit(parseUnit(el, target));
      } else if (isIx(el, 'relationship')) {
        relationships.push(el);
      }
    }
    // Hidden facts live inside ix:hidden in the header.
    for (const hidden of header.descendants((e) => isIx(e, 'hidden'))) {
      for (const el of hidden.descendants((e) => isFactElement(e))) {
        report.facts.push(buildFact(el, report, continuations, true));
      }
    }
  }

  // Visible facts: every ix fact element not inside a header.
  const inHeader = new Set();
  for (const header of headers) {
    inHeader.add(header);
    for (const el of header.descendants(() => true)) inHeader.add(el);
  }
  let order = report.facts.length;
  for (const el of root.descendants((e) => isFactElement(e))) {
    if (inHeader.has(el)) continue;
    const fact = buildFact(el, report, continuations, false);
    fact.order = order++;
    report.facts.push(fact);
  }
  report.facts.sort((a, b) => a.order - b.order);

  // Footnote relationships: ix:relationship fromRefs -> toRefs.
  for (const rel of relationships) {
    const fromRefs = (rel.attr('fromRefs') ?? '').split(/\s+/).filter(Boolean);
    const toRefs = (rel.attr('toRefs') ?? '').split(/\s+/).filter(Boolean);
    for (const factId of fromRefs) {
      const fact = report.facts.find((f) => f.id === factId);
      if (!fact) continue;
      for (const footnoteId of toRefs) {
        if (!fact.footnotes.includes(footnoteId)) fact.footnotes.push(footnoteId);
      }
    }
  }

  report.validateReferences();
  return report;
}

function isFactElement(el) {
  return isIx(el, 'nonNumeric') || isIx(el, 'nonFraction') || isIx(el, 'fraction');
}

/** Text of a fact element, honouring ix:exclude and continuedAt chains. */
function factText(element, continuations, seen = new Set()) {
  let text = element.textContent((child) => isIx(child, 'exclude'));
  const continuedAt = element.attr('continuedAt');
  if (continuedAt && !seen.has(continuedAt)) {
    seen.add(continuedAt);
    const next = continuations.get(continuedAt);
    if (next) text += factText(next, continuations, seen);
  }
  return text;
}

/**
 * Escaped XHTML of an escape="true" fact, honouring continuedAt chains.
 * Real filings (e.g. SEC 10-Q text blocks) put only the heading inside
 * the fact element and the body in ix:continuation elements, and nest
 * other facts' continuations and tagged numbers inside a text block;
 * ix:exclude is dropped and nested ix elements are unwrapped to their
 * content, as in the SEC's extracted instance document.
 */
function escapedText(element, continuations, seen = new Set()) {
  let text = innerXml(element, {
    drop: (node) => isIx(node, 'exclude'),
    unwrap: (node) => node.ns === NS.ix,
  });
  const continuedAt = element.attr('continuedAt');
  if (continuedAt && !seen.has(continuedAt)) {
    seen.add(continuedAt);
    const next = continuations.get(continuedAt);
    if (next) text += escapedText(next, continuations, seen);
  }
  return text;
}

function buildFact(element, report, continuations, hidden) {
  const name = element.attr('name');
  const fact = makeFact({
    concept: element.resolveQName(name) ?? { qname: name, prefix: null, local: name, ns: null },
    contextRef: element.attr('contextRef'),
    unitRef: element.attr('unitRef'),
    decimals: parseDecimals(element.attr('decimals')),
    nil: element.attr('nil', NS.xsi) === 'true' || element.attr('nil') === 'true',
    id: element.attr('id'),
    lang: element.attr('lang', 'http://www.w3.org/XML/1998/namespace'),
    format: element.attr('format'),
    scale: element.attr('scale') ? parseInt(element.attr('scale'), 10) : 0,
    sign: element.attr('sign') === '-' ? -1 : 1,
    hidden,
    target: element.attr('target'),
  });
  if (fact.nil) return fact;

  if (isIx(element, 'fraction')) {
    const numeratorEl = element.firstChild('numerator', NS.ix);
    const denominatorEl = element.firstChild('denominator', NS.ix);
    const numerator = numericPart(numeratorEl, report, continuations, fact);
    const denominator = numericPart(denominatorEl, report, continuations, fact);
    if (numerator && denominator) {
      fact.fraction = { numerator, denominator };
      fact.value = `${numerator.toString()}/${denominator.toString()}`;
    }
    return fact;
  }

  if (element.attr('escape') === 'true') {
    fact.value = escapedText(element, continuations);
    return fact;
  }

  const rawText = factText(element, continuations);
  let lexical = rawText.trim();
  if (fact.format) {
    if (!hasTransform(fact.format)) {
      report.diagnostics.push({
        code: 'unknown-transform',
        message: `Fact ${fact.concept.qname} uses unsupported transform "${fact.format}"; raw text kept`,
        factId: fact.id,
      });
    } else {
      try {
        lexical = applyTransform(fact.format, rawText);
      } catch (error) {
        report.diagnostics.push({
          code: 'transform-failed',
          message: `Fact ${fact.concept.qname}: ${error.message}`,
          factId: fact.id,
        });
      }
    }
  }

  if (isIx(element, 'nonFraction')) {
    try {
      let numeric = Decimal.parse(lexical);
      if (fact.scale) numeric = numeric.scaleBy(fact.scale);
      if (fact.sign === -1) numeric = numeric.negate();
      fact.numeric = numeric;
      fact.value = numeric.toString();
    } catch {
      report.diagnostics.push({
        code: 'invalid-numeric',
        message: `Fact ${fact.concept.qname} has non-numeric value ${JSON.stringify(lexical)}`,
        factId: fact.id,
      });
      fact.value = lexical;
    }
  } else {
    fact.value = lexical;
    // Numeric nonNumeric facts (e.g. with unitRef) still get exact values.
    if (fact.unitRef) {
      try {
        fact.numeric = Decimal.parse(lexical);
      } catch {
        /* text fact with a unit reference; leave numeric null */
      }
    }
  }
  return fact;
}

function numericPart(element, report, continuations, fact) {
  if (!element) return null;
  const rawText = factText(element, continuations);
  let lexical = rawText.trim();
  const format = element.attr('format');
  if (format && hasTransform(format)) {
    try {
      lexical = applyTransform(format, rawText);
    } catch (error) {
      report.diagnostics.push({
        code: 'transform-failed',
        message: `Fact ${fact.concept.qname}: ${error.message}`,
        factId: fact.id,
      });
    }
  }
  try {
    let numeric = Decimal.parse(lexical);
    const scale = element.attr('scale') ? parseInt(element.attr('scale'), 10) : 0;
    if (scale) numeric = numeric.scaleBy(scale);
    if (element.attr('sign') === '-') numeric = numeric.negate();
    return numeric;
  } catch {
    report.diagnostics.push({
      code: 'invalid-numeric',
      message: `Fact ${fact.concept.qname} fraction part is not numeric: ${JSON.stringify(lexical)}`,
      factId: fact.id,
    });
    return null;
  }
}
