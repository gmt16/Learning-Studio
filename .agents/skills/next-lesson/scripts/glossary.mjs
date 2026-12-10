import fs from 'node:fs';
import { ensure } from './io.mjs';

export const glossaryFile = 'Technical Glossary.md';
const validId = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const escapeHTML = text => String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const unescapeText = text => text.replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (_, name) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' }[name]));
const line = value => typeof value === 'string' && value.trim() === value && value.length && !/[\r\n]/.test(value);
const regexEscape = text => text.replace(/[.*+?^$()|[\]\\]/g, '\\$&');

function entry(raw) {
  const { id, term, definition, source, language = 'en-US', aliases = [], scope = '', caseSensitive = false } = raw;
  ensure(typeof id === 'string' && validId.test(id) && id !== 'ordinary' && [term, definition, source, language].every(line), 'Glossary entries need a stable ID, term, definition, language and source.');
  ensure(/^https?:\/\/\S+$/.test(source) && /^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(language), 'Invalid glossary source or language.');
  ensure(Array.isArray(aliases) && aliases.every(line) && typeof caseSensitive === 'boolean' && (scope === '' || line(scope)), 'Invalid glossary aliases, scope or casing.');
  const forms = [term, ...aliases].map(form => caseSensitive ? form : form.toLocaleLowerCase(language));
  ensure(new Set(forms).size === forms.length, 'Duplicate glossary form: ' + id);
  return { id, term, language, aliases, scope, caseSensitive, definition, source };
}

export function mergeEntries(current, additions = []) {
  const byId = new Map(current.map(item => [item.id, item]));
  ensure(byId.size === current.length && Array.isArray(additions), 'Duplicate glossary ID or invalid additions.');
  const incoming = new Set();
  for (const raw of additions) {
    const item = entry(raw), prior = byId.get(item.id);
    ensure(!incoming.has(item.id), 'Repeated input glossary ID: ' + item.id);
    if (prior) {
      ensure(JSON.stringify({ ...prior, aliases: [] }) === JSON.stringify({ ...item, aliases: [] }), 'Conflicting central definition: ' + item.id);
      const normalize = form => item.caseSensitive ? form : form.toLocaleLowerCase(item.language);
      const aliases = new Map(prior.aliases.map(form => [normalize(form), form]));
      for (const form of item.aliases) if (!aliases.has(normalize(form))) aliases.set(normalize(form), form);
      item.aliases = [...aliases.values()];
    }
    incoming.add(item.id); byId.set(item.id, item);
  }
  const sorted = [...byId.values()].sort((a, b) => a.term.localeCompare(b.term, a.language) || a.id.localeCompare(b.id));
  const senses = new Set(), forms = new Map();
  for (const item of sorted) {
    const key = [item.language, item.term.toLocaleLowerCase(item.language), item.scope.toLocaleLowerCase(item.language)].join('\0');
    ensure(!senses.has(key), 'Duplicate glossary concept: ' + item.term); senses.add(key);
    for (const form of [item.term, ...item.aliases]) {
      const key = item.language + '\0' + form.toLocaleLowerCase(item.language);
      const prior = forms.get(key) ?? [];
      for (const other of prior) ensure(item.scope && other.scope && item.scope !== other.scope, 'Shared glossary form needs distinct senses/scopes: ' + form);
      prior.push(item); forms.set(key, prior);
    }
  }
  return sorted;
}

