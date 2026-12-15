import { ensure, sha256 } from '../../next-lesson/scripts/io.mjs';
import { classification, levels } from './bank.mjs';
import { apportion, domainTargets, equivalenceSets, selectQuestions, validateSettings } from './select.mjs';

export const published = bank => [...new Set(bank.exams.map(e => e.id))];
export const defaults = {
  goal:'course', series:1, lessons:'none', answers:'standard', difficulty:'any',
  scenarios:'any', reuse:'preserve', relax:['answers'], continuation:'replan'
};
const dimensions = {answers:[1,2,3,4], difficulty:levels, scenarios:[true,false]};
const countBy = (rows, key) => {
  const counts = new Map();
  for (const row of rows) {
    const k = String(row[key] ?? 'unknown');
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return Object.fromEntries(counts);
};

export function groups(bank, language, variants=false) {
  const order = published(bank);
  const rows = [];
  for (const members of equivalenceSets(bank)) {
    const uses = [...new Set(members.flatMap(q=>q.uses ?? []))];
    const last = Math.max(-1,...uses.map(id=>order.indexOf(id)));
    const matches = members.filter(q => q.active && q.review?.status==='conforming' &&
      (!language || q.review.language===language));
    if (!matches.length) continue;
    const q = matches[0];
    ensure(matches.every(x=>x.review.domain===q.review.domain &&
      x.review.content.correct.length===q.review.content.correct.length),
      'Equivalent items differ in domain or answer count: '+matches.map(x=>x.id));
    for(const item of variants?matches:[q]){
      const {difficulty,scenario}=classification(item);
      rows.push({id:item.id,group:members[0].id,uses:uses.length,last,domain:item.review.domain,
        module:item.module,lesson:item.lessonId,language:item.review.language,
        answers:item.review.content.correct.length,difficulty,scenarios:scenario});
    }
  }
  return rows;
}

export function supply(bank, language) {
  const rows=groups(bank,language), fresh=rows.filter(r=>!r.uses);
  const active=bank.questions.filter(q=>q.active);
  const pending=active.filter(q=>!q.review);
  function breakdown(items) {
    return Object.fromEntries(['domain','module','lesson','language',...Object.keys(dimensions)]
      .map(key=>[key,countBy(items,key)]));
  }
  return {active:active.length,unreviewedBy:breakdown(pending.map(q=>{
      const {difficulty,scenario}=classification(q);
      return {lesson:q.lessonId,module:q.module,answers:q.original.correct?.length,difficulty,scenarios:scenario};
    })),pending:pending.length,unresolvedLessons:[...new Set(pending.map(q=>q.lessonId))],
    issues:bank.lessons.filter(l=>l.extractionIssues?.length).map(l=>l.id),
    rejected:active.filter(q=>q.review?.status==='nonconforming').length,
    distinct:rows.length,fresh:fresh.length,eligibleBy:breakdown(rows),freshBy:breakdown(fresh)};
}

function quota(rule, key, rows, count) {
  if (rule==='any') return null;
  const keys=dimensions[key];
  if (rule==='standard' && key==='answers') return apportion(count,[5,1,1,1]);
  if (rule==='bank') {
    ensure(rows.every(r=>r[key]!=null),'Unknown '+key+' in bank. Classify, ignore, or set explicit targets.');
    return apportion(count,keys.map(k=>rows.filter(r=>r[key]===k).length));
  }
  const list=rule?.counts ?? rule?.weights;
  ensure(Array.isArray(list) && list.length===keys.length && list.every(n=>Number.isFinite(n)&&n>=0)
    && !!rule.counts!==!!rule.weights, 'Invalid '+key+' quota.');
  if (rule.weights) return apportion(count,list);
  ensure(list.every(Number.isInteger) && list.reduce((a,b)=>a+b,0)===count,
    key+' counts must sum to '+count+'.');
  return list;
}

export function validateProfile(input,bank) {
  const s=validateSettings(structuredClone(input),bank);
  const p=s.policy;
  ensure(p && Object.keys(p).every(k=>Object.hasOwn(defaults,k)),'Unknown policy field.');
  ensure(p && ['course','certification','review'].includes(p.goal) &&
    Number.isSafeInteger(p.series) && p.series>=1 &&
    ['none','all','balanced','series'].includes(p.lessons) &&
    ['ask','fresh','preserve'].includes(p.reuse) && ['ask','replan'].includes(p.continuation),
    'Invalid goal, series, lesson coverage, reuse or continuation policy.');
  ensure(Array.isArray(p.relax) && new Set(p.relax).size===p.relax.length &&
    p.relax.every(k=>['lessons','answers','difficulty','scenarios'].includes(k)),
    'List only optional constraints in relaxation order.');
  for(const key of Object.keys(dimensions)) if(p[key]!=='bank') quota(p[key],key,[],s.count);
  domainTargets(s);
  delete s.rotation;
  delete s.answerTargets;
  return s;
}

function composition(s,rows) {
  return Object.fromEntries(Object.keys(dimensions).map(k=>[k,quota(s.policy[k],k,rows,s.count)]));
}

export function capacity(bank,s,length) {
  const rows=groups(bank,s.language), goals=domainTargets(s);
  return s.domains.map((d,i)=>{
    const candidates=rows.filter(r=>r.domain===d.id);
    const fresh=candidates.filter(r=>!r.uses).length;
    const min=d.min===undefined ? goals[i] : Math.ceil(d.min*s.count/100-1e-9);
    return {domain:d.id,target:goals[i],minimum:min,available:candidates.length,fresh,
      minimumReuse:Math.max(0,min*length-fresh)};
  });
}

// Each variable assigns one equivalence group to one exam. Bounds can span
// a single exam or the whole remaining series. No per-course constants.
function solve(rows,s,length,targets,relaxed,budget,seed,previous,limits) {
  const p=s.policy, goals=domainTargets(s);
  const constraints=[], used=new Map();
  const bound=(name,lo,hi)=>{
    const rule={name,lo,hi,selected:0,items:[]};
    constraints.push(rule);
    return rule;
  };
  const byLesson = Map.groupBy(rows,r=>r.lesson);
  const prior=countBy(previous,'lesson');
  const lessons=new Map();
  if(!relaxed.has('lessons') && p.lessons!=='none'){
    for(const [lesson,items] of byLesson){
      const domain=items[0].domain, i=s.domains.findIndex(d=>d.id===domain);
      if(!goals[i] && !s.domains[i].max) continue;
      const perExam=p.lessons==='all' ? [1,s.count] : [0,s.count];
      let across=p.lessons==='series' ? [Math.max(0,1-(prior[lesson]??0)),length*s.count] : null;
      if(p.lessons==='balanced'){
        ensure(items.every(r=>r.domain===domain) && s.domains[i].min===undefined,
          'Balanced lessons require fixed domain weights and one domain per lesson. Use all or series otherwise.');
        const n=[...byLesson.values()].filter(list=>list[0].domain===domain).length;
        const avg=goals[i]/n;
        perExam[0]=Math.floor(avg);perExam[1]=Math.ceil(avg);
        const total=(length+previous.length/s.count)*goals[i]/n, before=prior[lesson]??0;
        across=[Math.max(0,Math.floor(total)-before),Math.ceil(total)-before];
      }
      lessons.set(lesson,{perExam,series:across&&bound('series lesson '+lesson,...across)});
    }
  }
  const sorted=rows.map(r=>({...r,tie:sha256(seed+r.id)}));
  for(let f=0;f<length;f++){
    const competing=new Map();
    const total=bound('total',s.count,s.count);
    const domains=new Map(s.domains.map((d,i)=>[d.id,d.min===undefined ?
      bound(d.id,goals[i],goals[i]) :
      bound(d.id,Math.ceil(d.min*s.count/100-1e-9),Math.floor(d.max*s.count/100+1e-9))]));
    const lessonBounds=new Map([...lessons].map(([id,l])=>[id,bound('lesson '+id,...l.perExam)]));
    const mixes=Object.entries(targets).filter(([k,v])=>v&&!relaxed.has(k)).map(([key,values])=>
      [key,new Map(dimensions[key].map((v,i)=>[v,bound(key+' '+v,values[i],values[i])]))]);
    for(const r of sorted){
      const rules=[total,domains.get(r.domain)];
      // Equivalent wordings may come from different lessons or have different
      // metadata. Keep each as an option but share one slot in this exam.
      if(!competing.has(r.group))competing.set(r.group,{selected:0,hi:1,items:[]});
      rules.push(competing.get(r.group));
      if(lessons.has(r.lesson))rules.push(lessonBounds.get(r.lesson),lessons.get(r.lesson).series);
      for(const [key,map] of mixes)rules.push(map.get(r[key]));
      if(mixes.some(([key])=>r[key]==null))continue;
      const v={r,f,rules:rules.filter(Boolean),taken:false,blocked:false};
      for(const rule of v.rules)rule.items.push(v);

    }
  }
  const chosen=Array.from({length},()=>[]);
  const repeat=v=>Number(!!v.r.uses || !!used.get(v.r.group));
  const available=v=>!v.taken && !v.blocked && v.rules.every(rule=>rule.selected<rule.hi);
  const rank=v=>v.r.uses+(used.get(v.r.group)??0);
  const last=v=>used.get(v.r.group)?Infinity:v.r.last;
  function search(left){
    if(--limits.nodes<0 || Date.now()>limits.deadline)
      throw new Error('Search limit reached. Feasibility is unknown. Try a shorter horizon or fewer optional constraints.');
    let best=null, slack=Infinity;
    for(const rule of constraints){
      if(rule.selected>rule.hi)return false;
      const need=rule.lo-rule.selected;
      if(need<=0)continue;
      const possible=rule.items.filter(v=>available(v) && (left || !repeat(v)));
      if(possible.length<need)return false;
      if(possible.length-need<slack){best=possible;slack=possible.length-need;}
    }
    if(!best)return true;
    best.sort((a,b)=>rank(a)-rank(b)||last(a)-last(b)||a.r.tie.localeCompare(b.r.tie));
    // Forbid earlier alternatives at this depth to avoid permuting a set.
    const blocked=[];
    for(const v of best){
      const cost=repeat(v), group=v.r.group;
      v.taken=true;
      used.set(group,(used.get(group)??0)+1);
      v.rules.forEach(rule=>rule.selected++);
      chosen[v.f].push(v.r.id);
      if(search(left-cost))return true;
      chosen[v.f].pop();
      v.rules.forEach(rule=>rule.selected--);
      used.set(group,used.get(group)-1);
      v.taken=false;
      v.blocked=true;blocked.push(v);
    }
    blocked.forEach(v=>v.blocked=false);
    return false;
  }
  return search(budget)?chosen:null;
}


export function describeForm(rows,ids,s,targets,seen) {
  const index=new Map(rows.map(r=>[r.id,r]));
  const picked=ids.map(id=>index.get(id));
  ensure(picked.every(Boolean) && ids.length===s.count && new Set(ids).size===s.count,'Planned questions changed. Recompute the series.');
  ensure(new Set(picked.map(r=>r.group)).size===s.count,'Equivalent questions in one form.');
  const reused=picked.filter(r=>r.uses||seen.has(r.group)).length;
  picked.forEach(r=>seen.add(r.group));
  const actual=Object.fromEntries(Object.entries(dimensions).map(([key,keys])=>
    [key,keys.map(value=>picked.filter(r=>r[key]===value).length)]));
  return {reused,actual,lessons:countBy(picked,'lesson'),domains:countBy(picked,'domain'),
    deviations:Object.keys(dimensions).filter(k=>targets[k]&&targets[k].some((n,i)=>n!==actual[k][i]))};
}

export function planSeries(bank,settings,{length,seed,previousIds=[],pinned,authorized=[],limit=120000}={}) {
  const s=validateProfile(settings,bank), p=s.policy;
  length??=p.series;
  ensure(Number.isInteger(length)&&length>0&&length<=p.series,'Invalid series length.');
  ensure(!bank.lessons.some(l=>l.extractionIssues?.length) && bank.questions.every(q=>!q.active||q.review),
    'Review every active question and resolve extraction issues before simulation.');
  const rows=groups(bank,s.language), goals=domainTargets(s);
  const variants=groups(bank,s.language,true);
  const previous=new Map(bank.questions.map(q=>[q.id,q.lessonId]));
  const prior=previousIds.map(id=>({lesson:previous.get(id)}));
  const available=capacity(bank,s,length);
  ensure(rows.length>=s.count,'Insufficient conforming, distinct questions: need '+s.count+', have '+rows.length+'.');
  const missing=available.filter(d=>d.available<d.minimum);
  ensure(!missing.length,'Domain shortage: '+JSON.stringify(missing));
  ensure(rows.every(r=>s.domains.some(d=>d.id===r.domain)),'Review domain mappings before planning.');
  const targets=composition(s,rows);
    const limits={nodes:limit,deadline:Date.now()+8000};
  const minReuse=Math.max(0,s.count*length-rows.filter(r=>!r.uses).length,
    available.reduce((sum,d)=>sum+d.minimumReuse,0));
  const relaxable=p.reuse==='ask'?[]:p.relax.filter(k=>k==='lessons'?p.lessons!=='none':targets[k]);
  let forms, relaxed=[];
  if(pinned){
    ensure(pinned.length===length,'Invalid saved series length.');
    forms=pinned;
    relaxed=authorized;
  } else if(length===1 && p.lessons==='none' && !targets.difficulty && !targets.scenarios &&
    p.reuse!=='ask' && (!targets.answers || (p.relax.includes('answers') && p.reuse==='fresh')) &&
    s.domains.every(d=>d.min===undefined)){
    const result=selectQuestions(bank,{...s,answerTargets:targets.answers??undefined},seed??'simulation',rows.map(r=>r.id));
    forms=[result.questionIds];
    if(targets.answers && result.warnings.length)relaxed=['answers'];
  } else {
    ensure(s.count*length<=2500 && variants.length*length<=40000,
      'Search limit reached. Feasibility is unknown. Reduce the series horizon.');
    const upper=p.reuse==='ask'?0:s.count*length;
    // Search reuse cost first for "fresh", exact composition first for "preserve".
    function attempt(budget,n){
      const flexible=new Set(relaxable.slice(0,n));
      if(Date.now()>limits.deadline)throw new Error("Search limit reached. Feasibility is unknown.");
      const enabled=k=>!flexible.has(k);
      if(enabled('lessons') && p.lessons!=='none'){
        const unrepresented=bank.lessons.filter(l=>!variants.some(r=>r.lesson===l.id) &&
          !(p.lessons==='series'&&prior.some(r=>r.lesson===l.id)) && !s.domains.some((d,i)=>d.id===l.module&&!goals[i]));
        if(unrepresented.length)return false;
      }
      for(const [key,values] of Object.entries(targets)){
        if(!values||!enabled(key))continue;
        let floor=0;
        for(const [i,n] of values.entries()){
          const items=variants.filter(r=>r[key]===dimensions[key][i]);
          if(n>items.length)return false;
          floor+=Math.max(0,n*length-items.filter(r=>!r.uses).length);
        }
        if(floor>budget)return false;
      }
      forms=solve(variants,s,length,targets,flexible,budget,seed??'simulation',prior,limits);
      if(forms)relaxed=[...flexible];
      return !!forms;
    }
    if(p.reuse==='fresh'){
      for(let budget=minReuse;!forms&&budget<=upper;budget++)
        for(let n=0;n<=relaxable.length;n++)if(attempt(budget,n))break;
    } else {
      for(let n=0;!forms&&n<=relaxable.length;n++)
        for(let budget=minReuse;budget<=upper;budget++)if(attempt(budget,n))break;
    }
    ensure(forms,'No feasible series under the selected rules. Minimum reuse ≥ '+minReuse+
      '. Review length, quotas or reuse policy. Supply: '+JSON.stringify(available));
  }
  const seen=new Set();
  ensure(relaxed.every(k=>relaxable.includes(k)),'Unapproved quota relaxation.');
  const summaries=forms.map(ids=>describeForm(variants,ids,s,targets,seen));
  for(const form of summaries){
    ensure(form.deviations.every(k=>relaxed.includes(k)),'Saved form violates composition quotas.');
    ensure(s.domains.every((d,i)=>{
      const n=form.domains[d.id]??0;
      return d.min===undefined?n===goals[i]:n*100>=d.min*s.count-1e-8 && n*100<=d.max*s.count+1e-8;
    }),'Saved form violates domain quotas.');
    ensure(p.reuse!=='ask'||!form.reused,'Reuse requires a decision.');
  }
  if(!relaxed.includes('lessons') && p.lessons!=='none'){
    for(const l of bank.lessons){
      const lesson=variants.filter(r=>r.lesson===l.id);
      const d=s.domains.findIndex(x=>x.id===(lesson[0]?.domain??l.module));
      if(d>=0 && !goals[d] && !s.domains[d].max)continue;
      const counts=summaries.map(report=>report.lessons[l.id]??0);
      const before=prior.filter(r=>r.lesson===l.id).length;
      const sum=counts.reduce((a,b)=>a+b,before);
      if(p.lessons==='all') ensure(counts.every(Boolean),'Missing lesson '+l.id);
      if(p.lessons==='series') ensure(sum>0,'Missing series lesson '+l.id);
      if(p.lessons==='balanced'){
        const per=goals[d]/new Set(variants.filter(r=>r.domain===lesson[0]?.domain).map(r=>r.lesson)).size;
        const across=per*(length+prior.length/s.count);
        ensure(counts.every(n=>n>=Math.floor(per)&&n<=Math.ceil(per)) &&
          sum>=Math.floor(across+1e-9)&&sum<=Math.ceil(across-1e-9),'Unbalanced lesson '+l.id);
      }
    }
  }
  return {forms,summaries,targets,relaxed,available,reuseLowerBound:minReuse,
    minCorrect:Math.ceil(s.count*s.passingScore/100-1e-10),minutesPerQuestion:s.minutes/s.count};
}

export function selectForm(bank,settings,examId,plan) {
  const result=selectQuestions(bank,{...settings,answerTargets:plan.targets.answers??undefined},examId,plan.forms[0]);
  result.settings=settings;
  result.composition=plan.summaries[0];
  result.targets=plan.targets;
  if(!plan.targets.answers)result.typeDistribution.target=null;
  result.warnings=result.warnings.filter(w=>!w.startsWith('Answer-count') && settings.domains[0].min===undefined);
  if(plan.relaxed.length)result.warnings.push('Authorized relaxation: '+plan.relaxed.join(', '));
  if(result.reused)result.reuseReason='Selected under the saved coverage and reuse policy.';
  return result;
}
