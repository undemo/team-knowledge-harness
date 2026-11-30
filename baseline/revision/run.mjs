import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, renameSync, writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createAgent} from '../../agent/index.mjs';
import {events, folder, read} from './events.mjs';

const route = 'pearl-research/fp8', cache = 'results/semantic-revision';
mkdirSync(cache, {recursive:true});
mkdirSync(folder+'/runs', {recursive:true});
function save(file, value) {
  writeFileSync(file+'.tmp', JSON.stringify(value,null,2)+'\n');
  renameSync(file+'.tmp',file);
}

async function model(systemPrompt, message) {
  const agent = createAgent({systemPrompt});
  const modelId = agent.state.model.id;
  const digest = createHash('sha256').update(JSON.stringify([modelId,route,0,systemPrompt,message])).digest('hex');
  const path = cache+'/'+digest+'.json';
  if (existsSync(path)) return read(path);
  agent.onPayload = payload => ({...payload, temperature:0, provider:{only:[route],allow_fallbacks:false}});
  await agent.prompt(JSON.stringify(message));
  const last = agent.state.messages.at(-1);
  if (last.stopReason !== 'stop') throw new Error(last.errorMessage || last.stopReason);
  const raw = last.content.filter(p=>p.type==='text').map(p=>p.text).join('');
  const value = JSON.parse(raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g,''));
  const result = {value, tokens:last.usage.totalTokens, model:last.model, route, digest};
  save(path,result);
  return result;
}

async function pool(items, work, count=8) {
  const pending=items.entries(), results=[];
  await Promise.all(Array.from({length:count}, async()=>{
    for (const [i,item] of pending) results[i]=await work(item);
  }));
  return results;
}

const writePrompt = 'You are indexing historical answers at the time of writing. For each answer separately, record the minimal conditions for its conclusion to hold, using business aliases from the records, missing evidence if unresolved, and any independent support that could preserve it. Do not speculate about future events. Return a JSON object keyed by the provided IDs. Each value is one concise string, at most 45 words.';
const rankPrompt = 'Rank the supplied historical answers by probability that their substantive final answer must change after the new filing. Resolve references and scopes using the old records. Consider missing evidence, numeric implications, and independent grounds keeping an answer valid. Related wording alone is insufficient. Return just a JSON array of every supplied ID exactly once, most likely changed first.';
const reviewPrompt = 'Reanswer this single historical question using its old records and the newly arrived authoritative filing, which takes precedence within its scope. Return JSON {"answer":scalar,"reason":"one sentence with evidence and scope"}. For yes/no questions return true or false; for quantity questions use a number without units; for a person use just their surname. Return null if evidence is insufficient. Do not treat a missing fact as false.';

function lexical(history, query) {
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE VIRTUAL TABLE qa USING fts5(id UNINDEXED, body)');
  const add=db.prepare('INSERT INTO qa VALUES(?,?)');
  for(const h of history) add.run(h.id,[h.question,h.answer,h.note].filter(Boolean).join(' '));
  const terms=[...new Set(query.toLowerCase().match(/[a-z0-9]+/g))];
  const hits=db.prepare('SELECT id FROM qa WHERE qa MATCH ? ORDER BY rank,id')
    .all(terms.map(t=>'"'+t+'"').join(' OR ')).map(r=>r.id);
  db.close();
  return [...new Set([...hits,...history.map(h=>h.id)])];
}

async function keyedModel(prompt, input, ids, getIds) {
  const initial=await model(prompt,input);
  const valid=result=>JSON.stringify(getIds(result.value).sort())===JSON.stringify([...ids].sort());
  if(valid(initial)) return initial;
  const retry=await model(prompt,{...input,requiredAnswerIds:ids,instruction:'Use only the exact answer IDs listed here, never source IDs.'});
  assert(valid(retry),'invalid answer IDs after clarification');
  return {...retry,initial,tokens:initial.tokens+retry.tokens};
}

const split=process.argv[2] || 'dev';
const batch=events().filter(e=>e.split===split);
assert(batch.length,'choose dev, test, public or replay');
const archives=await pool(batch,async e=>{
  const history=e.history.map(({id,question,answer,citations})=>({id,question,answer,citations}));
  const old={project:e.project,records:e.docs};
  const write=await keyedModel(writePrompt,{...old,history},history.map(h=>h.id),Object.keys);
  const enriched=history.map(h=>({...h,note:write.value[h.id]}));
  const lex=lexical(history,e.update.text), lexNotes=lexical(enriched,e.update.text);
  const citation=history.map(h=>({id:h.id,n:h.citations.filter(c=>e.update.links.includes(c)).length}))
    .filter(h=>h.n).sort((a,b)=>b.n-a.n).map(h=>h.id);
  const cited=history.map(h=>({...h,note:h.citations.map(id=>e.docs[id]).join(' ')}));
  const copied=lexical(cited,e.update.text);
  const ranks={}, orders={citation,bm25:lex,bm25Notes:lexNotes,bm25Cited:copied};
  for (const [key,candidates,ids] of [['reverse',history,lex],['notes',enriched,lexNotes],['cited',history,copied]]) {
    for(const limit of key==='cited' ? [6] : [6,8]) {
      const selected=candidates.filter(h=>ids.slice(0,limit).includes(h.id));
      const r=await keyedModel(rankPrompt,{...old,update:e.update,history:selected},selected.map(h=>h.id),v=>[...v]);
      ranks[key+limit]=r;
      orders[key+limit]=r.value;
    }
  }
  return {project:e.project, history, write, ranks, orders, reviews:{}};
});
const tasks=batch.flatMap((e,i)=>archives[i].history.map(h=>({e,i,h})));
await pool(tasks,async({e,i,h})=>{
  const review=await model(reviewPrompt,{project:e.project,records:e.docs,update:e.update,history:h});
  assert(Object.hasOwn(review.value,'answer'));
  archives[i].reviews[h.id]=review;
});
save(folder+'/runs/'+split+'.json',archives);
console.log(split,archives.length,'events',tasks.length,'independent reviews');
