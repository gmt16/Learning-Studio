import path from 'node:path';
import { ensure } from './io.mjs';

function safeSessionName(value) {
  ensure(typeof value === 'string', 'Provide a short session_name including the topic ID.');
  const result = value.trim().replace(/\s+/g, '_').replace(/[^A-Za-z0-9_.-]/g, '-').replace(/\.+$/, '');
  ensure(result && !/^[-_.]+$/.test(result), 'Session name is empty or unusable.');
  return result;
}

export function sessionName(value) {
  return safeSessionName(value).replace(/^(\d+(?:\.\d+)*)_+-_+(?=.)/, '$1_');
}

export function clozeCount(text) {
  const indices = new Set();
  let visible = '', cursor = 0;
  const pattern = /\{\{c([1-9]\d*)::([^{}]*?)\}\}/g;
  for (const match of text.matchAll(pattern)) {
    visible += text.slice(cursor, match.index);
    const parts = match[2].split('::');
    ensure(parts.length <= 2 && parts.every(part => part.trim()), 'Cloze requires a nonempty answer and optional nonempty hint.');
    indices.add(match[1]);
    cursor = match.index + match[0].length;
  }
  visible += text.slice(cursor);
  ensure(indices.size && !/[{}]/.test(visible), 'Invalid, nested, or unmatched Cloze deletion.');
  ensure(visible.trim(), 'Cloze requires visible context.');
  return indices.size;
}

const headers = (kind, session) => ['#separator:Tab', '#html:false', '#notetype:' + kind, '#deck:' + session];
function plain(value) {
  ensure(typeof value === 'string' && value.trim(), 'Anki fields must contain text.');
  const result = value.replace(/[\t\r\n]+/g, ' ').trim();
  ensure(!result.includes('"'), 'Rephrase double quotation marks before serialization.');
  return result;
}

export function serializeAnki(input, savedSession) {
  const requested = sessionName(input.session_name);
  const session = savedSession ?? requested;
  ensure(sessionName(session) === requested, 'Preserve the existing session name and output paths on revisions.');
  ensure(Array.isArray(input.basic) && Array.isArray(input.cloze), 'Expected basic and cloze arrays.');
  const basic = headers('Basic', session).concat(input.basic.map(note => plain(note.front) + '\t' + plain(note.back))).join('\n') + '\n';
  const cloze = headers('Cloze', session).concat(input.cloze.map(plain)).join('\n') + '\n';
  const report = inspectAnki(basic, cloze, session);
  return { session, basic, cloze, ...report };
}

export function inspectAnki(basic, cloze, session) {
  ensure(safeSessionName(session) === session, 'Invalid saved session name.');
  const counts = {}, notes = {}, firsts = new Set(), warnings = [];
  for (const [kind, text] of [['Basic', basic], ['Cloze', cloze]]) {
    // Accept a single terminating newline, never silently discard blank records.
    const rows = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
    ensure(!rows.some(row => row.includes('\r')), 'Unexpected carriage return in Anki records.');
    ensure(headers(kind, session).every((line, index) => rows[index] === line), kind + ' headers do not match.');
    const records = rows.slice(4);
    ensure(records.length, kind + ' must contain useful notes; report unsupported note types instead of padding.');
    let count = 0;
    for (const row of records) {
      ensure(row.trim() && !/^\s*#/.test(row), 'Blank or comment-like Anki record.');
      ensure(!row.includes('"'), 'Double quotation marks require rephrasing.');
      let first;
      if (kind === 'Basic') {
        const fields = row.split('\t');
        ensure(fields.length === 2 && fields.every(field => field.trim()), 'Basic requires exactly one TAB and two nonempty fields.');
        ensure(!/\{\{|\}\}/.test(row), 'Cloze syntax in Basic note.');
        first = fields[0]; count++;
      } else {
        ensure(!row.includes('\t'), 'Cloze must contain exactly one field.');
        first = row; count += clozeCount(row);
      }
      ensure(!firsts.has(first), 'Duplicate first field.'); firsts.add(first);
      if (/<[^>]+>|https?:\/\/|```|\[[0-9]+\]|\b(?:section|question)\s+\d/i.test(row)) {
        warnings.push(kind + ': inspect possible markup/source reference: ' + first.slice(0, 100));
      }
    }
    counts[kind.toLowerCase()] = count; notes[kind.toLowerCase()] = records.length;
  }
  counts.total = counts.basic + counts.cloze;
  ensure(counts.total <= 30, 'Combined Anki card budget exceeded: ' + counts.total + ' > 30.');
  return { card_counts: counts, note_counts: notes, warnings };
}

export function validateAnki(state, io) {
  const { local, root, readText, digest } = io;
  const folder = local('Anki Flashcards');
  const files = {};
  for (const kind of ['basic', 'cloze']) {
    files[kind] = local(state.anki_paths?.[kind], folder);
    const prefix = kind === 'basic' ? 'Basic' : 'Cloze';
    ensure(path.dirname(files[kind]) === path.join(root, 'Anki Flashcards'), 'Anki files must be directly in Anki Flashcards.');
    ensure(path.basename(files[kind]) === prefix + '_' + state.session_name + '.txt', 'Anki filename mismatch.');
  }
  const report = inspectAnki(readText(files.basic), readText(files.cloze), state.session_name);
  ensure(digest(state.html_path) === state.anki_source_html_sha256, 'Anki source HTML changed; regenerate or record a reviewed reconciliation.');
  return report;
}
