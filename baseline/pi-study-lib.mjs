import { createAgent } from '../agent/index.mjs';
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

export const out = 'docs/experiments/pi-bm25/artifacts';
export const cache = 'results/pi-study-deepseek';
mkdirSync(cache,{recursive:true});
export const json = path => JSON.parse(readFileSync(path,'utf8'));
export function save(path, value) {
  writeFileSync(path+'.tmp',JSON.stringify(value,null,2)+'\n');
  renameSync(path+'.tmp',path);
}
export async function cached(path, fn) {
  if (existsSync(path)) return json(path);
  const value = await fn();
  save(path,value);
  return value;
}
export async function parallel(items, fn, workers=4) {
  const pending=items.entries();
  const results=[];
  await Promise.all(Array.from({length:workers},async()=>{
    for(const [i,item] of pending) results[i]=await fn(item,i);
  }));
  return results;
}
export function parquet(query) {
  return JSON.parse(execFileSync('./.tools/duckdb',['-noheader','-list','-c',
    'SELECT to_json(list(r)) FROM ('+query+') r'],{maxBuffer:32e6}));
}
export async function pi(systemPrompt, prompt, tools=[]) {
  const agent=createAgent({systemPrompt,tools});
  await agent.prompt(prompt);
  const msgs=agent.state.messages.filter(m=>m.role==='assistant');
  const last=msgs.at(-1);
  if(last?.stopReason!=='stop') throw new Error(last?.errorMessage || 'Incomplete Pi response');
  return {text:last.content.filter(p=>p.type==='text').map(p=>p.text).join(''),
    tokens:msgs.reduce((s,m)=>s+m.usage.totalTokens,0),calls:msgs.length,model:last.model};
}
export function parse(text) {return JSON.parse(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g,''));}
export async function api(path,body) {
  const res=await fetch('https://openrouter.ai/api/v1/'+path,{method:'POST',headers:{
    Authorization:'Bearer '+process.env.OPENROUTER_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!res.ok) throw new Error(res.status+' '+await res.text());
  return res.json();
}
export async function embed(texts) {
  const r=await api('embeddings',{model:'baai/bge-m3',input:texts});
  return r.data.sort((a,b)=>a.index-b.index).map(({embedding:v})=>{
    const norm=Math.hypot(...v);
    return v.map(x=>x/norm);
  });
}
export const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
export const order=scores=>scores.map((s,i)=>({s,i})).sort((a,b)=>b.s-a.s).map(x=>x.i);
