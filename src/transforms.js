// Inline XBRL transformation registry (ixt) subset, plus the SEC's own
// registry (ixt-sec, http://www.sec.gov/inlineXBRL/transformation/2015-08-31):
// the transforms that appear in SEC and ESEF filings in practice. Each maps
// the human-readable text in the document to the canonical lexical form of
// the fact value. Transforms are keyed by local name, so the prefix a
// filing uses does not matter. Unknown input throws; callers keep the raw
// text and record a diagnostic rather than guessing a value.

const MONTHS = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3,
  april: 4, apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7,
  august: 8, aug: 8, september: 9, sep: 9, sept: 9, october: 10, oct: 10,
  november: 11, nov: 11, december: 12, dec: 12,
};

const pad = (n, width = 2) => String(n).padStart(width, '0');

function cleanNumeric(text) {
  return text
    .trim()
    .replace(/[\u00a0\u2009\u202f]/g, ' ')
    .replace(/^\((.*)\)$/, '-$1'); // accounting parentheses = negative
}

function numDotDecimal(text) {
  // 1,234.56 / 1 234.56 / -1,234.56
  const cleaned = cleanNumeric(text).replace(/[,\s']/g, '');
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(cleaned)) {
    throw new SyntaxError(`num-dot-decimal cannot parse ${JSON.stringify(text)}`);
  }
  return cleaned;
}

function numCommaDecimal(text) {
  // 1.234,56 / 1 234,56
  const cleaned = cleanNumeric(text).replace(/[\s'.]/g, '').replace(',', '.');
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(cleaned)) {
    throw new SyntaxError(`num-comma-decimal cannot parse ${JSON.stringify(text)}`);
  }
  return cleaned;
}

function numSpaceDecimal(text) {
  // 1 234,56 or 1 234.56 — space is the thousands separator.
  const cleaned = cleanNumeric(text).replace(/\s/g, '');
  return cleaned.includes(',') && !cleaned.includes('.')
    ? numCommaDecimal(cleaned)
    : numDotDecimal(cleaned);
}

function numUnitDecimal(text) {
  // 12.34 USD / $12.34 / 12.34 per share — extract the numeric part.
  const match = /[+-]?\(?\d[\d,\s']*(?:\.\d+)?\)?/.exec(cleanNumeric(text));
  if (!match) throw new SyntaxError(`num-unit-decimal cannot parse ${JSON.stringify(text)}`);
  return numDotDecimal(match[0]);
}

function parseDateParts(text) {
  const cleaned = text.trim().replace(/,/g, ' ').replace(/\s+/g, ' ');
  let match;
  // 31 December 2026 / 31 Dec 2026
  if ((match = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(cleaned))) {
    return { day: +match[1], month: MONTHS[match[2].toLowerCase()], year: +match[3] };
  }
  // December 31 2026
  if ((match = /^([A-Za-z]+) (\d{1,2}) (\d{4})$/.exec(cleaned))) {
    return { day: +match[2], month: MONTHS[match[1].toLowerCase()], year: +match[3] };
  }
  // 2026 December 31
  if ((match = /^(\d{4}) ([A-Za-z]+) (\d{1,2})$/.exec(cleaned))) {
    return { day: +match[3], month: MONTHS[match[2].toLowerCase()], year: +match[1] };
  }
  // 31 December
  if ((match = /^(\d{1,2}) ([A-Za-z]+)$/.exec(cleaned))) {
    return { day: +match[1], month: MONTHS[match[2].toLowerCase()] };
  }
  // December 31
  if ((match = /^([A-Za-z]+) (\d{1,2})$/.exec(cleaned))) {
    return { day: +match[2], month: MONTHS[match[1].toLowerCase()] };
  }
  // December 2026
  if ((match = /^([A-Za-z]+) (\d{4})$/.exec(cleaned))) {
    return { month: MONTHS[match[1].toLowerCase()], year: +match[2] };
  }
  // 2026 December
  if ((match = /^(\d{4}) ([A-Za-z]+)$/.exec(cleaned))) {
    return { month: MONTHS[match[2].toLowerCase()], year: +match[1] };
  }
  // ISO forms pass through.
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    const [year, month, day] = cleaned.split('-').map(Number);
    return { day, month, year };
  }
  if (/^\d{4}-\d{2}$/.test(cleaned)) {
    const [year, month] = cleaned.split('-').map(Number);
    return { month, year };
  }
  throw new SyntaxError(`Cannot parse date ${JSON.stringify(text)}`);
}

function dateTransform(text, shape) {
  const parts = parseDateParts(text);
  if (parts.month === undefined || parts.month < 1 || parts.month > 12) {
    throw new SyntaxError(`Cannot parse date ${JSON.stringify(text)}`);
  }
  switch (shape) {
    case 'full':
      if (!parts.year || !parts.day) throw new SyntaxError(`Expected full date: ${JSON.stringify(text)}`);
      return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
    case 'month-day':
      if (!parts.day) throw new SyntaxError(`Expected month and day: ${JSON.stringify(text)}`);
      return `--${pad(parts.month)}-${pad(parts.day)}`;
    case 'year-month':
      if (!parts.year) throw new SyntaxError(`Expected year and month: ${JSON.stringify(text)}`);
      return `${parts.year}-${pad(parts.month)}`;
    default:
      throw new Error(`Unknown date shape ${shape}`);
  }
}

// --- SEC transformation registry (ixt-sec) -------------------------------
// Validated against Apple Inc. Form 10-Q for the quarterly period ended
// 2026-06-27 (SEC accession 0000320193-26-000020): every ixt-sec fact in
// that filing transforms to exactly the value in the SEC's extracted
// instance document. Enumeration outputs (exchange codes, filer
// categories, state/province codes) follow the dei taxonomy.

const NUMBER_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
};
const NUMBER_SCALES = { thousand: 3, million: 6, billion: 9, trillion: 12 };

/** ixt-sec:numwordsen — "one" -> "1", "twenty-one" -> "21". */
function numWordsEn(text) {
  const cleaned = text.trim().toLowerCase().replace(/[\u00a0\s]+/g, ' ');
  if (/^[+-]?\d+$/.test(cleaned)) return cleaned.replace(/^\+/, '');
  const words = cleaned.replace(/-/g, ' ').split(' ').filter((w) => w && w !== 'and');
  let sign = 1n;
  if (words[0] === 'negative' || words[0] === 'minus') { sign = -1n; words.shift(); }
  if (!words.length) throw new SyntaxError(`numwordsen cannot parse ${JSON.stringify(text)}`);
  let total = 0n;
  let current = 0n;
  let lastScale = -1;
  for (const word of words) {
    if (word in NUMBER_WORDS) {
      current += BigInt(NUMBER_WORDS[word]);
    } else if (word === 'hundred') {
      if (current === 0n) current = 1n;
      current *= 100n;
    } else if (word in NUMBER_SCALES) {
      const scale = NUMBER_SCALES[word];
      if (scale <= lastScale) {
        throw new SyntaxError(`numwordsen cannot parse ${JSON.stringify(text)}`);
      }
      lastScale = scale;
      total += (current === 0n ? 1n : current) * 10n ** BigInt(scale);
      current = 0n;
    } else {
      throw new SyntaxError(`numwordsen cannot parse ${JSON.stringify(text)}`);
    }
  }
  return (sign * (total + current)).toString();
}

/**
 * ixt-sec duration transforms: a decimal count of years / months / weeks /
 * days becomes an xsd:duration. Fractions cascade with 1 year = 12 months,
 * 1 month = 30 days, 1 week = 7 days (weeks are not valid in xsd:duration,
 * so durweek emits days): duryear "2.7" -> "P2Y8M12D", durmonth "12" ->
 * "P12M", duryear "16" -> "P16Y". Exact BigInt arithmetic; no float.
 */
function durationTransform(unit) {
  // [xsd designator, factor to next-smaller unit, isTimePart]
  const chains = {
    year: [['Y', 12n, false], ['M', 30n, false], ['D', 24n, false],
      ['H', 60n, true], ['M', 60n, true], ['S', null, true]],
    month: [['M', 30n, false], ['D', 24n, false],
      ['H', 60n, true], ['M', 60n, true], ['S', null, true]],
    week: [['D', 24n, false], ['H', 60n, true], ['M', 60n, true], ['S', null, true]],
    day: [['D', 24n, false], ['H', 60n, true], ['M', 60n, true], ['S', null, true]],
  };
  return (text) => {
    const cleaned = text.trim().replace(/[\u00a0\s,]/g, '');
    const match = /^([+-]?)(\d*)(?:\.(\d+))?$/.exec(cleaned);
    if (!match || (match[2] === '' && !match[3])) {
      throw new SyntaxError(`dur${unit} cannot parse ${JSON.stringify(text)}`);
    }
    const fracDigits = match[3] ?? '';
    // Exact value numerator / 10^fracDigits.length, in `unit`s (days for week).
    let numerator = BigInt((match[2] || '0') + fracDigits);
    if (unit === 'week') numerator *= 7n;
    const denominator = 10n ** BigInt(fracDigits.length);
    const parts = []; // { text, isTime }
    for (const [designator, factor, isTime] of chains[unit]) {
      if (factor === null) {
        if (numerator !== 0n) {
          const whole = numerator / denominator;
          const rem = numerator % denominator;
          const frac = rem === 0n ? ''
            : `.${rem.toString().padStart(fracDigits.length, '0').replace(/0+$/, '')}`;
          parts.push({ text: `${whole}${frac}S`, isTime });
        }
        break;
      }
      const whole = numerator / denominator;
      if (whole !== 0n) parts.push({ text: `${whole}${designator}`, isTime });
      numerator = (numerator % denominator) * factor;
      if (numerator === 0n) break;
    }
    if (!parts.length) return 'P0D';
    const date = parts.filter((p) => !p.isTime).map((p) => p.text).join('');
    const time = parts.filter((p) => p.isTime).map((p) => p.text).join('');
    return `${match[1] === '-' ? '-' : ''}P${date}${time ? `T${time}` : ''}`;
  };
}

const normalizeKey = (text) => text.trim().toLowerCase()
  .replace(/[\u00a0\s]+/g, ' ').replace(/[.,]/g, '');

// dei stateOrProvinceItemType: US states + DC + Canadian provinces/territories.
const STATE_PROVINCE_CODES = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA',
  colorado: 'CO', connecticut: 'CT', delaware: 'DE', 'district of columbia': 'DC',
  florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL',
  indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA',
  maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI',
  minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT',
  nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ',
  'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC',
  'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR',
  pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
  'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT',
  vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV',
  wisconsin: 'WI', wyoming: 'WY',
  alberta: 'AB', 'british columbia': 'BC', manitoba: 'MB', 'new brunswick': 'NB',
  'newfoundland and labrador': 'NL', newfoundland: 'NL', 'nova scotia': 'NS',
  ontario: 'ON', 'northwest territories': 'NT', nunavut: 'NU',
  'prince edward island': 'PE', quebec: 'QC', 'québec': 'QC',
  saskatchewan: 'SK', yukon: 'YT',
};

/** ixt-sec:stateprovnameen — "California" -> "CA". Codes pass through. */
function stateProvNameEn(text) {
  const key = normalizeKey(text);
  if (key in STATE_PROVINCE_CODES) return STATE_PROVINCE_CODES[key];
  const code = key.toUpperCase();
  if (Object.values(STATE_PROVINCE_CODES).includes(code)) return code;
  throw new SyntaxError(`stateprovnameen cannot parse ${JSON.stringify(text)}`);
}

// dei edgarExchangeCodeItemType values, keyed by the display names filings use.
const EXCHANGE_CODES = {
  none: 'NONE',
  'new york stock exchange': 'NYSE', nyse: 'NYSE',
  'the nasdaq stock market': 'NASDAQ', 'nasdaq stock market': 'NASDAQ',
  nasdaq: 'NASDAQ',
  'chicago stock exchange': 'CHX', 'nyse chicago': 'CHX', chx: 'CHX',
  'box exchange': 'BOX', box: 'BOX',
  'nasdaq bx': 'BX', bx: 'BX',
  'cboe c2 exchange': 'C2', 'c2 options exchange': 'C2', c2: 'C2',
  'cboe exchange': 'CBOE', 'chicago board options exchange': 'CBOE', cboe: 'CBOE',
  'cboe byx exchange': 'CboeBYX', 'cboe byx': 'CboeBYX',
  'cboe bzx exchange': 'CboeBZX', 'cboe bzx': 'CboeBZX',
  'cboe edga exchange': 'CboeEDGA', 'cboe edga': 'CboeEDGA',
  'cboe edgx exchange': 'CboeEDGX', 'cboe edgx': 'CboeEDGX',
  'nasdaq gemx': 'GEMX', gemx: 'GEMX',
  'investors exchange': 'IEX', iex: 'IEX',
  'nasdaq ise': 'ISE', ise: 'ISE',
  'miax options exchange': 'MIAX', miax: 'MIAX',
  'nasdaq mrx': 'MRX', mrx: 'MRX',
  'nyse american': 'NYSEAMER', 'nyse american exchange': 'NYSEAMER',
  'nyse arca': 'NYSEArca', 'nyse arca exchange': 'NYSEArca',
  'nyse national': 'NYSENAT', 'nyse national exchange': 'NYSENAT',
  'miax pearl': 'PEARL', 'miax pearl exchange': 'PEARL', pearl: 'PEARL',
  'nasdaq phlx': 'Phlx', phlx: 'Phlx',
};

/** ixt-sec:exchnameen — "The Nasdaq Stock Market LLC" -> "NASDAQ". */
function exchNameEn(text) {
  const key = normalizeKey(text).replace(/\s+(llc|inc|ltd|lp)$/, '');
  if (key in EXCHANGE_CODES) return EXCHANGE_CODES[key];
  const code = Object.values(EXCHANGE_CODES)
    .find((v) => v.toLowerCase() === key.replace(/\s/g, ''));
  if (code) return code;
  throw new SyntaxError(`exchnameen cannot parse ${JSON.stringify(text)}`);
}

// dei filerCategoryItemType values.
const FILER_CATEGORIES = {
  'large accelerated filer': 'Large Accelerated Filer',
  'accelerated filer': 'Accelerated Filer',
  'non-accelerated filer': 'Non-accelerated Filer',
  'nonaccelerated filer': 'Non-accelerated Filer',
  'non accelerated filer': 'Non-accelerated Filer',
};

/** ixt-sec:entityfilercategoryen — "Large accelerated filer" -> canonical case. */
function entityFilerCategoryEn(text) {
  const key = normalizeKey(text);
  if (key in FILER_CATEGORIES) return FILER_CATEGORIES[key];
  throw new SyntaxError(`entityfilercategoryen cannot parse ${JSON.stringify(text)}`);
}

const TRANSFORMS = {
  'num-dot-decimal': numDotDecimal,
  'num-comma-decimal': numCommaDecimal,
  'num-space-decimal': numSpaceDecimal,
  'num-unit-decimal': numUnitDecimal,
  'zero-dash': () => '0',
  zerodash: () => '0',
  'fixed-zero': () => '0',
  'fixed-true': () => 'true',
  'fixed-false': () => 'false',
  'boolean-true': () => 'true',
  'boolean-false': () => 'false',
  'date-day-month-year': (t) => dateTransform(t, 'full'),
  'date-month-day-year': (t) => dateTransform(t, 'full'),
  'date-year-month-day': (t) => dateTransform(t, 'full'),
  'date-day-month': (t) => dateTransform(t, 'month-day'),
  'date-month-day': (t) => dateTransform(t, 'month-day'),
  'date-month-year': (t) => dateTransform(t, 'year-month'),
  'date-year-month': (t) => dateTransform(t, 'year-month'),
  'date-monthname-day-year': (t) => dateTransform(t, 'full'),
  'date-day-monthname-year': (t) => dateTransform(t, 'full'),
  'date-monthname-year': (t) => dateTransform(t, 'year-month'),
  nocontent: () => '',
  'no-content': () => '',
  // SEC registry (ixt-sec).
  numwordsen: numWordsEn,
  duryear: durationTransform('year'),
  durmonth: durationTransform('month'),
  durweek: durationTransform('week'),
  durday: durationTransform('day'),
  stateprovnameen: stateProvNameEn,
  exchnameen: exchNameEn,
  entityfilercategoryen: entityFilerCategoryEn,
};

export function normalizeTransformName(format) {
  if (!format) return null;
  const local = format.includes(':') ? format.slice(format.indexOf(':') + 1) : format;
  const name = local.trim().toLowerCase();
  if (name in TRANSFORMS) return name;
  // Transformation Registry 5 names carry a language suffix, e.g.
  // ixt:date-monthname-day-year-en in SEC filings; the English date
  // transforms above already parse English month names. Other languages
  // stay unknown (diagnostic, raw text kept) rather than mis-parsing.
  const withoutLanguage = name.replace(/-en$/, '');
  return withoutLanguage in TRANSFORMS ? withoutLanguage : name;
}

export function hasTransform(format) {
  return normalizeTransformName(format) in TRANSFORMS;
}

/**
 * Apply an Inline XBRL format transform, e.g. applyTransform('ixt:num-dot-decimal', '1,234.56').
 * Throws SyntaxError for unknown transforms or unparseable input.
 */
export function applyTransform(format, text) {
  const name = normalizeTransformName(format);
  const fn = TRANSFORMS[name];
  if (!fn) throw new SyntaxError(`Unknown Inline XBRL transform: ${format}`);
  return fn(text);
}

export const SUPPORTED_TRANSFORMS = Object.freeze(Object.keys(TRANSFORMS).sort());
