import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';

export const libraryRoot = fs.realpathSync(fileURLToPath(new URL('../../../../', import.meta.url)));
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const ensure = (condition, message) => { if (!condition) throw new Error(message); };


function contained(base, candidate) {
  const rel = path.relative(base, candidate);
  return rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}

export function createIO(base) {
  const root = fs.realpathSync(base);
  ensure(root === libraryRoot || contained(libraryRoot, root), 'Course must be inside the library.');
  const relative = filename => path.relative(root, filename).split(path.sep).join('/');
// Check both the lexical path and every existing ancestor, including junctions.
function local(input, base = root) {
  ensure(typeof input === 'string' && input.length > 0, 'A project path is required.');
  const filename = path.resolve(root, input);
  ensure(contained(base, filename), 'Path must stay inside ' + base + ': ' + input);
  let ancestor = filename;
  while (!fs.existsSync(ancestor)) {
    // A dangling symlink is not a safe missing output path.
    try { ensure(!fs.lstatSync(ancestor).isSymbolicLink(), 'Dangling link: ' + ancestor); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    ancestor = path.dirname(ancestor);
  }
  const resolved = path.resolve(fs.realpathSync(ancestor), path.relative(ancestor, filename));
  ensure(contained(base, resolved), 'Resolved path escapes ' + base + ': ' + input);
  return filename;
}

function readText(filename) {
  return new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(local(filename)));
}
const readJSON = filename => JSON.parse(readText(filename));
const digest = filename => sha256(fs.readFileSync(local(filename)));

function writeText(filename, text) {
  filename = local(filename);
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  local(filename);
  const temporary = local(filename + '.' + randomUUID() + '.tmp');
  try {
    fs.writeFileSync(temporary, text, { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(temporary, filename);
  } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
}
const writeJSON = (filename, value) => writeText(filename, JSON.stringify(value, null, 2) + '\n');

function locked(filename, action) {
  filename = local(filename);
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const deadline = Date.now() + 5000;
  let fd;
  while (fd === undefined) {
    try { fd = fs.openSync(filename, 'wx'); }
    catch (error) {
      const transientWindowsLock = process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(error.code);
      if (error.code !== 'EEXIST' && !transientWindowsLock) throw error;
      ensure(Date.now() < deadline, 'Workflow busy: ' + relative(filename) + '. Retry later; never reclaim a live lock.');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try { return action(); }
  finally { fs.closeSync(fd); fs.unlinkSync(filename); }
}


  return { root, local, relative, readText, readJSON, digest, writeText, writeJSON, locked };
}
export const libraryIO = createIO(libraryRoot);
export const { root, local, relative, readText, readJSON, digest, writeText, writeJSON, locked } = libraryIO;

export function courseIO(input) {
  const checklist = local(input);
  ensure(/\.md$/i.test(checklist), 'Select a Markdown checklist.');
  const folder = path.dirname(checklist);
  ensure(folder !== libraryRoot && !relative(checklist).split('/').some(part => part.startsWith('.')), 'Put each checklist in its own course folder.');
  return { ...createIO(folder), checklist };
}

export function safeName(value) {
  const name = value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '').trim();
  ensure(name && name !== '.' && name !== '..' && !/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name), 'Unusable file/directory name.');
  return name;
}
export function sameHashes(a, b) {
  return !!a && !!b && ['html', 'basic', 'cloze'].every(key => typeof a[key] === 'string' && a[key] === b[key]);
}
