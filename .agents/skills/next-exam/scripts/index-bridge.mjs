import fs from 'node:fs';
import { ensure } from '../../next-lesson/scripts/io.mjs';

const runtime = fs.readFileSync(new URL('../assets/index-result.js', import.meta.url), 'utf8');
export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const start = '<!-- next-index result v1 -->';
function block(course, exam) {
  ensure(uuid.test(course) && uuid.test(exam), 'Invalid index identity.');
  return start + '<script data-course="' + course + '" data-exam="' + exam + '">' + runtime + '</script>';
}
export function inspectBridge(html) {
  const i = html.indexOf(start);
  if (i < 0) return {original:html};
  const ids = /^<script data-course="([^"]+)" data-exam="([^"]+)">/.exec(html.slice(i + start.length));
  ensure(ids, 'Invalid exam result adapter.');
  const managed = block(ids[1], ids[2]);
  ensure(html.startsWith(managed, i) && /^<\/body><\/html>\s*$/i.test(html.slice(i + managed.length))
    && html.lastIndexOf(start) === i, 'Exam result adapter changed or duplicated.');
  return {original:html.slice(0, i) + html.slice(i + managed.length), course:ids[1], exam:ids[2]};
}
export function integrateExam(html, course, exam) {
  const existing = inspectBridge(html);
  if (existing.course) {
    ensure(existing.course === course && existing.exam === exam, 'Exam already linked to another identity.');
    return html;
  }
  const i = html.lastIndexOf('</body>');
  ensure(i >= 0, 'Missing exam body.');
  return html.slice(0, i) + block(course, exam) + html.slice(i);
}
