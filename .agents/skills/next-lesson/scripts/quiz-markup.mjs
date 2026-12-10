// Read the inert question markup emitted by the lesson template.
export function attribute(attrs, name) {
  return attrs.match(new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, 'i'))?.[2];
}

export function plain(html, preserveSpacing = false) {
  const value = String(html).replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/(?:p|li|div)>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|mdash|ndash);/gi, (_, s) => {
    const named = { amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',mdash:'—',ndash:'–' };
    if (s[0] !== '#') return named[s.toLowerCase()];
    const n = s[1].toLowerCase() === 'x' ? parseInt(s.slice(2),16) : Number(s.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '�';
  });
  return preserveSpacing ? value : value.replace(/[ \t]+/g, ' ').trim();
}

export function questionFields(html) {
  return [...html.matchAll(/<fieldset\b([^>]*)>([\s\S]*?)<\/fieldset>/gi)]
    .filter(match => (attribute(match[1], 'class') ?? '').split(/\s+/).includes('question'));
}

export function readQuestion(body, key) {
  const labels = [...body.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/gi)];
  const options = labels.map(label => plain(label[1]).replace(/^[A-Z]+[.)]\s*/, ''));
  const explanationItems = [...String(key?.explanation ?? '').matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)];
  const explanations = explanationItems.map(li => plain(li[1].replace(/^\s*<strong>[A-Z]+\s*[—–-]\s*[^<]+:<\/strong>\s*/i, '')).replace(/^[A-Z]+\s*[—–-]\s*(?:In)?correct:\s*/i, ''));
  const legend = body.match(/<legend\b[^>]*>([\s\S]*?)<\/legend>/i)?.[1] ?? '';
  const exhibit = body.match(/<pre\b[^>]*class=["']quiz-exhibit["'][^>]*>([\s\S]*?)<\/pre>/i);
  const prompt = plain(legend).replace(/^\d+[.)]\s*/, '') + (exhibit ? '\n\n' + plain(exhibit[1], true) : '');
  return { labels, explanationItems, content: { prompt, options, correct: key?.correct ?? [], explanations } };
}
