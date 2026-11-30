import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const url = 'http://127.0.0.1:19268';
const index = '/erb-684';
async function request(path, method = 'GET', body, ndjson = false) {
  const res = await fetch(url + path, { method,
    headers: {'content-type': ndjson ? 'application/x-ndjson' : 'application/json'},
    body: ndjson ? body : JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw Error(JSON.stringify(json));
  return json;
}

async function indexDocuments() {
  if ((await fetch(url + index, {method:'HEAD'})).status === 404) {
    await request(index, 'PUT', {
      settings:{index:{number_of_shards:1,number_of_replicas:0},analysis:{analyzer:{default:{type:'standard'}}}},
      mappings:{properties:{dataset_doc_uuid:{type:'keyword'}, text:{type:'text',analyzer:'standard'}}}
    });
  }
  const db = new DatabaseSync('data/search.sqlite', { readOnly:true });
  let batch = [], count = 0;
  async function flush() {
    const res = await request(index+'/_bulk?filter_path=errors,items.*.error','POST',batch.join('\n')+'\n',true);
    if (res.errors) throw Error(JSON.stringify(res).slice(0,2000));
    batch = [];
  }
  for (const {id,title,body} of db.prepare('SELECT id,title,body FROM docs ORDER BY rowid').iterate()) {
    batch.push(JSON.stringify({index:{_id:id}}), JSON.stringify({dataset_doc_uuid:id,text:title+'\n\n'+body}));
    if (++count % 500 === 0) await flush();
    if (count % 50000 === 0) console.log('Indexed',count);
  }
  if (batch.length) await flush();
  db.close();
  await request(index+'/_refresh','POST');
}
if (process.argv.includes('--index')) await indexDocuments();
const {count} = await request(index+'/_count');
if (count !== 511958) throw Error('Incomplete index: '+count);
const questions = JSON.parse(execFileSync('./.tools/duckdb',['-noheader','-list','-c',
  "SELECT to_json(list(q ORDER BY question_id)) FROM (SELECT question_id, question, question_type, expected_doc_ids FROM 'data/questions.parquet') q"]));
const published = new Map(readFileSync('data/official-answers_bm25.jsonl','utf8').trimEnd().split('\n')
  .map(line=>{const r=JSON.parse(line);return [r.question_id,r.document_ids]}));
const rows = [];
for (const q of questions) {
  const resp = await request(index+'/_search','POST',{
    query:{match:{text:{query:q.question}}},size:10,_source:['dataset_doc_uuid']});
  if (resp.timed_out || resp._shards.failed) throw Error('Incomplete search: '+q.question_id);
  const ids = resp.hits.hits.map(hit=>hit._source.dataset_doc_uuid);
  const official = published.get(q.question_id);
  const gold = new Set(q.expected_doc_ids);
  const recall = hits => gold.size ? [...gold].filter(id=>hits.includes(id)).length/gold.size : null;
  rows.push({question_id:q.question_id,type:q.question_type,document_ids:ids,expected:[...gold],
    recall:recall(ids),publishedRecall:recall(official),sameSet:ids.length===official.length && ids.every(id=>official.includes(id)),
    sameOrder:JSON.stringify(ids)===JSON.stringify(official)});
}
function summarize(rows) {
  const rated = rows.filter(r=>r.recall!==null);
  const avg = field=>rated.length ? rated.reduce((s,r)=>s+r[field],0)/rated.length : null;
  return {queries:rows.length,scored:rated.length,recall:avg('recall'),publishedRecall:avg('publishedRecall'),
    sameSet:rows.filter(r=>r.sameSet).length,sameOrder:rows.filter(r=>r.sameOrder).length};
}
const summary = {engine:(await request('/')).version,documents:count,overall:summarize(rows),
  byType:Object.fromEntries(Object.entries(Object.groupBy(rows,r=>r.type)).map(([k,v])=>[k,summarize(v)]))};
writeFileSync('results/opensearch-bm25.jsonl',rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
writeFileSync('results/opensearch-metrics.json',JSON.stringify(summary,null,2)+'\n');
console.log(summary.overall);
