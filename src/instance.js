// XBRL 2.1 instance document parser.

import { Decimal } from './decimal.js';
import { NS, Report, makeFact, parseContext, parseDecimals, parseUnit } from './model.js';
import { XbrlParseError, parseXml } from './xml.js';

export function parseInstance(source) {
  const root = parseXml(source);
  if (root.local !== 'xbrl' || (root.ns !== NS.xbrli && root.ns !== null)) {
    throw new XbrlParseError(
      `Expected XBRL instance root <xbrli:xbrl>, found <${root.qname}>`,
      0,
      source,
    );
  }
  const report = new Report('instance');
  for (const [prefix, uri] of root.nsScope) {
    if (prefix && prefix !== 'xml') report.namespaces[prefix] = uri;
  }

  let order = 0;
  const parseFact = (element) => {
    const fact = makeFact({
      concept: { qname: element.qname, prefix: element.prefix, local: element.local, ns: element.ns },
      contextRef: element.attr('contextRef'),
      unitRef: element.attr('unitRef'),
      decimals: parseDecimals(element.attr('decimals')),
      precision: parseDecimals(element.attr('precision')),
      nil: element.attr('nil', NS.xsi) === 'true' || element.attr('nil') === 'true',
      id: element.attr('id'),
      lang: element.attr('lang', 'http://www.w3.org/XML/1998/namespace'),
      order: order++,
    });
    const childFacts = element.childElements().filter((c) => c.ns !== NS.link);
    if (!fact.contextRef && childFacts.length) {
      // Tuple fact: children are facts without their own contextRef rules
      // relaxed by the tuple definition; keep them nested.
      fact.children = childFacts.map(parseFact);
      report.facts.push(...fact.children);
      return fact;
    }
    if (!fact.nil) {
      fact.value = element.textContent().trim();
      if (fact.unitRef || fact.decimals !== null || fact.precision !== null) {
        try {
          fact.numeric = Decimal.parse(fact.value);
          fact.value = fact.numeric.toString();
        } catch {
          report.diagnostics.push({
            code: 'invalid-numeric',
            message: `Fact ${fact.concept.qname} has non-numeric value ${JSON.stringify(fact.value)}`,
            factId: fact.id,
          });
        }
      }
    }
    return fact;
  };

  for (const child of root.childElements()) {
    if (child.ns === NS.link && child.local === 'schemaRef') {
      report.schemaRefs.push(child.attr('href', NS.xlink) ?? child.attr('href'));
    } else if (child.ns === NS.link && child.local === 'linkbaseRef') {
      report.linkbaseRefs.push({
        href: child.attr('href', NS.xlink) ?? child.attr('href'),
        role: child.attr('role', NS.xlink) ?? child.attr('role'),
        arcrole: child.attr('arcrole', NS.xlink) ?? child.attr('arcrole'),
      });
    } else if (child.ns === NS.link && child.local === 'roleRef') {
      report.roleRefs.push({
        href: child.attr('href', NS.xlink) ?? child.attr('href'),
        roleURI: child.attr('roleURI'),
      });
    } else if (child.ns === NS.link && child.local === 'arcroleRef') {
      report.arcroleRefs.push({
        href: child.attr('href', NS.xlink) ?? child.attr('href'),
        arcroleURI: child.attr('arcroleURI'),
      });
    } else if (child.ns === NS.xbrli && child.local === 'context') {
      report.addContext(parseContext(child));
    } else if (child.ns === NS.xbrli && child.local === 'unit') {
      report.addUnit(parseUnit(child));
    } else if (child.ns === NS.link && child.local === 'footnoteLink') {
      parseFootnoteLink(child, report);
    } else {
      report.facts.push(parseFact(child));
    }
  }

  report.validateReferences();
  return report;
}

function parseFootnoteLink(linkElement, report) {
  const locs = new Map(); // label -> fact id
  const notes = new Map(); // label -> footnote id
  for (const child of linkElement.childElements()) {
    if (child.local === 'loc') {
      const href = child.attr('href', NS.xlink) ?? child.attr('href') ?? '';
      const label = child.attr('label', NS.xlink) ?? child.attr('label');
      locs.set(label, href.replace(/^#/, ''));
    } else if (child.local === 'footnote') {
      const label = child.attr('label', NS.xlink) ?? child.attr('label');
      const id = child.attr('id') ?? label;
      notes.set(label, id);
      report.footnotes.set(id, {
        id,
        text: child.textContent().trim(),
        lang: child.attr('lang', 'http://www.w3.org/XML/1998/namespace'),
      });
    }
  }
  for (const child of linkElement.childElements()) {
    if (child.local !== 'footnoteArc') continue;
    const from = child.attr('from', NS.xlink) ?? child.attr('from');
    const to = child.attr('to', NS.xlink) ?? child.attr('to');
    const factId = locs.get(from);
    const footnoteId = notes.get(to);
    if (!factId || !footnoteId) continue;
    const fact = report.facts.find((f) => f.id === factId);
    if (fact && !fact.footnotes.includes(footnoteId)) fact.footnotes.push(footnoteId);
  }
}
