# Changelog

## 0.2.0 — 2026-12-17

Validated against a real SEC filing: Apple Inc. Form 10-Q for the
quarterly period ended 2026-06-27 (accession 0000320193-26-000020).
All 860 fact values and 161 contexts now match the SEC's extracted
instance document byte-for-byte, with zero diagnostics in either form
(before: 22 diagnostics, 42 differing values). A reduced excerpt is
kept as a test fixture; see `test/fixtures/README.md`.

- Escaped text blocks (`escape="true"`) now follow `continuedAt`
  chains — real filings put only the heading in the fact element and
  the body in continuations — drop `ix:exclude`, and unwrap nested
  Inline XBRL elements (tagged numbers, other facts' continuations)
  to their content, matching SEC extraction. Empty non-void elements
  serialize expanded (`<td></td>`), void elements self-closed.
- SEC transformation registry (`ixt-sec`) support: `numwordsen`,
  `duryear`/`durmonth`/`durweek`/`durday` (exact decimal-to-duration
  cascade, e.g. `2.7` years → `P2Y8M12D`), `stateprovnameen`,
  `exchnameen`, and `entityfilercategoryen`, mapping to dei taxonomy
  enumeration values; unknown input still throws and keeps raw text.
- Transformation Registry 5 language suffix: `ixt:date-monthname-day-year-en`
  and other `-en` date transforms resolve to the English transforms.
- Context dimensions are returned in canonical order (segment before
  scenario, then dimension QName), so equivalent contexts from
  different documents compare equal.
- `unitToString` renders conventional prefixes for unprefixed measures
  in extracted instance documents (`shares` → `xbrli:shares`).

## 0.1.0 — 2026-12-17

Initial release.

- XBRL 2.1 instance document parsing: contexts (instant/duration/forever,
  segment/scenario explicit and typed dimensions), units (including divide),
  item and tuple facts, nil facts, decimals/precision, footnotes.
- Inline XBRL 1.1 parsing: header references/resources, hidden facts,
  nonNumeric/nonFraction/fraction, scale/sign, escaped text, ix:exclude,
  continuedAt chains, footnote relationships, multi-target document sets.
- Inline XBRL transformation registry subset (numeric, zero-dash, fixed,
  boolean and date transforms).
- Exact BigInt-backed Decimal values; no floating point in fact values.
- Diagnostics for unknown references and duplicate detection.
- xBRL-JSON (Open Information Model) export.
- Zero dependencies; Node >= 18, browsers, Deno, Bun, workers.
