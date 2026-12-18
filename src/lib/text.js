'use strict';

// Helpers that turn Jira's Atlassian Document Format (ADF) and Confluence's
// storage format into plain text lines, and read "Label: value" lines from them.

const BLOCK_NODES = new Set([
  'paragraph', 'heading', 'listItem', 'bulletList', 'orderedList', 'blockquote',
  'codeBlock', 'panel', 'tableRow', 'tableCell', 'tableHeader', 'rule', 'table',
]);

/** Plain text of an ADF document, one line per paragraph or block. */
function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  const out = [];
  (function walk(n) {
    if (!n) return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === 'text' && typeof n.text === 'string') out.push(n.text);
    else if (n.type === 'hardBreak') out.push('\n');
    else if (n.type === 'inlineCard' || n.type === 'blockCard') out.push(n.attrs && n.attrs.url ? n.attrs.url : '');
    else if (n.type === 'mention') out.push(n.attrs && n.attrs.text ? n.attrs.text : '');
    if (n.content) walk(n.content);
    if (BLOCK_NODES.has(n.type)) out.push('\n');
  })(node);
  return tidy(out.join(''));
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '\u2019', lsquo: '\u2018', ndash: '\u2013', mdash: '\u2014' };

function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
    }
    const v = ENTITIES[code.toLowerCase()];
    return v === undefined ? whole : v;
  });
}

/** Plain text of Confluence storage format (XHTML), one line per block. */
function storageToText(html) {
  if (!html) return '';
  const text = String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h[1-6]|li|tr|div|blockquote|pre|table|ul|ol)>/gi, '\n')
    .replace(/<\/(td|th)>/gi, '\t')
    .replace(/<[^>]+>/g, '');
  return tidy(decodeEntities(text));
}

function tidy(s) {
  return s
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * Value of the first "Label: value" line in the text, or null.
 * The label match ignores case, and the line may start with a bullet.
 */
function findField(text, label) {
  if (!text) return null;
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^[\\s*\\-\u2022]*${escaped}\\s*:\\s*(.*)$`, 'im');
  const m = re.exec(text);
  if (!m) return null;
  const value = m[1].trim();
  return value === '' ? null : value;
}

/** True when a field value says there is nothing there ("none", "n/a", "tbd", "-"). */
function isBlankValue(value) {
  if (value === null || value === undefined) return true;
  return /^(none|n\/?a|tbd|to be done|not (yet )?(recorded|written|done|provided)|-+|\?)(?=$|[\s.,;:!)])/i.test(String(value).trim());
}

/** Rows of every table in a storage-format page, as arrays of cell text. Header rows are skipped. */
function storageTableRows(html) {
  if (!html) return [];
  const rows = [];
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html))) {
    if (/<th[\s>]/i.test(m[1])) continue;
    const cells = [];
    const cellRe = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    let c;
    while ((c = cellRe.exec(m[1]))) cells.push(storageToText(c[1]).replace(/\n/g, ' '));
    if (cells.length) rows.push(cells);
  }
  return rows;
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

module.exports = { adfToText, storageToText, findField, isBlankValue, storageTableRows, escapeHtml };
