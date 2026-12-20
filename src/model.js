// Shared report model for XBRL instance documents and Inline XBRL.

export const NS = {
  xbrli: 'http://www.xbrl.org/2003/instance',
  link: 'http://www.xbrl.org/2003/linkbase',
  xlink: 'http://www.w3.org/1999/xlink',
  xsi: 'http://www.w3.org/2001/XMLSchema-instance',
  ix: 'http://www.xbrl.org/2013/inlineXBRL',
  xbrldi: 'http://xbrl.org/2006/xbrldi',
  iso4217: 'http://www.xbrl.org/2003/iso4217',
};

export function parseDecimals(raw) {
  if (raw === null || raw === undefined) return null;
  if (raw === 'INF') return 'INF';
  const value = Number(raw);
  return Number.isInteger(value) ? value : null;
}

export function parseContext(element, target = null) {
  const context = {
    id: element.attr('id'),
    target,
    entity: null,
    period: null,
    dimensions: [],
  };
  const entity = element.firstChild('entity', NS.xbrli);
  if (entity) {
    const identifier = entity.firstChild('identifier', NS.xbrli);
    if (identifier) {
      context.entity = {
        scheme: identifier.attr('scheme'),
        identifier: identifier.textContent().trim(),
      };
    }
    collectDimensions(entity.firstChild('segment', NS.xbrli), 'segment', context.dimensions);
  }
  collectDimensions(element.firstChild('scenario', NS.xbrli), 'scenario', context.dimensions);
  // Dimensions are a set: context equivalence ignores their order, and
  // the SEC's extracted instance sorts them. Canonical order (segment
  // before scenario, then dimension QName) makes equivalent contexts
  // from different documents compare equal.
  const locationRank = { segment: 0, scenario: 1 };
  context.dimensions.sort((a, b) =>
    locationRank[a.location] - locationRank[b.location] ||
    (a.dimension?.qname ?? '').localeCompare(b.dimension?.qname ?? '') ||
    (a.member.qname ?? a.member.value ?? '').localeCompare(b.member.qname ?? b.member.value ?? ''));

  const period = element.firstChild('period', NS.xbrli);
  if (period) {
    const instant = period.firstChild('instant', NS.xbrli);
    const start = period.firstChild('startDate', NS.xbrli);
    const end = period.firstChild('endDate', NS.xbrli);
    const forever = period.firstChild('forever', NS.xbrli);
    if (instant) context.period = { type: 'instant', instant: instant.textContent().trim() };
    else if (forever) context.period = { type: 'forever' };
    else if (start || end) {
      context.period = {
        type: 'duration',
        start: start ? start.textContent().trim() : null,
        end: end ? end.textContent().trim() : null,
      };
    }
  }
  return context;
}

function collectDimensions(container, location, out) {
  if (!container) return;
  for (const child of container.childElements()) {
    if (child.ns === NS.xbrldi && child.local === 'explicitMember') {
      out.push({
        location,
        dimension: child.resolveQName(child.attr('dimension')),
        member: { type: 'explicit', ...child.resolveQName(child.textContent().trim()) },
      });
    } else if (child.ns === NS.xbrldi && child.local === 'typedMember') {
      const valueElement = child.childElements()[0] ?? null;
      out.push({
        location,
        dimension: child.resolveQName(child.attr('dimension')),
        member: {
          type: 'typed',
          qname: valueElement?.qname ?? null,
          ns: valueElement?.ns ?? null,
          local: valueElement?.local ?? null,
          value: valueElement ? valueElement.textContent().trim() : child.textContent().trim(),
        },
      });
    } else {
      // Non-dimensional segment/scenario content (legacy segment elements).
      out.push({
        location,
        dimension: null,
        member: {
          type: 'segment-element',
          qname: child.qname,
          ns: child.ns,
          local: child.local,
          value: child.textContent().trim(),
        },
      });
    }
  }
}

export function parseUnit(element, target = null) {
  const measuresOf = (container) =>
    container
      .childrenNamed('measure', NS.xbrli)
      .map((m) => m.resolveQName(m.textContent().trim()));
  const divide = element.firstChild('divide', NS.xbrli);
  if (divide) {
    const numerator = divide.firstChild('unitNumerator', NS.xbrli);
    const denominator = divide.firstChild('unitDenominator', NS.xbrli);
    return {
      id: element.attr('id'),
      target,
      measures: [],
      divide: {
        numerator: numerator ? measuresOf(numerator) : [],
        denominator: denominator ? measuresOf(denominator) : [],
      },
    };
  }
  return { id: element.attr('id'), target, measures: measuresOf(element), divide: null };
}

const CONVENTIONAL_PREFIXES = {
  [NS.xbrli]: 'xbrli',
  [NS.iso4217]: 'iso4217',
};

