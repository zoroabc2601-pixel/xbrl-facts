// Minimal namespace-aware XML parser sufficient for XBRL instance documents
// and Inline XBRL (XHTML). Zero dependencies, no DOM required, so the same
// code runs in Node, browsers, Deno, Bun and workers.

export class XbrlParseError extends Error {
  constructor(message, index, source) {
    let line = 1;
    let column = 1;
    if (typeof index === 'number' && typeof source === 'string') {
      const upto = source.slice(0, index);
      line = upto.split('\n').length;
      column = index - upto.lastIndexOf('\n');
    }
    super(`${message} (line ${line}, column ${column})`);
    this.name = 'XbrlParseError';
    this.line = line;
    this.column = column;
  }
}

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  nbsp: '\u00a0', copy: '\u00a9', reg: '\u00ae', trade: '\u2122',
  mdash: '\u2014', ndash: '\u2013', hellip: '\u2026',
  lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d',
  euro: '\u20ac', pound: '\u00a3', yen: '\u00a5', cent: '\u00a2',
  deg: '\u00b0', plusmn: '\u00b1', times: '\u00d7', divide: '\u00f7',
  frac12: '\u00bd', frac14: '\u00bc', frac34: '\u00be',
  laquo: '\u00ab', raquo: '\u00bb', sect: '\u00a7', para: '\u00b6',
  middot: '\u00b7', bull: '\u2022', dagger: '\u2020', Dagger: '\u2021',
  permil: '\u2030', prime: '\u2032', Prime: '\u2033',
  minus: '\u2212', infin: '\u221e', ne: '\u2260', le: '\u2264', ge: '\u2265',
  alpha: '\u03b1', beta: '\u03b2', gamma: '\u03b3', Delta: '\u0394',
  eacute: '\u00e9', egrave: '\u00e8', agrave: '\u00e0', ccedil: '\u00e7',
  ouml: '\u00f6', uuml: '\u00fc', auml: '\u00e4', szlig: '\u00df',
  oslash: '\u00f8', aring: '\u00e5', aelig: '\u00e6', oelig: '\u0153',
};

// HTML void elements: in XHTML they are written self-closed, but real-world
// Inline XBRL occasionally leaves them open. Auto-close them when an
// ancestor closes instead of failing the whole filing.
const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

export function decodeEntities(text, index, source) {
  if (!text.includes('&')) return text;
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]+);/g, (whole, body) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      return String.fromCodePoint(parseInt(body.slice(2), 16));
    }
    if (body.startsWith('#')) {
      return String.fromCodePoint(parseInt(body.slice(1), 10));
    }
    const value = NAMED_ENTITIES[body];
    if (value === undefined) {
      throw new XbrlParseError(`Unknown entity &${body};`, index, source);
    }
    return value;
  });
}

function splitQName(qname) {
  const colon = qname.indexOf(':');
  if (colon === -1) return { prefix: null, local: qname };
  return { prefix: qname.slice(0, colon), local: qname.slice(colon + 1) };
}

export class XmlElement {
  constructor(qname, parent, nsScope) {
    const { prefix, local } = splitQName(qname);
    this.qname = qname;
    this.prefix = prefix;
    this.local = local;
    this.parent = parent;
    this.nsScope = nsScope; // Map prefix -> uri, includes '' for default ns
    this.ns = prefix ? (nsScope.get(prefix) ?? null) : (nsScope.get('') ?? null);
    this.attrs = new Map(); // qname -> { qname, prefix, local, ns, value }
    this.children = []; // XmlElement | { text: string }
  }

  attr(local, ns) {
    for (const a of this.attrs.values()) {
      if (a.local === local && (ns === undefined || a.ns === ns)) return a.value;
    }
    return null;
  }

  hasAttr(local, ns) {
    return this.attr(local, ns) !== null;
  }

  childElements() {
    return this.children.filter((c) => c instanceof XmlElement);
  }

  childrenNamed(local, ns) {
    return this.childElements().filter(
      (c) => c.local === local && (ns === undefined || c.ns === ns),
    );
  }

  firstChild(local, ns) {
    return this.childrenNamed(local, ns)[0] ?? null;
  }