// A simple, editable Markdown record per sense. Never rewrite an unrecognized file.
export function glossaryMarkdown(entries) {
  return '# Technical Glossary\n' + entries.map(e => '\n## ' + e.term + '\n\nID: ' + e.id + '\nLanguage: ' + e.language + '\nAliases: ' + JSON.stringify(e.aliases) + '\nScope: ' + e.scope + '\nCase sensitive: ' + e.caseSensitive + '\nSource: ' + e.source + '\n\n' + e.definition + '\n').join('');
}
export function readGlossary(io) {
  if (!fs.existsSync(io.local(glossaryFile))) return [];
  const blocks = io.readText(glossaryFile).replace(/\r\n/g, '\n').trimEnd().split(/\n\n## /);
  ensure(blocks.shift() === '# Technical Glossary', 'Unrecognized central glossary heading.');
  return mergeEntries([], blocks.map(block => {
    const m = block.match(/^([^\n]+)\n\nID: (.+)\nLanguage: (.+)\nAliases: (.+)\nScope: (.*)\nCase sensitive: (true|false)\nSource: (.+)\n\n([^\n]+)$/);
    ensure(m, 'Unrecognized central glossary entry. Preserve the file and fix its format.');
    return { term: m[1], id: m[2], language: m[3], aliases: JSON.parse(m[4]), scope: m[5], caseSensitive: m[6] === 'true', source: m[7], definition: m[8] };
  }));
}

export function createLinker(entries, language, labels = {}) {
  const terms = new Map(entries.filter(e => e.language === language).map(e => [e.id, e]));
  const forms = new Map(), counts = new Map(), used = new Set();
  for (const item of terms.values()) for (const form of [item.term, ...item.aliases]) {
    const key = form.toLocaleLowerCase(language);
    forms.set(key, [...(forms.get(key) ?? []), { item, form }]);
  }
  const variants = [...forms.keys()].sort((a,b) => b.length - a.length).map(regexEscape);
  const words = variants.length ? new RegExp('(?<![\\p{L}\\p{M}\\p{N}_])(?:' + variants.join('|') + ')(?![\\p{L}\\p{M}\\p{N}_])', 'giu') : null;
  const matches = word => (forms.get(word.toLocaleLowerCase(language)) ?? []).filter(({item,form}) => !item.caseSensitive || form === word);
  const definitionLabel = labels.definition ?? 'Definition';
  function link(item, word, adjacent, explicit = false) {
    used.add(item.id);
    const n = (counts.get(item.id) ?? 0) + 1; counts.set(item.id, n);
    const attrs = 'class="term-link" id="occ-' + item.id + '-' + n + '" href="#term-' + item.id + '"';
    if (adjacent) {
      adjacent.push('<a ' + attrs + ' aria-label="' + escapeHTML(definitionLabel + ' — ' + item.term) + '"><span aria-hidden="true">↗</span></a>');
      return explicit ? annotation(item.id, word, adjacent) : escapeHTML(word);
    }
    return '<a ' + attrs + '>' + escapeHTML(word) + '</a>';
  }
  function annotation(id, word, adjacent) {
    const tag = adjacent?.svg ? 'tspan' : 'span';
    return '<' + tag + ' data-glossary-sense="' + id + '">' + escapeHTML(word) + '</' + tag + '>';
  }
  function textPart(raw, adjacent, self) {
    // Protect existing entities independently of literal text (e.g. &rarr; versus &amp;rarr;).
    const entities = [];
    const text = unescapeText(raw.replace(/&(#x[\da-f]+|#\d+|[a-z][a-z\d]+);/gi, (whole, name) => {
      if (/^(?:amp|lt|gt|quot|apos|#39|nbsp)$/.test(name)) return whole;
      if (name[0] === '#') {
        const n = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
        if (n > 0 && n <= 0x10ffff) return escapeHTML(String.fromCodePoint(n));
      }
      entities.push(whole);
      return '\uE000' + (entities.length - 1) + '\uE001';
    }));
    if (!text.includes('[[') && !words?.test(text)) return raw;
    if (words) words.lastIndex = 0;
    function automatic(part) {
      if (!words) return escapeHTML(part);
      let out = '', offset = 0;
      for (const m of part.matchAll(words)) {
        const choices = matches(m[0]);
        ensure(choices.length <= 1, 'Ambiguous glossary form "' + m[0] + '"; mark its sense with [[id|form]].');
        out += escapeHTML(part.slice(offset, m.index));
        out += choices.length && choices[0].item.id !== self ? link(choices[0].item, m[0], adjacent) : escapeHTML(m[0]);
        offset = m.index + m[0].length;
      }
      return out + escapeHTML(part.slice(offset));
    }
    let out = '', offset = 0;
    for (const m of text.matchAll(/\[\[([a-z][a-z0-9-]*)\|([^\][\n]+)\]\]/g)) {
      out += automatic(text.slice(offset, m.index));
      const [,id,word] = m;
      if (id === 'ordinary') out += annotation(id, word, adjacent);
      else {
        const item = terms.get(id);
        ensure(item && matches(word).some(choice => choice.item.id === id), 'Unknown glossary sense or alias: ' + id + ' / ' + word);
        out += id === self ? escapeHTML(word) : link(item, word, adjacent, true);
      }
      offset = m.index + m[0].length;
    }
    out += automatic(text.slice(offset));
    ensure(!out.includes('[['), 'Malformed glossary sense annotation.');
    return out.replace(/\uE000(\d+)\uE001/g, (original,i) => entities[i] ?? original);
  }
  // Transform text nodes only. Delay adjacent controls until outside links, code, labels and SVG.
  function fragment(html, self) {
    const stack = [];
    const tokens = html.match(/<!--[\s\S]*?-->|<\/?[A-Za-z](?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+|</g) ?? [];
    let out = '';
    for (const token of tokens) {
      const tag = token.match(/^<(\/?)([\w:-]+)/);
      const parent = stack.at(-1);
      if (!tag) {
        out += token.startsWith('<!--') || parent?.hidden ? token : textPart(token, parent?.adjacent, self);
        continue;
      }
      const name = tag[2].toLowerCase();
      if (tag[1]) {
        // HTML permits omitted closing tags; author explicit end tags for protected regions.
        const index = stack.map(s => s.name).lastIndexOf(name);
        const closed = index < 0 ? [] : stack.splice(index);
        out += token;
        for (const frame of closed) if (frame.owner) out += frame.adjacent.join('');
      } else {
        out += token;
        if (/\/>$/.test(token) || /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/.test(name)) continue;
        const owner = !parent?.adjacent && /^(?:a|label|svg|pre|code|button)$/.test(name);
        const adjacent = owner ? [] : parent?.adjacent;
        if (name === 'svg' && adjacent) adjacent.svg = true;
        stack.push({ name, owner, adjacent, hidden: parent?.hidden || /^(?:script|style|title|desc)$/.test(name) });
      }
    }
    return out;
  }
  function glossary(references, sourceTitles = {}) {
    const definitions = new Map(), scopes = new Map();
    // Iterating the live Set includes terms introduced by definitions; cycles terminate.
    for (const id of used) {
      const item = terms.get(id);
      definitions.set(id, fragment(escapeHTML(item.definition), id));
      scopes.set(id, fragment(escapeHTML(item.scope), id));
    }
    return '<dl class="technical-glossary">' + [...terms.values()].filter(item => used.has(item.id)).map(item => {
      const link = '<a href="' + escapeHTML(item.source) + '">';
      let citation;
      if (sourceTitles !== null) {
        const title = sourceTitles[item.source] ?? references.find(ref => ref.url === item.source)?.title;
        ensure(line(title), 'Provide the glossary source page title for ' + item.source);
        citation = '<br><small class="definition-source">' + link + escapeHTML(title) + '</a></small>';
      } else {
        // Replay lessons saved before definition sources were displayed locally.
        let index = references.findIndex(ref => ref.url === item.source);
        if (index < 0) {
          index = references.length;
          references.push({ id: 'glossary-source-' + (index + 1), title: definitionLabel + ' — ' + new URL(item.source).hostname, url: item.source, note: '' });
        }
        citation = ' ' + link + '[' + (index + 1) + ']</a>';
      }
      return '<dt id="term-' + item.id + '" tabindex="-1"><dfn>' + escapeHTML(item.term) + '</dfn>' + (item.scope ? ' <small>(' + scopes.get(item.id) + ')</small>' : '') + '</dt><dd><span class="definition">' + definitions.get(item.id) + '</span>' + citation + '</dd>';
    }).join('') + '</dl>';
  }
  return { fragment, glossary, used };
}
