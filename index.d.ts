export interface QNameRef {
  qname: string;
  prefix: string | null;
  local: string;
  ns: string | null;
}

export type Period =
  | { type: 'instant'; instant: string }
  | { type: 'duration'; start: string | null; end: string | null }
  | { type: 'forever' };

export interface Dimension {
  location: 'segment' | 'scenario';
  dimension: QNameRef | null;
  member:
    | ({ type: 'explicit' } & QNameRef)
    | { type: 'typed'; qname: string | null; ns: string | null; local: string | null; value: string }
    | { type: 'segment-element'; qname: string; ns: string | null; local: string; value: string };
}

export interface XbrlContext {
  id: string;
  target: string | null;
  entity: { scheme: string | null; identifier: string } | null;
  period: Period | null;
  dimensions: Dimension[];
}

export interface XbrlUnit {
  id: string;
  target: string | null;
  measures: QNameRef[];
  divide: { numerator: QNameRef[]; denominator: QNameRef[] } | null;
}

export interface Fact {
  concept: QNameRef;
  contextRef: string | null;
  unitRef: string | null;
  decimals: number | 'INF' | null;
  precision: number | 'INF' | null;
  nil: boolean;
  id: string | null;
  lang: string | null;
  /** Canonical lexical value, or null when nil. */
  value: string | null;
  /** Exact decimal value (scale and sign applied), or null for text facts. */
  numeric: Decimal | null;
  fraction: { numerator: Decimal; denominator: Decimal } | null;
  scale: number;
  sign: 1 | -1;
  format: string | null;
  hidden: boolean;
  target: string | null;
  footnotes: string[];
  children: Fact[] | null;
  order: number;
}

export interface Diagnostic {
  code: string;
  message: string;
  factId?: string | null;
}

export class Report {
  kind: 'instance' | 'inline';
  schemaRefs: (string | null)[];
  linkbaseRefs: { href: string | null; role: string | null; arcrole: string | null }[];
  roleRefs: { href: string | null; roleURI: string | null }[];
  arcroleRefs: { href: string | null; arcroleURI: string | null }[];
  contexts: Map<string, XbrlContext>;
  units: Map<string, XbrlUnit>;
  facts: Fact[];
  footnotes: Map<string, { id: string; text: string; lang: string | null }>;
  diagnostics: Diagnostic[];
  namespaces: Record<string, string>;
  contextById(id: string, target?: string | null): XbrlContext | null;
  unitById(id: string, target?: string | null): XbrlUnit | null;
  contextOf(fact: Fact): XbrlContext | null;
  unitOf(fact: Fact): XbrlUnit | null;
  factsByConcept(name: string): Fact[];
  findFacts(predicate: (fact: Fact) => boolean): Fact[];
  duplicates(): { facts: Fact[]; consistent: boolean }[];
  validateReferences(): Diagnostic[];
}

export class Decimal {
  constructor(coefficient: bigint, exponent?: number);
  readonly coefficient: bigint;
  readonly exponent: number;
  static parse(text: string): Decimal;
  static from(value: Decimal | bigint | number | string): Decimal;
  readonly isZero: boolean;
  readonly sign: -1 | 0 | 1;
  negate(): Decimal;
  abs(): Decimal;
  scaleBy(power: number): Decimal;
  add(other: Decimal | bigint | number | string): Decimal;
  subtract(other: Decimal | bigint | number | string): Decimal;
  compare(other: Decimal | bigint | number | string): number;
  equals(other: Decimal | bigint | number | string): boolean;
  toString(): string;
  toNumber(): number;
  toJSON(): string;
}

export function parseDecimal(text: string): Decimal;
export function parseInstance(source: string): Report;
export function parseInlineXbrl(source: string): Report;
export function parseDocument(source: string): Report;
export function unitToString(unit: XbrlUnit | null): string | null;
export function applyTransform(format: string, text: string): string;
export function hasTransform(format: string): boolean;
export const SUPPORTED_TRANSFORMS: readonly string[];
export const NS: {
  xbrli: string;
  link: string;
  xlink: string;
  xsi: string;
  ix: string;
  xbrldi: string;
  iso4217: string;
};
export function toXbrlJson(
  report: Report,
  options?: { numericAsString?: boolean },
): {
  documentInfo: {
    documentType: string;
    features: Record<string, boolean>;
    namespaces: Record<string, string>;
    taxonomy: string[];
  };
  facts: Record<
    string,
    {
      value: string | number | null;
      decimals?: number | 'INF';
      id?: string;
      dimensions: Record<string, string>;
    }
  >;
};

export class XbrlParseError extends Error {
  line: number;
  column: number;
}
