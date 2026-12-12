import { ensure, sha256 } from '../../next-lesson/scripts/io.mjs';
import { validateContent, text } from './bank.mjs';

export function apportion(total, weights) {
  const sum = weights.reduce((a,b)=>a+b,0);
  ensure(sum > 0 && weights.every(w=>Number.isFinite(w) && w>=0), 'Invalid distribution weights.');
  const raw = weights.map(w=>total*w/sum), result = raw.map(Math.floor);
  const order = raw.map((n,i)=>({ i, rest:n-result[i] })).sort((a,b)=>b.rest-a.rest || a.i-b.i);
  for (let i=0, left=total-result.reduce((a,b)=>a+b,0); i<left; i++) result[order[i].i]++;
  return result;
}
export function validateSettings(s, bank) {
  ensure(Number.isInteger(s.count) && s.count>0 && s.count<=2000, 'Choose a fixed question count (1–2000).');
  ensure(Number.isFinite(s.minutes) && s.minutes>0 && s.minutes<=1440, 'Choose a fixed duration in minutes (up to 1440).');
  ensure(Number.isFinite(s.passingScore) && s.passingScore>0 && s.passingScore<=100, 'Choose an explicit percentage passing score (0–100]. Do not convert scaled scores.');
  ensure(text(s.title) && text(s.basis), 'Provide an exam title and the checklist/user evidence for the settings.');
  s.language ??= 'en-US';
  ensure(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(s.language), 'Use a language tag, default en-US.');
  if (!s.domains?.length) s.domains = [...new Set(bank.lessons.map(l=>l.module))].map(id=>({id,label:id,weight:1}));
  ensure(new Set(s.domains.map(d=>d.id)).size === s.domains.length && s.domains.every(d=>text(d.id) && text(d.label)), 'Domains need distinct IDs and labels.');
  const ranged = s.domains.some(d=>d.min !== undefined || d.max !== undefined);
  if (ranged) {
    ensure(s.domains.every(d=>Number.isFinite(d.min) && Number.isFinite(d.max) && d.min>=0 && d.max>=d.min && d.max<=100), 'Specify min/max percentages for every ranged domain.');
    ensure(s.domains.reduce((a,d)=>a+d.min,0)<=100 && s.domains.reduce((a,d)=>a+d.max,0)>=100, 'Domain percentage ranges cannot total 100%.');
  } else ensure(s.domains.every(d=>Number.isFinite(d.weight) && d.weight>=0) && s.domains.some(d=>d.weight>0), 'Each domain needs a nonnegative weight.');
  if (s.rotation) {
    const {forms, answerCounts} = s.rotation;
    ensure(Array.isArray(forms) && forms.length && forms.every(form =>
      Array.isArray(form) && form.length === s.count && new Set(form).size === s.count && form.every(text)),
      'Every rotation form must contain the requested number of distinct question IDs.');
    ensure(Array.isArray(answerCounts) && answerCounts.length === 4 &&
      answerCounts.every(n => Number.isInteger(n) && n >= 0) &&
      answerCounts.reduce((a,b) => a+b, 0) === s.count, 'Invalid rotation answer counts.');
  }
  return s;
}
export function domainTargets(s) {
  if (s.domains[0].min === undefined) return apportion(s.count,s.domains.map(d=>d.weight));
  const lower=s.domains.map(d=>Math.ceil(s.count*d.min/100-1e-9)), upper=s.domains.map(d=>Math.floor(s.count*d.max/100+1e-9));
  ensure(lower.every((n,i)=>n<=upper[i]) && lower.reduce((a,b)=>a+b,0)<=s.count && upper.reduce((a,b)=>a+b,0)>=s.count, 'No integer question distribution fits these ranges. Ask for a different count or explicit approximation.');
  const mid=s.domains.map(d=>(d.min+d.max)/2), sum=mid.reduce((a,b)=>a+b,0), target=mid.map(v=>s.count*v/sum), result=[...lower];
  for(let left=s.count-result.reduce((a,b)=>a+b,0);left>0;left--) {
    const i=result.map((n,i)=>({i,need:n<upper[i]?target[i]-n:-Infinity})).sort((a,b)=>b.need-a.need||a.i-b.i)[0].i;
    result[i]++;
  }
  return result;
}

// Union exact duplicates, reviewed semantic duplicates and historical identities.
export function equivalenceSets(bank) {
  const parents = new Map(bank.questions.map(q=>[q.id,q.id]));
  const root = id => { let p=id; while(parents.get(p)!==p) p=parents.get(p); while(parents.get(id)!==id){const next=parents.get(id);parents.set(id,p);id=next;} return p; };
  const tags=new Map();
  for(const q of bank.questions) {
    const content=q.review?.content ?? q.original;
    const exact=sha256(JSON.stringify([content.prompt?.toLowerCase().replace(/\s+/g,' ').trim(),content.options?.map(o=>o.toLowerCase().replace(/\s+/g,' ').trim()).sort()]));
    for(const tag of ['exact:'+exact,...[...(q.equivalenceHistory??[]),q.review?.equivalenceGroup].filter(Boolean).map(g=>'semantic:'+g)]) {
      if(tags.has(tag)) parents.set(root(q.id),root(tags.get(tag))); else tags.set(tag,q.id);
    }
  }
  const groups=new Map();
  for(const q of bank.questions){const k=root(q.id);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(q);}
  return [...groups.values()];
}

