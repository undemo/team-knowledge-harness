import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {events, folder, kinds, read} from './events.mjs';

const data=events(), budgets=[0,1,2,3,4,6,8];
const runs=new Map(['dev','test','public','replay'].flatMap(split=>read(folder+'/runs/'+split+'.json')).map(r=>[r.project,r]));
const methods=Object.keys(runs.values().next().value.orders);

function measure(e, method, k) {
  const run=runs.get(e.project);
  const order=method==='full' ? e.history.map(h=>h.id) : run.orders[method];
  const selected=new Set(order.slice(0,k));
  const enriched=['bm25Notes','notes6','notes8'].includes(method);
  const rerank=k>0 && Object.hasOwn(run.ranks,method);
  const out={events:1,changed:0,stable:0,missed:0,stale:0,misupdated:0,reviewed:selected.size,
    gapChanged:0,gapMissed:0,unlinkedChanged:0,unlinkedMissed:0,
    writeCalls:enriched ? 1+Number(!!run.write.initial) : 0,rankCalls:rerank ? 1+Number(!!run.ranks[method].initial) : 0,reviewCalls:selected.size,
    writeTokens:enriched ? run.write.tokens : 0,rankTokens:rerank ? run.ranks[method].tokens : 0,
    reviewTokens:0,
    citedTextBytes:method.toLowerCase().includes('cited') ? e.history.reduce((n,h)=>
      n+Buffer.byteLength(h.citations.map(id=>e.docs[id]).join(' ')),0) : 0,
    noteBytes:enriched ? Buffer.byteLength(JSON.stringify(run.write.value)) : 0};
  for(const h of e.history) {
    const changed=h.before!==h.after, seen=selected.has(h.id), r=run.reviews[h.id];
    assert(Object.hasOwn(r.value,'answer'));
    const final=seen ? r.value.answer : h.before;
    out.reviewTokens+=seen ? r.tokens : 0;
    if(changed) {
      out.changed++;
      out.missed+=!seen;
      out.stale+=final!==h.after;
      if(h.before===null) {out.gapChanged++; out.gapMissed+=!seen;}
      if(!e.update.links.some(c=>h.citations.includes(c))) {out.unlinkedChanged++; out.unlinkedMissed+=!seen;}
    } else {
      out.stable++;
      out.misupdated+=final!==h.after;
    }
  }
  out.tokens=out.writeTokens+out.rankTokens+out.reviewTokens;
  return out;
}

function total(xs) {
  return Object.fromEntries(Object.keys(xs[0]).map(key=>[key,xs.reduce((s,x)=>s+x[key],0)]));
}
function curve(subset) {
  return [...methods,'full'].flatMap(method=>(method==='full'?[8]:budgets).map(k=>({
    method,k,...total(subset.map(e=>measure(e,method,k))),
  })));
}
function paired(subset,left,right) {
  const pairs=subset.map(e=>[measure(e,left,2),measure(e,right,2)]);
  let seed=20261130;
  function sample() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return pairs[Math.floor(pairs.length*seed/2**32)];
  }
  function diff(p) {
    let delta=0, n=0;
    for(const [a,b] of p) {delta+=a.missed-b.missed; n+=a.changed;}
    return 100*delta/n;
  }
  const draws=Array.from({length:10000},()=>diff(pairs.map(sample))).sort((a,b)=>a-b);
  return {left,right,deltaMissPercentagePoints:diff(pairs),percentile95:[draws[249],draws[9749]]};
}
const test=data.filter(e=>e.split==='test');
const summary={splits:Object.fromEntries(['dev','test','public','replay'].map(split=>[split,curve(data.filter(e=>e.split===split))])),
  testKinds:Object.fromEntries(kinds.map(kind=>[kind,curve(test.filter(e=>e.kind===kind)).filter(x=>x.k===2)])),
  paired:[paired(test,'notes6','reverse6'),paired(test,'notes8','reverse8')]};
writeFileSync(folder+'/metrics.json',JSON.stringify(summary,null,2)+'\n');
writeFileSync(folder+'/labels.json',JSON.stringify(data.map(({project,split,kind,history})=>({
  project,split,kind,answers:history.map(({id,question,before,after})=>({id,question,before,after})),
})),null,2)+'\n');
console.table(summary.splits.test.filter(r=>r.k===2||r.method==='full').map(({method,missed,stale,misupdated,reviewed,tokens})=>({method,missed,stale,misupdated,reviewed,tokens})));
