import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { TextDecoder } from 'node:util';
import { fileURLToPath } from 'node:url';

import { courseIO, safeName } from './io.mjs';
const projectChecklist = input => courseIO(input).checklist;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Serialize the short read/modify/write operations across independent chats.
function withLock(input, action) {
  const checklist = projectChecklist(input);
  const lock = checklist + '.next-lesson.lock';
  const deadline = Date.now() + 5000;
  let fd;
  while (fd === undefined) {
    try { fd = fs.openSync(lock, 'wx'); }
    catch (error) {
      // Windows can report a sharing/deletion race as EPERM rather than EEXIST.
      const transientWindowsLock = process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(error.code);
      if (error.code !== 'EEXIST' && !transientWindowsLock) throw error;
      if (Date.now() >= deadline) throw new Error('Checklist busy: ' + lock + '. Retry later; remove a leftover lock only after confirming no helper is running.');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try { return action(checklist); }
  finally { fs.closeSync(fd); fs.unlinkSync(lock); }
}

export function selectionHash(state, id) {
  const normalized = Buffer.from(state.bytes);
  for (const item of state.items) normalized[item.byteOffset] = 32;
  return sha256(Buffer.concat([Buffer.from(id + '\0'), normalized]));
}

function mark(state, selected, marker) {
  const fd = fs.openSync(state.checklist, 'r+');
  try {
    if (sha256(fs.readFileSync(fd)) !== state.hash) throw new Error('Checklist changed before marking; stop.');
    if (fs.writeSync(fd, Buffer.from(marker), 0, 1, selected.byteOffset) !== 1) throw new Error('Could not write the checkbox marker.');
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  const expected = Buffer.from(state.bytes);
  expected[selected.byteOffset] = marker.charCodeAt(0);
  if (!fs.readFileSync(state.checklist).equals(expected)) throw new Error('Checklist changed during marking; inspect its state and stop.');
}

export function inspectChecklist(input) {
  const checklist = projectChecklist(input);
  const bytes = fs.readFileSync(checklist);
  const bom = bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])) ? 3 : 0;
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(bom));
  const items = [], ids = new Set(), destinations = new Set();
  let section = 'Lessons', fence, firstContent = text.length;
  const lines = [...text.matchAll(/[^\r\n]*(?:\r\n|\n|\r|$)/g)].filter(m => m[0]);
  const endMetadata = index => { if (items.length && items.at(-1).metadataEnd === undefined) items.at(-1).metadataEnd = index; };
  for (const match of lines) {
    const line = match[0].replace(/[\r\n]+$/, '');
    const marker = line.match(/^\s{0,3}(\x60{3,}|~{3,})(.*)$/);
    if (marker) {
      if (!fence) fence = { char: marker[1][0], length: marker[1].length };
      else if (marker[1][0] === fence.char && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      continue;
    }
    if (fence) continue;
    const heading = line.match(/^##\s+(.+?)\s*#*$/);
    if (heading) { endMetadata(match.index); section = heading[1]; firstContent = Math.min(firstContent, match.index); continue; }
    const item = line.match(/^[-*+] \[([^\]\r\n])\] (.+)$/);
    if (!item) continue;
    if (!/[ xXoO]/.test(item[1])) throw new Error('Unsupported checkbox state: ' + item[1]);
    endMetadata(match.index); firstContent = Math.min(firstContent, match.index);
    const topic = item[2].trim();
    const explicit = topic.match(/^([A-Za-z0-9][A-Za-z0-9_.-]{0,100})\s+-\s+(.+)$/);
    const numeric = topic.match(/^(\d+(?:\.\d+)*)(?:\.\s+|\s+)(.+)$/);
    const slug = topic.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 55) || 'lesson';
    const id = explicit?.[1] ?? numeric?.[1] ?? slug + '-' + sha256(section + '\0' + topic).slice(0, 8);
    safeName(id);
    if (ids.has(id)) throw new Error('Duplicate topic ID: ' + id);
    ids.add(id);
    const moduleDir = path.join(path.dirname(checklist), safeName(section));
    const filename = safeName(topic) + '.html';
    const flat = path.join(moduleDir, filename);
    const nested = path.join(moduleDir, safeName(id), filename);
    // Reserved legacy lessons may already have a destination before their HTML exists.
    const recordDir = path.join(path.dirname(checklist), '.work', id);
    const existing = !fs.existsSync(flat) && !fs.existsSync(nested) && ['state.json', 'review-state.json', id + '-state.json'].map(name => path.join(recordDir, name)).find(file => fs.existsSync(file));
    let html_path = !fs.existsSync(flat) && fs.existsSync(nested) ? nested : flat;
    if (existing) {
      const saved = courseIO(checklist).readJSON(existing).html_path;
      const savedPath = typeof saved === 'string' ? path.resolve(path.dirname(checklist), saved) : null;
      if (savedPath && savedPath.startsWith(path.resolve(path.dirname(checklist)) + path.sep)) html_path = path.relative(path.dirname(checklist), savedPath).split(path.sep).join('/');
    }
    if (destinations.has(flat.toLowerCase())) throw new Error('Colliding lesson filenames.');
    destinations.add(flat.toLowerCase());
    items.push({ id, topic, section, checked: /x/i.test(item[1]), reserved: /o/i.test(item[1]),
      characterOffset: match.index + 3, lineEnd: match.index + match[0].length, html_path });
  }
  if (!items.length) throw new Error('No Markdown lesson checkboxes found.');
  for (const item of items) {
    item.metadata = text.slice(item.lineEnd, item.metadataEnd ?? text.length).trim();
    item.byteOffset = bom + Buffer.byteLength(text.slice(0, item.characterOffset), 'utf8');
  }
  const general_guidance = text.slice(0, firstContent).trim();
  const field = name => general_guidance.match(new RegExp('^(?:[-*] )?(?:\\*\\*)?' + name + ':(?:\\*\\*)? +(.+)$', 'im'))?.[1]?.trim();
  const course = { title: general_guidance.match(/^# (.+)$/m)?.[1] ?? path.basename(path.dirname(checklist)), version: field('Version'), exam: field('Exam'), language: 'en-US' };
  return { checklist, bytes, text, hash: sha256(bytes), selected: items.find(item => !item.checked && !item.reserved), items, total: items.length, course, general_guidance };
}

export function next(input, beforeReserve = () => {}) {
  return withLock(input, checklist => {
    const state = inspectChecklist(checklist);
    if (!state.selected) return {
      status: state.items.some(item => item.reserved) ? 'all_reserved_or_complete' : 'all_complete',
      checklist: state.checklist, total: state.total
    };
    const s = state.selected;
    const result = {
      status: 'reserved', checklist: state.checklist, selection_sha256: selectionHash(state, s.id),
      id: s.id, topic: s.topic, module: s.section, metadata: s.metadata, course: state.course,
      html_path: s.html_path, html_exists: fs.existsSync(s.html_path)
    };
    // Persist the original selection before marking, so interrupted callers can recover it.
    beforeReserve(result);
    mark(state, s, 'O');
    return result;
  });
}

export function complete(input, expectedHash, expectedId, beforeComplete = () => {}) {
  return withLock(input, checklist => {
    const state = inspectChecklist(checklist);
    if (selectionHash(state, expectedId) !== expectedHash) throw new Error('Checklist content or selected ID changed after reservation; leave progress unchanged and stop.');
    const selected = state.items.find(item => item.id === expectedId);
    if (!selected?.reserved) throw new Error('Selected topic is no longer reserved.');
    const html = fs.readFileSync(selected.html_path, 'utf8');
    if (!/<!doctype\s+html\s*>/i.test(html) || !/<html\b/i.test(html) || !/<\/html\s*>\s*$/i.test(html)) {
      throw new Error('Destination is not a complete HTML5 document.');
    }
    beforeComplete(selected);
    mark(state, selected, 'X');
    return { status: 'marked_complete', id: selected.id, html_path: selected.html_path };
  });
}

export function reopen(input, expectedHash, id) {
  return withLock(input, checklist => {
    const state = inspectChecklist(checklist);
    if (selectionHash(state, id) !== expectedHash) throw new Error('Checklist changed before revision.');
    const selected = state.items.find(item => item.id === id);
    if (!selected?.checked) throw new Error('Only completed lessons can be reopened.');
    mark(state, selected, 'O');
    return { status: 'reserved', id };
  });
}
