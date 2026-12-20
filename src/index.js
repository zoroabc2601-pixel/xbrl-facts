/**
 * xbrl-facts — parse XBRL 2.1 instance documents and Inline XBRL (iXBRL)
 * filings into typed facts with resolved contexts, units and dimensions,
 * and exact decimal values. Zero dependencies; runs in Node, browsers,
 * Deno, Bun and workers.
 */

import { parseInlineXbrl } from './inline.js';
import { parseInstance } from './instance.js';
import { NS } from './model.js';

export { Decimal, parseDecimal } from './decimal.js';
export { parseInlineXbrl } from './inline.js';
export { parseInstance } from './instance.js';
export { NS, Report, unitToString } from './model.js';
export { toXbrlJson } from './oim.js';
export { SUPPORTED_TRANSFORMS, applyTransform, hasTransform } from './transforms.js';
export { XbrlParseError } from './xml.js';

/**
 * Parse either format, detected from the document itself: an
 * <xbrli:xbrl> root is an instance document; anything declaring the
 * Inline XBRL namespace is treated as iXBRL.
 */
export function parseDocument(source) {
  if (typeof source !== 'string') throw new TypeError('parseDocument expects a string');
  if (source.includes(NS.ix) || /<ix:(header|nonNumeric|nonFraction|fraction)[\s>]/.test(source)) {
    return parseInlineXbrl(source);
  }
  return parseInstance(source);
}
