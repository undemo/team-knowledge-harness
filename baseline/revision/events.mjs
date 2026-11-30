import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

export const folder = 'docs/experiments/semantic-revision';
export const read = name => JSON.parse(readFileSync(name, 'utf8'));
export const kinds = ['replace', 'exception', 'withdraw', 'fill'];
const projects = 'Alder Birch Cedar Dogwood Elm Fir Grove Hazel Iris Juniper Kauri Laurel Maple Nettle Olive Pine Quince Rowan Spruce Tamarack Umbra Violet Willow Xenia Yarrow Zinnia Acacia Beech Cypress Dahlia Ebony Fern'.split(' ');
const topics = [
  ['partner launch', 'seats'], ['sample shipment', 'crates'], ['travel booking', 'nights'],
  ['trial extension', 'days'], ['equipment checkout', 'devices'], ['test deployment', 'workers'],
  ['archive export', 'bundles'], ['onsite visit', 'guests'],
];
const groups = ['resellers', 'regional cooperatives', 'research partners', 'field offices'];
const desks = ['Copper', 'Silver', 'Amber', 'Sable', 'Ivory', 'Teal', 'Cobalt', 'Ochre'];

export function rows(project, questions) {
  return questions.map(([question, before, after, citations, answer], i) => {
    const id = createHash('sha256').update(project + '/' + i).digest('hex').slice(0, 6);
    return {id, question, before, after, citations, answer: answer ?? String(before ?? 'Insufficient evidence')};
  }).sort((a,b) => a.id.localeCompare(b.id));
}

function synthetic(i) {
  const project = projects[i], kind = kinds[i % 4], block = Math.floor(i / 4);
  const [topic, unit] = topics[(block + i % 4) % topics.length];
  const group = groups[(block + i % 4) % 4], desk = desks[(block * 3 + i % 4) % 8];
  const low = 18 + i, high = low + 9, probe = low + 5, fixed = high + 8;
  const owner = ['Mori', 'Patel', 'Chan', 'Diaz', 'Bell'][i % 5];
  const normal = 'ordinary walk-ins', pinned = 'legacy subscribers';
  const base = (i % 2 ? high : low), next = (i % 2 ? low : high);
  const docs = {
    M: `The internal name of the ${group} program is ${desk} desk. Ordinary walk-ins and legacy subscribers are separate programs.`,
    P: `For ${topic}, the standing allowance without additional approval is ${base} ${unit} per request. It applies unless a program has separate terms. Requests above their applicable allowance need sign-off.`,
    L: `The independent grandfathered agreement guarantees legacy subscribers an allowance of exactly ${fixed} ${unit} per request.`,
    V: `Voucher V7 independently preapproves a single ${probe}-${unit} request for ${group}, even if it exceeds their usual allowance.`,
    S: `The ${topic} sign-off officer is ${owner}. The response target on escalations is 48 hours.`,
  };
  let text, links = [];
  // New filings can amend a source, add an exception, withdraw a rider or complete a missing schedule.
  const existingRider = kind === 'withdraw' ? next : kind === 'fill' ? null : base;
  switch (kind) {
    case 'replace':
      text = `Replace the standing ${topic} allowance in P with ${next} ${unit}; separate agreements still apply.`;
      links = ['P']; break;
    case 'exception':
      text = `Approved local variance: the ${desk} desk may now clear ${next} ${unit} per ${topic} request without escalation. This is its new ceiling.`;
      break;
    case 'withdraw':
      docs.R = `Temporary rider R sets the ${desk} desk allowance for ${topic} at ${next} ${unit} instead of the standing allowance.`;
      text = `The board rescinds rider R for the ${desk} desk effective immediately. Underlying standing terms apply again.`;
      links = ['R']; break;
    case 'fill':
      docs.R = `The ${desk} desk has its own signed allowance schedule for ${topic}. The filing has no value attached yet. Do not apply the standing ceiling to this desk.`;
      text = `The signed attachment for the ${desk} desk has arrived. Its unassisted ${topic} limit is ${next} ${unit} per request.`;
      break;
  }
  const before = {member: existingRider, walk:base};
  const after = {member:kind === 'withdraw' ? base : next, walk:kind === 'replace' ? next : base};
  const allowed = (value, n) => value === null ? null : value >= n;
  const refs = ['M', docs.R ? 'R' : 'P'];
  const q = (question, fn, citations, render) =>
    [question, fn(before), fn(after), citations, fn(before) === null ? 'The required schedule is missing.' : render(fn(before))];
  const quantity = n => `The allowance is ${n} ${unit}.`;
  const decision = b => b ? 'Yes, this request can proceed.' : 'No, further approval is required.';
  const history = rows(project, [
    q(`What is the usual ${topic} allowance for ${group}, in ${unit}?`, s=>s.member, refs, quantity),
    q(`Can ${group} arrange ${probe} ${unit} without officer sign-off or a voucher?`, s=>allowed(s.member,probe), refs, decision),
    q(`How many ${unit} can ${normal} request without sign-off?`, s=>s.walk, ['P'], quantity),
    q(`How many ${unit} does the agreement reserve for ${pinned}?`, ()=>fixed, ['L'], quantity),
    q(`With voucher V7, can ${group} proceed with this ${probe}-${unit} request?`, ()=>true, ['V',...refs], decision),
    q(`Who signs off on excess ${topic} requests?`, ()=>owner, ['S'], s=>s),
    q(`What is the escalation response target for ${topic}, in hours?`, ()=>48, ['S'], n=>`${n} hours.`),
    q(`Can ${group} obtain one ${unit.slice(0,-1)} on standard paperwork without using a voucher?`, s=>allowed(s.member,1), refs, decision),
  ]);
  return {project, split:i<8?'dev':'test', kind, docs, update:{text,links}, history};
}

export function events() {
  return [...projects.map((_,i)=>synthetic(i)), ...read(folder+'/source-events.json').map(e=>({
    ...e, history:rows(e.project, e.history),
  }))];
}