export function unitToString(unit) {
  if (!unit) return null;
  // Extracted instance documents write measures unprefixed against the
  // default namespace (<measure>shares</measure>); render the conventional
  // prefix so the same unit reads identically from either document form.
  const name = (m) => (m.prefix || !CONVENTIONAL_PREFIXES[m.ns]
    ? m.qname
    : `${CONVENTIONAL_PREFIXES[m.ns]}:${m.local}`);
  if (unit.divide) {
    const num = unit.divide.numerator.map(name).join('*');
    const den = unit.divide.denominator.map(name).join('*');
    return `${num}/${den}`;
  }
  return unit.measures.map(name).join('*');
}

const contextKey = (target, id) => `${target ?? ''}\u0000${id}`;

export class Report {
  constructor(kind) {
    this.kind = kind; // 'instance' | 'inline'
    this.schemaRefs = [];
    this.linkbaseRefs = [];
    this.roleRefs = [];
    this.arcroleRefs = [];
    this.contexts = new Map(); // key -> context (see contextById)
    this.units = new Map();
    this.facts = [];
    this.footnotes = new Map(); // id -> { id, text, lang }
    this.diagnostics = []; // { code, message, factId? }
    this.namespaces = {}; // prefix -> uri, as declared in the document
  }

  addContext(context) {
    const key = contextKey(context.target, context.id);
    if (this.contexts.has(key)) {
      this.diagnostics.push({
        code: 'duplicate-context',
        message: `Context id "${context.id}" is defined more than once`,
      });
    }
    this.contexts.set(key, context);
  }

  addUnit(unit) {
    const key = contextKey(unit.target, unit.id);
    if (this.units.has(key)) {
      this.diagnostics.push({
        code: 'duplicate-unit',
        message: `Unit id "${unit.id}" is defined more than once`,
      });
    }
    this.units.set(key, unit);
  }

  contextById(id, target = null) {
    return this.contexts.get(contextKey(target, id)) ?? this.contexts.get(contextKey(null, id)) ?? null;
  }

  unitById(id, target = null) {
    return this.units.get(contextKey(target, id)) ?? this.units.get(contextKey(null, id)) ?? null;
  }

  contextOf(fact) {
    return fact.contextRef ? this.contextById(fact.contextRef, fact.target) : null;
  }

  unitOf(fact) {
    return fact.unitRef ? this.unitById(fact.unitRef, fact.target) : null;
  }

  /** Facts for a concept local name ("Assets") or QName ("ifrs-full:Assets"). */
  factsByConcept(name) {
    return this.facts.filter(
      (f) => f.concept.local === name || f.concept.qname === name,
    );
  }

  findFacts(predicate) {
    return this.facts.filter(predicate);
  }

  /**
   * Groups of facts sharing concept + context + unit. XBRL allows consistent
   * duplicates; inconsistent duplicates (same key, different value) are a
   * data-quality signal worth surfacing.
   */
  duplicates() {
    const groups = new Map();
    for (const fact of this.facts) {
      if (!fact.contextRef) continue;
      const key = [
        fact.concept.ns ?? '',
        fact.concept.local,
        fact.target ?? '',
        fact.contextRef,
        fact.unitRef ?? '',
      ].join('\u0000');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(fact);
    }
    const out = [];
    for (const facts of groups.values()) {
      if (facts.length < 2) continue;
      const values = new Set(facts.map((f) => (f.numeric ? f.numeric.toString() : f.value)));
      out.push({ facts, consistent: values.size === 1 });
    }
    return out;
  }

  /** Cross-check fact references; returns diagnostics (also stored). */
  validateReferences() {
    const found = [];
    for (const fact of this.facts) {
      if (fact.contextRef && !this.contextOf(fact)) {
        found.push({
          code: 'unknown-context',
          message: `Fact ${fact.concept.qname} references unknown context "${fact.contextRef}"`,
          factId: fact.id,
        });
      }
      if (fact.unitRef && !this.unitOf(fact)) {
        found.push({
          code: 'unknown-unit',
          message: `Fact ${fact.concept.qname} references unknown unit "${fact.unitRef}"`,
          factId: fact.id,
        });
      }
    }
    this.diagnostics.push(...found);
    return found;
  }
}

export function makeFact(fields) {
  return {
    concept: null, // { qname, prefix, local, ns }
    contextRef: null,
    unitRef: null,
    decimals: null, // number | 'INF' | null
    precision: null,
    nil: false,
    id: null,
    lang: null,
    value: null, // canonical lexical value (string) or null when nil
    numeric: null, // Decimal | null
    fraction: null, // { numerator: Decimal, denominator: Decimal } | null
    scale: 0,
    sign: 1,
    format: null,
    hidden: false,
    target: null,
    footnotes: [], // footnote ids
    children: null, // tuple children (instance documents)
    order: 0,
    ...fields,
  };
}
