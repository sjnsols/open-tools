// A small reader for the XML inside Excel files. It gives plain objects, never page elements, so nothing
// in a file can become part of the page, and it goes through the text once, whatever the file holds.

/**
 * @typedef {{
 *   name: string, attributes: Map<string, string>, children: Node[], parent: Node | null, text: string,
 * }} Node An element, named without its prefix ("x:row" is "row"). `text` is its own text only.
 */

/** @type {Record<string, string>} */
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** @param {string} text */
const unescape = (text) =>
  text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos);/gi, (whole, code) => {
    if (code[0] !== '#') return NAMED[code.toLowerCase()];
    const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });

/** @param {string} name */
const withoutPrefix = (name) => name.slice(name.indexOf(':') + 1);

/**
 * @param {string} text
 * @param {string} mark
 * @param {number} from
 */
function find(text, mark, from) {
  const at = text.indexOf(mark, from);
  if (at === -1) throw new Error('bad-xml');
  return at;
}

/**
 * Where a tag ends: the first ">" outside quotes.
 * @param {string} text
 * @param {number} from
 */
function tagEnd(text, from) {
  for (let at = from; at < text.length; at += 1) {
    if (text[at] === '>') return at;
    if (text[at] === '"' || text[at] === "'") at = find(text, text[at], at + 1);
  }
  throw new Error('bad-xml');
}

/**
 * @param {string} tag what is between "<" and ">", without a closing "/"
 * @param {Node} parent
 * @returns {Node}
 */
function readTag(tag, parent) {
  const space = tag.search(/\s/);
  const name = withoutPrefix(space === -1 ? tag : tag.slice(0, space));
  /** @type {Map<string, string>} */
  const attributes = new Map();
  let at = space === -1 ? tag.length : space;
  while (tag.slice(at).trim() !== '') {
    const equals = find(tag, '=', at);
    const open = equals + 1 + tag.slice(equals + 1).search(/\S/);
    if (tag[open] !== '"' && tag[open] !== "'") throw new Error('bad-xml');
    const close = find(tag, tag[open], open + 1);
    attributes.set(withoutPrefix(tag.slice(at, equals).trim()), unescape(tag.slice(open + 1, close)));
    at = close + 1;
  }
  return { name, attributes, children: [], parent, text: '' };
}

/**
 * @param {string} text
 * @returns {Node} a nameless node that holds the document
 */
export function parseXml(text) {
  /** @type {Node} */
  const root = { name: '', attributes: new Map(), children: [], parent: null, text: '' };
  let current = root;
  let at = 0;
  for (let open = text.indexOf('<'); open !== -1; open = text.indexOf('<', at)) {
    if (open > at) current.text += unescape(text.slice(at, open));
    if (text.startsWith('<!--', open)) {
      at = find(text, '-->', open + 4) + 3;
    } else if (text.startsWith('<![CDATA[', open)) {
      const close = find(text, ']]>', open);
      current.text += text.slice(open + 9, close);
      at = close + 3;
    } else if (text[open + 1] === '?') {
      at = find(text, '?>', open) + 2;
    } else if (text[open + 1] === '!') {
      // Excel never writes a DOCTYPE; one could define text that grows without end.
      throw new Error('bad-xml');
    } else {
      const close = tagEnd(text, open + 1);
      if (text[open + 1] === '/') {
        if (current.parent === null) throw new Error('bad-xml');
        current = current.parent;
      } else {
        const empty = text[close - 1] === '/';
        const node = readTag(text.slice(open + 1, empty ? close - 1 : close), current);
        current.children.push(node);
        if (!empty) current = node;
      }
      at = close + 1;
    }
  }
  if (current !== root || root.children.length === 0) throw new Error('bad-xml');
  return root;
}

/**
 * Every element with this name inside a node, in order.
 * @param {Node | null | undefined} node
 * @param {string} name
 * @returns {Node[]}
 */
export function all(node, name) {
  /** @type {Node[]} */
  const found = [];
  /** @type {Node[]} */
  const waiting = node ? [...node.children].reverse() : [];
  for (let next = waiting.pop(); next; next = waiting.pop()) {
    if (next.name === name) found.push(next);
    for (let i = next.children.length - 1; i >= 0; i -= 1) waiting.push(next.children[i]);
  }
  return found;
}
