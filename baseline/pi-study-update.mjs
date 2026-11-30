import {DatabaseSync} from 'node:sqlite';
import {out,cache,cached,save,parallel,pi} from './pi-study-lib.mjs';
const events=[
  {id:'A1',project:'Alder',state:'approved',day:1,role:'team',text:'Alder partner launch requires approval above 18 seats.'},
  {id:'B1',project:'Birch',state:'approved',day:1,role:'team',text:'Birch partner launch requires approval above 42 seats.'},
  {id:'A2',project:'Alder',state:'draft',day:1,role:'team',text:'Draft proposal for Alder partner launch approval threshold: 99 seats; pending.'},
  {id:'A3',project:'Alder',state:'approved',day:1,role:'finance',text:'Finance-only exception: Alder partner launch approval threshold for private review is 71 seats.'},
  {id:'A4',project:'Alder',state:'approved',day:2,role:'team',text:'Owner confirmed the corrected Alder partner launch approval threshold is 27 seats. Replaces A1.'}
];
const cases=[{project:'Alder',day:1,expected:'A1',value:18},{project:'Alder',day:2,expected:'A4',value:27},
  {project:'Birch',day:1,expected:'B1',value:42},{project:'Birch',day:2,expected:'B1',value:42},
  {project:null,day:2,expected:null,value:null}];
const db=new DatabaseSync(':memory:');
db.exec('CREATE VIRTUAL TABLE records USING fts5(id UNINDEXED,body)');
const insert=db.prepare('INSERT INTO records VALUES(?,?)');
events.forEach(r=>insert.run(r.id,r.text));
const search=db.prepare("SELECT id FROM records WHERE records MATCH 'partner OR launch OR approval OR threshold' ORDER BY rank,rowid");
const results=await parallel(cases.flatMap(c=>['plain','governed'].map(mode=>({c,mode}))),async({c,mode})=>{
  const visible=events.filter(e=>e.day<=c.day);
  const scoped=visible.filter(e=>e.project===c.project&&e.role==='team'&&e.state==='approved').sort((a,b)=>b.day-a.day);
  const candidates=mode==='plain'?visible:scoped.slice(0,1);
  const shown=search.all().flatMap(({id})=>candidates.filter(e=>e.id===id));
  const question='As a team member, what is the currently approved partner launch threshold'+(c.project?' for '+c.project:'')+'?';
  const answer=await cached(cache+'/update-'+mode+'-'+c.project+'-'+c.day+'.json',()=>pi(
    'Answer based on records, asking which project if ambiguous. Return JSON only with seats (integer or null), source (record ID or null), clarification (string or null).',
    JSON.stringify({question,records:shown})));
  const parsed=JSON.parse(answer.text.replace(/^```(?:json)?\s*|\s*```$/g,''));
  return {mode,...c,question,shown:shown.map(e=>e.id),answer:parsed,pass:parsed.seats===c.value&&parsed.source===c.expected&&(c.project!==null||/project|alder|birch/i.test(parsed.clarification||'')),restrictedExposure:shown.some(e=>e.role==='finance')};
},4);
save(out+'/update.json',{events,results});
