import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { createReadStream, unlinkSync, existsSync, renameSync, writeFileSync } from 'node:fs';

const duck = process.env.DUCKDB || './.tools/duckdb';
const indexPath = 'data/search.sqlite';

// JSONL records end at LF. Some source texts contain Unicode line separators.
async function* records(path) {
  let tail = '';
  for await (const chunk of createReadStream(path, { encoding: 'utf8' })) {
    const lines = (tail + chunk).split('\n');
    tail = lines.pop();
    for (const line of lines) yield JSON.parse(line);
  }
  if (tail) yield JSON.parse(tail);
}

async function buildIndex() {
  const db = new DatabaseSync(indexPath + '.tmp');
  db.exec(`DROP TABLE IF EXISTS docs;
    CREATE VIRTUAL TABLE docs USING fts5(id UNINDEXED, source UNINDEXED, title, body);
    BEGIN`);
  const insert = db.prepare('INSERT INTO docs VALUES(?,?,?,?)');
  const exportPath = 'data/corpus.tmp.jsonl';
  execFileSync(duck, ['-c', "SET threads=1; COPY (SELECT doc_id,source_type,title,content FROM 'data/documents.parquet') TO 'data/corpus.tmp.jsonl' (FORMAT JSON)"]);
  let count = 0;
  for await (const doc of records(exportPath)) {
    insert.run(doc.doc_id, doc.source_type, doc.title, doc.content);
    if (++count % 50000 === 0) console.log('Indexed', count);
  }
  unlinkSync(exportPath);
  db.exec("COMMIT; CREATE VIRTUAL TABLE vocab USING fts5vocab(docs,'row')");
  db.close();
  renameSync(indexPath + '.tmp', indexPath);
}

if (!existsSync(indexPath)) await buildIndex();
const db = new DatabaseSync(indexPath, { readOnly: true });
const lookup = db.prepare('SELECT doc FROM vocab WHERE term=?');
const search = db.prepare(`SELECT id,source,title,snippet(docs,3,'','',' … ',48) AS passage
  FROM docs WHERE docs MATCH ? ORDER BY bm25(docs,0,0,2,1),rowid LIMIT 10`);
function retrieve(question) {
  const words = [...new Set(question.toLowerCase().match(/[a-z0-9]+/g))];
  const terms = words.map(term => [term, lookup.get(term)?.doc])
    .filter(([, df]) => df).sort((a,b) => a[1] - b[1]).slice(0, 6);
  return terms.length ? search.all(terms.map(([term]) => '"' + term + '"').join(' OR ')) : [];
}

if (process.argv.length > 2) {
  console.log(JSON.stringify(retrieve(process.argv.slice(2).join(' ')), null, 2));
} else {
  const questions = JSON.parse(execFileSync(duck, ['-noheader', '-list', '-c',
    "SELECT to_json(list(q ORDER BY question_id)) FROM 'data/questions.parquet' q"], {maxBuffer: 16e6}));
  const rows = questions.map(q => {
    const hits = retrieve(q.question);
    const gold = new Set(q.expected_doc_ids);
    const found = new Set(hits.filter(h => gold.has(h.id)).map(h => h.id)).size;
    return {id:q.question_id, type:q.question_type, question:q.question, hits,
      expected:[...gold], recall10:gold.size ? found/gold.size : null,
      hit10:gold.size ? Number(found > 0) : null};
  });
  function summarize(rows) {
    const scored = rows.filter(r => r.recall10 !== null);
    const mean = key => scored.length ? scored.reduce((s,r) => s+r[key],0)/scored.length : null;
    return {questions:rows.length, scored:scored.length, recall10:mean('recall10'), hit10:mean('hit10')};
  }
  const report = {documents:db.prepare('SELECT count(*) n FROM docs').get().n,
    overall:summarize(rows), byType:Object.fromEntries(Object.entries(Object.groupBy(rows,r=>r.type))
      .map(([type,subset])=>[type,summarize(subset)]))};
  writeFileSync('results/retrieval.jsonl', rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
  writeFileSync('results/metrics.json', JSON.stringify(report,null,2)+'\n');
  console.log(report);
}
