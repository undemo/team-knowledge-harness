import {events, folder, read} from './events.mjs';

const event=events().find(e=>e.split==='replay');
const [run]=read(folder+'/runs/replay.json');
const k=Number(process.argv[2] ?? 3);
const selected=run.orders.reverse8.slice(0,k);
console.log(event.update.text);
for(const id of selected) {
  const h=run.history.find(item=>item.id===id);
  const review=run.reviews[id].value;
  console.log('\n'+h.question+'\n旧答：'+h.answer+'\n复核：'+JSON.stringify(review.answer)+' — '+review.reason);
}
console.log('\n本次复核 '+selected.length+' 条，其余 '+(run.history.length-selected.length)+' 条沿用旧答。');
