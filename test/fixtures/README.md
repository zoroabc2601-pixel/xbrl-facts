# Real-filing fixtures

Reduced excerpts of a real SEC filing, used by `test/real-filing.test.js`.
Element markup is verbatim from the source documents; the surrounding
document structure is trimmed to the contexts, units and facts the tests
exercise. The full documents are not vendored.

## Source

Apple Inc. Form 10-Q for the quarterly period ended 2026-06-27, filed
2026-07-31, SEC accession number 0000320193-26-000020, retrieved
2026-12-17 from SEC EDGAR:

- Inline XBRL primary document `aapl-20260627.htm` (1,018,320 bytes,
  sha256 `768c5287d51149257933f526b108c127b720a18a9e6a40557e443a09dc72b4d1`):
  https://www.sec.gov/Archives/edgar/data/320193/000032019326000020/aapl-20260627.htm
  → excerpted as `aapl-10q-20260627-excerpt.htm` (23 facts, 14 contexts,
  4 units).
- SEC-extracted instance document `aapl-20260627_htm.xml` (962,405 bytes,
  sha256 `28f986bb243c8fdd445560d381df4b57912ca290b03b8451ecd518e63cdb5d2b`):
  https://www.sec.gov/Archives/edgar/data/320193/000032019326000020/aapl-20260627_htm.xml
  → excerpted as `aapl-10q-20260627-instance-excerpt.xml` (4 facts,
  4 contexts, 4 units).

SEC filings are public disclosure documents; the excerpt is a small
fraction kept solely as a parser test fixture.

## Full-document validation (2026-12-17)

Parsing both full documents and comparing fact by fact (by fact id)
against each other — the extracted instance is the SEC's own rendering
of the same Inline XBRL — gives: 860 facts, 161 contexts, 6 units,
222 distinct concepts, 13 hidden facts, 2 nil facts, 760 numeric facts,
0 diagnostics in either form, all 161 contexts identical, and all 860
fact values byte-identical between the two forms, including the 27
escaped text-block facts. Before the 0.2.0 fixes the Inline form had
22 diagnostics and 42 differing fact values (truncated text blocks,
unsupported `ixt-sec` transforms, unprefixed unit measures).