  descendants(predicate, out = []) {
    for (const child of this.childElements()) {
      if (predicate(child)) out.push(child);
      child.descendants(predicate, out);
    }
    return out;
  }

  /** Resolve a QName attribute value (e.g. name="ifrs-full:Assets") in scope. */
  resolveQName(value) {
    if (!value) return null;
    const { prefix, local } = splitQName(value.trim());
    const ns = prefix ? (this.nsScope.get(prefix) ?? null) : (this.nsScope.get('') ?? null);
    return { qname: value.trim(), prefix, local, ns };
  }

  textContent(exclude) {
    let out = '';
    for (const child of this.children) {
      if (child instanceof XmlElement) {
        if (exclude && exclude(child)) continue;
        out += child.textContent(exclude);
      } else {
        out += child.text;
      }
    }
    return out;
  }
}

const NAME_START = /[A-Za-z_\u00c0-\uffff]/;
const NAME_CHAR = /[A-Za-z0-9_.\-\u00b7\u00c0-\uffff]/;

export function parseXml(source) {
  if (typeof source !== 'string') {
    throw new XbrlParseError('Input must be a string', 0, '');
  }
  const src = source.replace(/^\ufeff/, '');
  const len = src.length;
  let i = 0;
  let root = null;
  const stack = [];

  const fail = (message, at = i) => {
    throw new XbrlParseError(message, at, src);
  };

  const currentScope = () => (stack.length ? stack[stack.length - 1].nsScope : new Map([['xml', 'http://www.w3.org/XML/1998/namespace']]));

  function pushText(raw, at) {
    if (!stack.length) {
      if (raw.trim() !== '') fail('Text outside the root element', at);
      return;
    }
    const text = decodeEntities(raw, at, src);
    const parent = stack[stack.length - 1];
    const last = parent.children[parent.children.length - 1];
    if (last && !(last instanceof XmlElement)) last.text += text;
    else parent.children.push({ text });
  }

  while (i < len) {
    const lt = src.indexOf('<', i);
    if (lt === -1) {
      pushText(src.slice(i), i);
      i = len;
      break;
    }
    if (lt > i) pushText(src.slice(i, lt), i);
    i = lt;

    if (src.startsWith('<!--', i)) {
      const end = src.indexOf('-->', i + 4);
      if (end === -1) fail('Unterminated comment');
      i = end + 3;
      continue;
    }
    if (src.startsWith('<![CDATA[', i)) {
      const end = src.indexOf(']]>', i + 9);
      if (end === -1) fail('Unterminated CDATA section');
      const raw = src.slice(i + 9, end);
      if (!stack.length) fail('CDATA outside the root element');
      const parent = stack[stack.length - 1];
      const last = parent.children[parent.children.length - 1];
      if (last && !(last instanceof XmlElement)) last.text += raw;
      else parent.children.push({ text: raw });
      i = end + 3;
      continue;
    }
    if (src.startsWith('<?', i)) {
      const end = src.indexOf('?>', i + 2);
      if (end === -1) fail('Unterminated processing instruction');
      i = end + 2;
      continue;
    }
    if (src.startsWith('<!DOCTYPE', i) || src.startsWith('<!doctype', i)) {
      // Skip, honouring an internal subset in [ ... ].
      let j = i + 9;
      let depth = 0;
      while (j < len) {
        const ch = src[j];
        if (ch === '[') depth++;
        else if (ch === ']') depth--;
        else if (ch === '>' && depth === 0) break;
        j++;
      }
      if (j >= len) fail('Unterminated DOCTYPE');
      i = j + 1;
      continue;
    }
    if (src.startsWith('<!', i)) {
      fail('Unsupported markup declaration');
    }
    if (src.startsWith('</', i)) {
      const end = src.indexOf('>', i + 2);
      if (end === -1) fail('Unterminated closing tag');
      const qname = src.slice(i + 2, end).trim();
      // Auto-close intervening HTML void elements (lenient XHTML handling).
      while (
        stack.length &&
        stack[stack.length - 1].qname !== qname &&
        VOID_ELEMENTS.has(stack[stack.length - 1].local) &&
        stack.some((el) => el.qname === qname)
      ) {
        stack.pop();
      }
      if (!stack.length || stack[stack.length - 1].qname !== qname) {
        fail(`Mismatched closing tag </${qname}>`);
      }
      stack.pop();
      i = end + 1;
      continue;
    }

    // Opening tag.
    let j = i + 1;
    if (j >= len || !NAME_START.test(src[j])) fail('Invalid element name', j);
    const nameStart = j;
    while (j < len && (NAME_CHAR.test(src[j]) || src[j] === ':')) j++;
    const qname = src.slice(nameStart, j);

    const rawAttrs = [];
    let selfClosing = false;
    for (;;) {
      while (j < len && /\s/.test(src[j])) j++;
      if (j >= len) fail(`Unterminated tag <${qname}>`);
      if (src.startsWith('/>', j)) {
        selfClosing = true;
        j += 2;
        break;
      }
      if (src[j] === '>') {
        j++;
        break;
      }
      const attrStart = j;
      while (j < len && (NAME_CHAR.test(src[j]) || src[j] === ':')) j++;
      if (j === attrStart) fail(`Invalid attribute in <${qname}>`, j);
      const attrName = src.slice(attrStart, j);
      while (j < len && /\s/.test(src[j])) j++;
      let attrValue = '';
      if (src[j] === '=') {
        j++;
        while (j < len && /\s/.test(src[j])) j++;
        const quote = src[j];
        if (quote !== '"' && quote !== "'") fail('Attribute value must be quoted', j);
        const valueStart = ++j;
        const valueEnd = src.indexOf(quote, j);
        if (valueEnd === -1) fail('Unterminated attribute value', valueStart);
        attrValue = decodeEntities(src.slice(valueStart, valueEnd), valueStart, src);
        j = valueEnd + 1;
      }
      rawAttrs.push([attrName, attrValue]);
    }

    const scope = new Map(currentScope());
    for (const [name, value] of rawAttrs) {
      if (name === 'xmlns') scope.set('', value);
      else if (name.startsWith('xmlns:')) scope.set(name.slice(6), value);
    }
    const parent = stack.length ? stack[stack.length - 1] : null;
    const element = new XmlElement(qname, parent, scope);
    for (const [name, value] of rawAttrs) {
      if (name === 'xmlns' || name.startsWith('xmlns:')) continue;
      const { prefix, local } = splitQName(name);
      element.attrs.set(name, {
        qname: name,
        prefix,
        local,
        ns: prefix ? (scope.get(prefix) ?? null) : null,
        value,
      });
    }
    if (parent) parent.children.push(element);
    else {
      if (root) fail('Multiple root elements');
      root = element;
    }
    if (!selfClosing) stack.push(element);
    i = j;
  }

  // Tolerate unclosed void elements at end of document.
  while (stack.length && VOID_ELEMENTS.has(stack[stack.length - 1].local)) stack.pop();
  if (stack.length) {
    fail(`Unclosed element <${stack[stack.length - 1].qname}>`, len);
  }
  if (!root) fail('No root element', 0);
  return root;
}

