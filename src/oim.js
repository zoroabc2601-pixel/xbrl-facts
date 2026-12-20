// Export to xBRL-JSON (XBRL International Open Information Model,
// Recommendation 2021-10-13) so facts can flow into tools that already
// speak the standard JSON syntax.

export function toXbrlJson(report, options = {}) {
  const namespaces = { ...report.namespaces };
  let generated = 0;
  const prefixFor = (ns, preferred) => {
    if (!ns) return preferred ?? 'ns';
    for (const [prefix, uri] of Object.entries(namespaces)) {
      if (uri === ns) return prefix;
    }
    const prefix = preferred && !(preferred in namespaces) ? preferred : `ns${++generated}`;
    namespaces[prefix] = ns;
    return prefix;
  };
  const qname = (ref) => (ref ? `${prefixFor(ref.ns, ref.prefix)}:${ref.local}` : null);

  const periodString = (period) => {
    if (!period) return null;
    if (period.type === 'instant') return period.instant;
    if (period.type === 'forever') return null;
    return `${period.start ?? ''}/${period.end ?? ''}`;
  };

  const facts = {};
  let counter = 0;
  for (const fact of report.facts) {
    if (!fact.contextRef) continue; // tuple parents carry no value
    const context = report.contextOf(fact);
    const unit = report.unitOf(fact);
    const dimensions = { concept: qname(fact.concept) };
    if (context?.entity) {
      dimensions.entity = `${context.entity.scheme}:${context.entity.identifier}`;
    }
    const period = periodString(context?.period);
    if (period) dimensions.period = period;
    if (unit) {
      const measure = (m) => qname(m);
      dimensions.unit = unit.divide
        ? `${unit.divide.numerator.map(measure).join('*')}/${unit.divide.denominator.map(measure).join('*')}`
        : unit.measures.map(measure).join('*');
    }
    for (const dim of context?.dimensions ?? []) {
      if (dim.dimension && dim.member.type === 'explicit') {
        dimensions[qname(dim.dimension)] = qname(dim.member);
      } else if (dim.dimension && dim.member.type === 'typed') {
        dimensions[qname(dim.dimension)] = dim.member.value;
      }
    }

    let value;
    if (fact.nil) value = null;
    else if (fact.numeric) {
      value = options.numericAsString ? fact.numeric.toString() : fact.numeric.toNumber();
    } else if (fact.fraction) {
      const ratio = fact.fraction.numerator.toNumber() / fact.fraction.denominator.toNumber();
      value = options.numericAsString ? fact.value : ratio;
    } else value = fact.value;

    const entry = { value, dimensions };
    if (fact.decimals !== null && fact.decimals !== undefined) entry.decimals = fact.decimals;
    if (fact.id) entry.id = fact.id;
    facts[`f${++counter}`] = entry;
  }

  return {
    documentInfo: {
      documentType: 'https://xbrl.org/2021/xbrl-json',
      features: { 'xbrl:canonicalValues': true },
      namespaces,
      taxonomy: report.schemaRefs.filter(Boolean),
    },
    facts,
  };
}
