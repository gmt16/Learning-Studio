import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectChecklist } from './checklist.mjs';
import { local, readText, ensure, relative, digest } from './io.mjs';
import { css, quizCode } from './lesson.mjs';

const reference = name => '.agents/skills/next-lesson/references/' + name + '.md';
export function guide(mode) {
  ensure(['lesson', 'anki', 'checklist', 'cleanup', 'custom-html'].includes(mode), 'Unknown guide.');
  return { source: reference(mode), content: readText(reference(mode)).trim() };
}

export function topic(checklist, id) {
  const state = inspectChecklist(local(checklist));
  const describe = item => ({ id: item.id, topic: item.topic, module: item.section, metadata: item.metadata,
    status: item.checked ? 'complete' : item.reserved ? 'reserved' : 'pending', html_path: relative(item.html_path) });
  if (!id) return { source: relative(state.checklist), context_only: true, course: state.course,
    general_guidance: state.general_guidance, topics: state.items.map(describe) };
  const selected = state.items.find(item => item.id === id);
  ensure(selected, 'Unknown lesson ID: ' + id);
  const references = new Set(selected.metadata.match(/\b\d+(?:\.\d+)+\b/g) ?? []);
  return { source: relative(state.checklist), context_only: true, course: state.course, general_guidance: state.general_guidance,
    selected: describe(selected), referenced_topics: state.items.filter(item => item.id !== id && references.has(item.id)).map(describe) };
}

export function design() {
  const block = css.match(/:root\s*\{([\s\S]*?)\}/)?.[1];
  ensure(block, 'Shared CSS palette missing.');
  return { source: '.agents/skills/next-lesson/assets/lesson.css',
    tokens: Object.fromEntries([...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)].map(match => [match[1], match[2].trim()])),
    instruction: 'Use these tokens in authored HTML/SVG. The shared renderer embeds the full CSS; inspect custom styles separately.' };
}

// Keep every authored byte visible; only known, exact shared blocks can be omitted.
export function lesson(input) {
  const filename = local(input);
  ensure(/\.html?$/i.test(filename), 'Select a saved HTML/HTM lesson.');
  const html_sha256 = digest(filename), original = readText(filename);
  ensure(digest(filename) === html_sha256, 'HTML changed while reading; retry.');
  ensure(/^\s*<!doctype\s+html\s*>/i.test(original) && /<\/html\s*>\s*$/i.test(original), 'Read a complete saved HTML5 lesson.');
  const omitted = [];
  const content = original.replace(/<(style|script)>([\s\S]*?)<\/\1>/g, (block, tag, body) => {
    const expected = tag === 'style' ? css : quizCode;
    if (body.replace(/\r\n?/g, '\n').trim() !== expected.replace(/\r\n?/g, '\n').trim()) return block;
    omitted.push(tag === 'style' ? 'shared CSS' : 'shared quiz runtime');
    return '<!-- omitted known shared ' + tag + '; content unchanged -->';
  });
  return { source: relative(filename), html_sha256, omitted, content };
}

export function main(args) {
  const [command, first, second, ...extra] = args;
  if (!command || command === 'help' || command === '--help') return { usage: 'context.mjs guide <lesson|anki|checklist|cleanup|custom-html> | topic <checklist.md> [id] | lesson <html-path> | design; append --full for JSON' };
  ensure(!extra.length, 'Too many arguments.');
  if (command === 'topic' && first) return topic(first, second);
  ensure(!second, 'Unexpected extra argument.');
  if (command === 'guide' && first) return guide(first);
  if (command === 'lesson' && first) return lesson(first);
  if (command === 'design' && !first) return design();
  throw new Error('Invalid arguments. Use help.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const full = args.at(-1) === '--full';
    if (full) args.pop();
    const result = main(args);
    // Raw multiline text avoids JSON escaping overhead; metadata remains machine-readable.
    if (!full && typeof result.content === 'string') {
      const { content, ...metadata } = result;
      console.log(JSON.stringify(metadata) + '\n' + content);
    } else console.log(JSON.stringify(result, null, 2));
  }
  catch (error) { console.error(JSON.stringify({ status: 'error', message: error.message })); process.exitCode = 1; }
}