// Min-cost flow gives globally feasible domain/type allocation. BigInt costs
// enforce priorities: domain > unseen > type mix > frequency > recency > tie.
export function selectQuestions(bank, settings, examId, allowedIds = null) {
  const s=validateSettings(structuredClone(settings),bank), targets=domainTargets(s), types=s.rotation?.answerCounts ?? s.answerTargets ?? apportion(s.count,[5,1,1,1]);
  // A course may supply balanced forms in publication order. Drafts and
  // revisions do not advance the rotation. Corrections retain their IDs.
  if (s.rotation && !allowedIds) {
    const published = new Set(bank.exams.map(e => e.id)).size;
    allowedIds = s.rotation.forms[published % s.rotation.forms.length];
  }
  const candidates=[];
  const publications=[...new Set(bank.exams.map(e=>e.id))];
  for(const members of equivalenceSets(bank)) {
    const eligible=members.filter(q=>q.active && q.review?.status==='conforming' && q.review.language===s.language && (!allowedIds || allowedIds.includes(q.id)));
    if(!eligible.length)continue;
    const domains=new Set(eligible.map(q=>q.review.domain)), counts=new Set(eligible.map(q=>q.review.content.correct.length));
    ensure(domains.size===1 && counts.size===1, 'Equivalent questions must share a primary domain and answer count; review '+members.map(q=>q.id).join(', '));
    const uses=[...new Set(members.flatMap(q=>q.uses??[]))];
    const last=Math.max(-1,...publications.map((id,i)=>uses.includes(id)?i:-1));
    eligible.sort((a,b)=>sha256(examId+a.id).localeCompare(sha256(examId+b.id)));
    const q=eligible[0]; validateContent(q.review.content);
    const domain=s.domains.findIndex(d=>d.id===q.review.domain);
    ensure(domain>=0,'Unknown domain for '+q.id+': '+q.review.domain);
    candidates.push({q,domain,type:q.review.content.correct.length-1,uses,last,groupIds:members.map(q=>q.id)});
  }
  ensure(candidates.length>=s.count, `Insufficient conforming, distinct questions: need ${s.count}, have ${candidates.length}. Do not invent questions or silently shorten the exam.`);
  candidates.sort((a,b)=>sha256(examId+a.q.id).localeCompare(sha256(examId+b.q.id)));
  const max=Math.max(candidates.length,bank.exams.length,...candidates.map(c=>c.uses.length),s.count)+2;
  const base=BigInt(s.count*max+1), power=n=>base**BigInt(n);
  const graph=[], node=()=>{graph.push([]);return graph.length-1;}, source=node(), sink=node();
  const add=(a,b,capacity,cost)=>{const f={to:b,rev:graph[b].length,capacity,cost,initial:capacity};const r={to:a,rev:graph[a].length,capacity:0,cost:-cost,initial:0};graph[a].push(f);graph[b].push(r);return f;};
  const domainNodes=s.domains.map((d,i)=>{const n=node();add(source,n,targets[i],0n);add(source,n,s.count,power(6));return n;});
  const typeNodes=types.map((count)=>{const n=node();add(n,sink,count,0n);add(n,sink,s.count,power(4));return n;});
  candidates.forEach((c,i)=>{c.edge=add(domainNodes[c.domain],typeNodes[c.type],1,(c.uses.length?power(5):0n)+BigInt(c.uses.length)*power(3)+BigInt(c.last+1)*power(2)+BigInt(i));});
  for(let flow=0;flow<s.count;flow++) {
    const dist=Array(graph.length).fill(null), prev=Array(graph.length), queued=Array(graph.length).fill(false), queue=[source];dist[source]=0n;queued[source]=true;
    for(let k=0;k<queue.length;k++) {const a=queue[k];queued[a]=false;graph[a].forEach((e,i)=>{if(e.capacity && (dist[e.to]===null || dist[e.to]>dist[a]+e.cost)){dist[e.to]=dist[a]+e.cost;prev[e.to]=[a,i];if(!queued[e.to]){queue.push(e.to);queued[e.to]=true;}}});}
    ensure(dist[sink]!==null,'Could not fill exam from available questions.');
    for(let n=sink;n!==source;){const [a,i]=prev[n],e=graph[a][i];e.capacity--;graph[n][e.rev].capacity++;n=a;}
  }
  const chosen=candidates.filter(c=>c.edge.capacity===0), actual=s.domains.map((d,i)=>chosen.filter(c=>c.domain===i).length), actualTypes=types.map((n,i)=>chosen.filter(c=>c.type===i).length);
  const reused=chosen.filter(c=>c.uses.length).length, warnings=[];
  actual.forEach((n,i)=>{if(n!==targets[i]) warnings.push(`${s.domains[i].label}: target ${targets[i]}, available allocation ${n}; limited eligible supply.`);});
  if(types.some((n,i)=>n!==actualTypes[i]))warnings.push(`Answer-count mix adjusted from ${types.join('/')} to ${actualTypes.join('/')} to preserve domain coverage and prefer unseen questions.`);
  if (s.rotation) ensure(!warnings.length, 'Rotation no longer matches domain or answer quotas. Review the course forms.');
  return { settings:s, questionIds:chosen.map(c=>c.q.id), questions:chosen.map(c=>({id:c.q.id,source:c.q.source,lesson:c.q.lesson,module:c.q.module,domain:c.q.review.domain,...c.q.review.content})), groupIds:chosen.map(c=>c.groupIds), reused, reuseReason:reused?(s.rotation?'Previously used questions occur in the configured course rotation.':'Reused questions were needed to fill the exam or preserve domain coverage.'):'All questions are new to generated exams.', distribution:s.domains.map((d,i)=>({id:d.id,label:d.label,target:targets[i],actual:actual[i]})), typeDistribution:{target:types,actual:actualTypes}, warnings };
}