/**
 * Serialize an element's inner XML (for Inline XBRL escape="true" facts).
 *
 * `options.drop(node)` removes an element and its content (ix:exclude);
 * `options.unwrap(node)` replaces an element with its serialized children
 * (nested ix facts and continuations inside an escaped text block, which
 * the SEC's extracted instance likewise reduces to their content).
 * Empty non-void elements serialize as `<td></td>`, matching SEC
 * extraction; HTML void elements stay self-closed (`<br/>`).
 */
export function innerXml(element, options = {}) {
  const escapeText = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const escapeAttr = (t) => escapeText(t).replace(/"/g, '&quot;');
  const render = (node) => {
    if (!(node instanceof XmlElement)) return escapeText(node.text);
    if (options.drop && options.drop(node)) return '';
    if (options.unwrap && options.unwrap(node)) return node.children.map(render).join('');
    const attrs = [...node.attrs.values()]
      .map((a) => ` ${a.qname}="${escapeAttr(a.value)}"`)
      .join('');
    if (!node.children.length && !node.prefix && VOID_ELEMENTS.has(node.local)) {
      return `<${node.qname}${attrs}/>`;
    }
    return `<${node.qname}${attrs}>${node.children.map(render).join('')}</${node.qname}>`;
  };
  return element.children.map(render).join('');
}
