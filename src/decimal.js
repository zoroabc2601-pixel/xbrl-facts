// Exact decimal arithmetic on BigInt coefficients. Financial facts must
// never pass through binary floating point: 0.1 + 0.2 style error in a
// reported revenue figure is a correctness bug, not a rounding choice.

export class Decimal {
  /** value = coefficient * 10^exponent */
  constructor(coefficient, exponent = 0) {
    this.coefficient = BigInt(coefficient);
    this.exponent = exponent;
    // Normalize: strip trailing zeros from the coefficient.
    if (this.coefficient === 0n) {
      this.exponent = 0;
    } else {
      while (this.coefficient % 10n === 0n) {
        this.coefficient /= 10n;
        this.exponent++;
      }
    }
    Object.freeze(this);
  }

  static parse(text) {
    if (typeof text !== 'string') throw new TypeError('Decimal.parse expects a string');
    const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text.trim());
    if (!match || (match[2] === '' && !match[3])) {
      throw new SyntaxError(`Invalid decimal value: ${JSON.stringify(text)}`);
    }
    const [, sign, intPart, fracPart = '', expPart] = match;
    const digits = (intPart + fracPart).replace(/^0+(?=\d)/, '');
    let coefficient = BigInt(digits || '0');
    if (sign === '-') coefficient = -coefficient;
    const exponent = (expPart ? parseInt(expPart, 10) : 0) - fracPart.length;
    return new Decimal(coefficient, exponent);
  }

  static from(value) {
    if (value instanceof Decimal) return value;
    if (typeof value === 'bigint') return new Decimal(value, 0);
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new RangeError('Cannot convert non-finite number to Decimal');
      return Decimal.parse(String(value));
    }
    return Decimal.parse(String(value));
  }

  get isZero() {
    return this.coefficient === 0n;
  }

  get sign() {
    return this.coefficient > 0n ? 1 : this.coefficient < 0n ? -1 : 0;
  }

  negate() {
    return new Decimal(-this.coefficient, this.exponent);
  }

  abs() {
    return new Decimal(this.coefficient < 0n ? -this.coefficient : this.coefficient, this.exponent);
  }

  /** Multiply by 10^power (Inline XBRL scale attribute). */
  scaleBy(power) {
    return new Decimal(this.coefficient, this.exponent + power);
  }

  add(other) {
    const o = Decimal.from(other);
    const exponent = Math.min(this.exponent, o.exponent);
    const a = this.coefficient * 10n ** BigInt(this.exponent - exponent);
    const b = o.coefficient * 10n ** BigInt(o.exponent - exponent);
    return new Decimal(a + b, exponent);
  }

  subtract(other) {
    return this.add(Decimal.from(other).negate());
  }

  compare(other) {
    const diff = this.subtract(other);
    return diff.sign;
  }

  equals(other) {
    const o = Decimal.from(other);
    return this.coefficient === o.coefficient && this.exponent === o.exponent;
  }

  /** Canonical plain-notation string, never exponential. */
  toString() {
    if (this.coefficient === 0n) return '0';
    const negative = this.coefficient < 0n;
    const digits = (negative ? -this.coefficient : this.coefficient).toString();
    let body;
    if (this.exponent >= 0) {
      body = digits + '0'.repeat(this.exponent);
    } else {
      const point = digits.length + this.exponent;
      if (point > 0) body = `${digits.slice(0, point)}.${digits.slice(point)}`;
      else body = `0.${'0'.repeat(-point)}${digits}`;
    }
    return negative ? `-${body}` : body;
  }

  /** Lossy conversion for charting etc. Exact value stays in toString(). */
  toNumber() {
    return Number(this.toString());
  }

  toJSON() {
    return this.toString();
  }
}

export function parseDecimal(text) {
  return Decimal.parse(text);
}
