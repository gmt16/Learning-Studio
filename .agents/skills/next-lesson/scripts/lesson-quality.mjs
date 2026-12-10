import { ensure } from './io.mjs';
import { attribute as attr, plain } from './quiz-markup.mjs';
import { createLinker, escapeHTML } from './glossary.mjs';

const strip = html => html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g,' ').trim();
const plainDefinition = value => escapeHTML(value.replace(/\[\[[a-z][a-z0-9-]*\|([^\]]+)\]\]/g,'$1'));

function feedbackHTML(html) {
  const scripts = html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi);
  const tag = [...scripts].find(match => attr(match[1], 'id') === 'answer-data');
  return tag ? JSON.parse(tag[2]).map(answer => answer.explanation).join('') : '';
}

export function inspectLessonQuality(html, entries, language = 'en-US', referenceFormat = 2) {
  ensure(attr(html.match(/<html\b[^>]*>/i)?.[0] ?? '', 'lang') === language, 'Unexpected lesson language.');
  const byId = new Map(entries.filter(e=>e.language===language).map(e=>[e.id,e]));
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
  ensure(main, 'Missing lesson main.');
  const sections = [...main.matchAll(/<section\b[^>]*>\s*<h2\b[^>]*>([\s\S]*?)<\/h2>([\s\S]*?)<\/section>/gi)];
  const headings = sections.map(s=>strip(s[1]));
  ensure(['quiz','glossary','references'].every((id,i)=>attr(sections.at(i-3)?.[0].split('>')[0] ?? '', 'id')===id), 'Missing quiz, glossary or references section.');
  ensure(headings.length>=5 && headings.every((h,i)=>h.startsWith((i+1)+'. ')), 'Sections must be numbered consecutively.');
  ensure(headings[0]==='1. Purpose and learning objectives' && ['Knowledge check','Technical Glossary',referenceFormat === 1 ? 'References and version notes' : 'Lesson references'].every((s,i)=>headings.at(i-3)===(headings.length-2+i)+'. '+s),'Unexpected first or final section headings.');
  const opening = sections[0][2].trim().replace(/<(?:\/?)(?:a|abbr|strong|em|code|span)\b[^>]*>/gi, '').replace(/>\s+</g,'><');
  ensure(/^<h3>Purpose<\/h3><p>[^<>]+<\/p><h3>Prerequisites<\/h3><ul>(?:<li>[^<>]+<\/li>)+<\/ul><h3>Learning objectives<\/h3><ul>(?:<li>[^<>]+<\/li>)+<\/ul>$/.test(opening), 'Opening must contain only Purpose, Prerequisites and Learning objectives.');
  const nav = html.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/i)?.[1] ?? '';
  for (const [i,section] of sections.entries()) {
    const id=attr(section[0].split('>')[0],'id');
    const links=[...nav.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
    ensure(links.some(link=>attr(link[1],'href')==='#'+id && strip(link[2])===headings[i]),'Missing or mismatched table of contents link: '+headings[i]);
  }
  const glossary=sections.at(-2)[2], defined=new Set(), used=new Set();
  for(const match of glossary.matchAll(/<dt\b([^>]*)>([\s\S]*?)<\/dt>\s*<dd><span class="definition">((?:(?!<\/dd>)[\s\S])*)<\/span>((?:(?!<\/dd>)[\s\S])*)<\/dd>/gi)){
    const id=attr(match[1],'id')?.replace(/^term-/,'');
    const item=byId.get(id);
    ensure(item && !defined.has(id),'Unknown or duplicate local glossary entry: '+id);
    ensure(strip(match[2].match(/<dfn>([\s\S]*?)<\/dfn>/)?.[1] ?? '')===escapeHTML(item.term) && strip(match[3])===plainDefinition(item.definition),'Definition differs from central glossary: '+id);
    const citation = referenceFormat === 1
      ? match[4].trim().match(/^<a\b([^>]*)>\[(\d+)\]<\/a>$/i)
      : match[4].trim().match(/^<br\s*\/?>\s*<small class="definition-source"><a\b([^>]*)>([^<]+)<\/a><\/small>$/i);
    ensure(citation && attr(citation[1], 'href') === escapeHTML(item.source), 'Glossary source differs: ' + id);
    if (referenceFormat !== 1) ensure(citation[2].trim() && !/^\[\d+\]$|^Definition — /i.test(citation[2]), 'Missing glossary page title: ' + id);
    defined.add(id);
  }
  ensure((glossary.match(/<dt\b/gi) ?? []).length === defined.size, 'Malformed or extra glossary entry.');
  const visible=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')+feedbackHTML(html);
  const referenceList = sections.at(-1)[2].match(/<ol\b[^>]*>([\s\S]*?)<\/ol>/i)?.[1] ?? '';
  const sources = [...referenceList.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(item => {
    const anchor = item[1].match(/<a\b[^>]*>/i)?.[0] ?? '';
    return plain(attr(anchor, 'href') ?? '');
  });
  const ids=[...visible.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  const unique=new Set(ids);
  ensure(unique.size===ids.length,'Duplicate HTML IDs including dynamic feedback.');
  for(const match of visible.matchAll(/\bhref=["']#([^"']+)["']/g))ensure(unique.has(match[1]),'Broken internal anchor: '+match[1]);
  for(const match of visible.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)){
    const target=attr(match[1],'href');
    const citation = strip(match[2]).match(/^\[(\d+)\]$/);
    if (citation) {
      const expected = sources[Number(citation[1]) - 1];
      ensure(expected && plain(target ?? '') === expected, 'Citation [' + citation[1] + '] does not match the numbered reference: ' + target);
    }
    if(!target?.startsWith('#term-'))continue;
    const id=target.slice(6), item=byId.get(id), occurrence=attr(match[1],'id') ?? '';
    ensure(item && defined.has(id) && occurrence.startsWith('occ-'+id+'-') && /^[1-9]\d*$/.test(occurrence.slice(('occ-'+id+'-').length)),'Invalid glossary occurrence: '+occurrence);
    const word=attr(match[1],'aria-label')?.split(' — ').slice(1).join(' — ') || strip(match[2]);
    ensure([item.term,...item.aliases].some(f=>item.caseSensitive ? escapeHTML(f)===word : escapeHTML(f).toLocaleLowerCase(language)===word.toLocaleLowerCase(language)), 'Glossary link text does not identify '+id);
    used.add(id);
  }
  ensure(defined.size===used.size && [...defined].every(id=>used.has(id)),'Unused glossary definition.');
  return [...used].sort();
}

// Custom lessons use the same text-node linker for prose and validate glossary coverage
// against its expected occurrence counts. Preserve explicit senses when replaying homonyms.
export function inspectCustomCoverage(html, entries, language) {
  const linker=createLinker(entries,language);
  const visible=(html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')+feedbackHTML(html);
  const prose=visible.replace(/<section id="glossary">[\s\S]*?<\/section>/,'');
  const occurrences=[...prose.matchAll(/<a class="term-link"[^>]*>/g)].length;
  const restored=prose.replace(/<a class="term-link" id="occ-([a-z0-9-]+)-\d+" href="#term-[^"]+"([^>]*)>([\s\S]*?)<\/a>/g,(_,id,attrs,text)=>attrs.includes('aria-label=')?'':'[['+id+'|'+text+']]');
  const annotated = restored.replace(/<(span|tspan) data-glossary-sense="([^"]+)">([^<]*)<\/\1>/g,(_,tag,id,word)=>'[['+id+'|'+word+']]');
  const replay=linker.fragment(annotated);
  ensure((replay.match(/<a class="term-link"/g)??[]).length===occurrences,'Custom HTML has missing or extra technical term links.');
}
