import { ensure } from './io.mjs';

export function optionLetter(index) {
  let letter = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letter = String.fromCharCode(65 + (n - 1) % 26) + letter;
  }
  return letter;
}

export function checkChoices(options, correct) {
  ensure(Array.isArray(options) && options.every(value => typeof value === 'string' && value.trim()), 'Every option needs text.');
  ensure(Array.isArray(correct) && new Set(correct).size === correct.length, 'Invalid or repeated answer keys.');
  const count = correct.length;
  ensure(count >= 1 && count <= 4 && options.length >= Math.max(4, count + 2), 'Invalid option/distractor count.');
  const letters = new Set(options.map((_, index) => optionLetter(index)));
  ensure(correct.every(key => letters.has(key)), 'Key does not identify an option.');
  const normalized = options.map(text => text.trim().replace(/\s+/g, ' ').toLowerCase());
  ensure(new Set(normalized).size === options.length, 'Repeated option text.');
}

export const instructions = ['', 'Choose one.', '(Choose two.)', '(Choose three.)', '(Choose four.)'];

export function checkComposition(questions) {
  ensure(questions.length === 5, 'Knowledge check requires exactly five questions.');
  const counts = questions.map(q => q.correct.length).sort().join(',');
  ensure(counts === '1,1,2,3,4', 'Required correct answer counts are 1, 1, 2, 3 and 4.');
  ensure(questions.map(q => q.difficulty).sort().join(',') === 'Easy,Hard,Hard,Medium,Medium', 'Use one Easy, two Medium and two Hard questions.');
  ensure(questions.filter(q => q.scenario === true).length >= 3, 'At least three questions must require scenario reasoning.');
}
