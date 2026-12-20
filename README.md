# xbrl-facts

Parse **XBRL 2.1 instance documents** and **Inline XBRL (iXBRL)** filings —
SEC EDGAR (US GAAP / IFRS), EU ESEF annual reports, UK Companies House —
into typed facts with resolved contexts, units and dimensions, and **exact
decimal values**. Zero dependencies; the same code runs in Node, browsers,
Deno, Bun and workers.

Financial facts must never pass through binary floating point. Every numeric
value here is a `Decimal` backed by a BigInt coefficient, with Inline XBRL
`scale` and `sign` already applied: a filing that shows `987,0` million EUR
gives you exactly `987000000`, not `986999999.9999`.

## Install

```sh
npm install xbrl-facts
```

## Usage

```js
import { parseDocument, toXbrlJson } from 'xbrl-facts';

const report = parseDocument(filingText); // instance XML or iXBRL XHTML, auto-detected

for (const fact of report.factsByConcept('Revenue')) {
  const context = report.contextOf(fact);
  console.log(
    fact.concept.qname,            // "ifrs-full:Revenue"
    fact.numeric.toString(),       // "987000000" — exact, scale applied
    context.period,                // { type: 'duration', start: '2026-01-01', end: '2027-01-01' }
    context.entity.identifier,     // LEI / CIK
    context.dimensions,            // explicit + typed dimensional breakdowns
  );
}

// Standard xBRL-JSON (Open Information Model) export:
const json = toXbrlJson(report);
```

## What it handles

- **Instance documents**: contexts (instant / duration / forever periods,
  entity identifiers, segment + scenario dimensions — explicit and typed
  members), units including `divide` (EUR/share) and multi-measure products,
  item and tuple facts, `xsi:nil`, `decimals`/`precision` (including `INF`),
  footnotes via `footnoteLink`, schema/linkbase/role/arcrole references.
- **Inline XBRL 1.1**: `ix:header` references and resources, hidden facts,
  `ix:nonNumeric`, `ix:nonFraction`, `ix:fraction` (exact numerator /
  denominator), `scale`, `sign="-"`, `escape="true"` text blocks
  (including bodies in `ix:continuation` elements and nested tagged
  facts), `ix:exclude`, `continuedAt` chains, `ix:footnote` +
  `ix:relationship`, and per-target contexts/units for multi-target
  documents.
- **Transformation registry (ixt)**: `num-dot-decimal`, `num-comma-decimal`,
  `num-space-decimal`, `num-unit-decimal`, `zero-dash`, `fixed-zero/true/false`,
  `boolean-true/false`, and the common date transforms
  (`date-day-month-year`, `date-month-day-year`, …, including the
  Transformation Registry 5 `-en` language-suffixed names SEC filings use).
- **SEC transformation registry (ixt-sec)**: `numwordsen` ("one" → `1`),
  `duryear`/`durmonth`/`durweek`/`durday` (decimal counts → `xsd:duration`,
  e.g. `2.7` years → `P2Y8M12D`), `stateprovnameen` ("California" → `CA`),
  `exchnameen` ("The Nasdaq Stock Market LLC" → `NASDAQ`), and
  `entityfilercategoryen`, mapping to dei taxonomy enumeration values.
  Unknown transforms — and unknown inputs to known transforms — keep the
  raw text and record a diagnostic instead of crashing or guessing.
- **Exact decimals**: `Decimal` with BigInt coefficients — parse, add,
  subtract, compare, scale — canonical plain-notation strings, never
  exponential, never float.
- **Data-quality signals**: `report.diagnostics` for unknown context/unit
  references, duplicate ids, unparseable numerics; `report.duplicates()`
  groups facts by concept + context + unit and flags inconsistent values.
- **xBRL-JSON export** (`toXbrlJson`) following the XBRL International Open
  Information Model, with an exact-string option for numeric values.

## API

| Export | Purpose |
| --- | --- |
| `parseDocument(source)` | Auto-detect instance vs Inline XBRL and parse |
| `parseInstance(source)` | Parse an XBRL 2.1 instance document |
| `parseInlineXbrl(source)` | Parse an Inline XBRL XHTML filing |
| `Decimal`, `parseDecimal(text)` | Exact decimal arithmetic |
| `applyTransform(format, text)`, `hasTransform(format)` | ixt transformation registry |
| `toXbrlJson(report, options?)` | xBRL-JSON (OIM) export |
| `unitToString(unit)` | e.g. `"iso4217:EUR/xbrli:shares"` |
| `XbrlParseError` | Malformed XML, with line/column |

A `Report` exposes `facts`, `contexts`, `units`, `footnotes`, `schemaRefs`,
`diagnostics`, `namespaces`, plus `factsByConcept(name)`, `findFacts(fn)`,
`contextOf(fact)`, `unitOf(fact)`, `contextById(id)`, `unitById(id)` and
`duplicates()`. TypeScript declarations are included.

## Real-filing validation

Validated against Apple Inc. Form 10-Q for the quarterly period ended
2026-06-27 (SEC accession 0000320193-26-000020), comparing the Inline
XBRL primary document against the SEC's own extracted instance document
for the same filing: 860 facts, 161 contexts, 6 units, 222 distinct
concepts, 13 hidden and 2 nil facts, zero diagnostics in either form,
and all 860 fact values byte-identical between the two forms —
including the 27 escaped text-block facts, whose bodies live in
`ix:continuation` elements and nest other tagged facts. A reduced
excerpt of that filing is kept as a test fixture
(`test/fixtures/`, with provenance). Context dimensions are returned
in canonical order (segment before scenario, then dimension QName),
matching SEC extraction, so equivalent contexts compare equal across
documents.

## Scope

This is a parser, not a validator. It deliberately does **not** resolve the
taxonomy DTS (schemas and linkbases), run calculation-linkbase or formula
checks, or fetch anything over the network — you hand it a document string
and get facts back. Concept labels, presentation hierarchies and validation
belong to taxonomy-aware tools such as Arelle; this library is the embeddable
fact-extraction layer underneath JavaScript/TypeScript reporting code.

Honest limits: one real filing validated so far (US GAAP 10-Q via SEC
EDGAR); ESEF/IFRS and Companies House filings are covered by constructed
spec fixtures, not yet a real filing. The transform registries are the
subset that appears in practice — non-English date transforms, the SEC
`countrynameen` transform, and exchange/state names outside the dei
enumerations are reported as diagnostics with raw text kept, never
guessed. Multi-document Inline XBRL sets are parsed one document at a
time (facts carry their `target`, but cross-document continuation
chains are not joined). The whole document is held in memory.

## Development

```sh
npm test   # node:test suites, no install step needed (zero dependencies)
```

## License

MIT
