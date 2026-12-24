import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gardenNames,visibleFamily,wifeOffset} from '../../src/fardan3d/lineage.ts';
import {roseIndex} from '../../src/fardan3d/tree/roses.ts';

function registry(){
  return {rootKey:'r',people:new Map([
    ['r',{key:'r',gender:'m',name:'أ',photo:'male.webp',childrenKeys:['f','s'],spouses:[
      {name:'ب',id:'a',personKey:'f',isFromFamily:true},
      {name:'ج',id:'b',isFromFamily:false,photo:'hidden.webp'},
      {name:'د',id:'c',isFromFamily:false}]}],
    ['f',{key:'f',name:'ب',parentKey:'r',gender:'f',photo:'hidden.webp',childrenKeys:['d']}],
    ['s',{key:'s',name:'هـ',parentKey:'r',gender:'m',childrenKeys:[]}],
    ['d',{key:'d',name:'و',parentKey:'f',gender:'m',childrenKeys:[]}]
  ])};
}
test('إخفاء الفروع والزوجات عند العودة لوضع الزائر، دون تعديل سجل الموقع',()=>{
  const source=registry(),original=structuredClone(source);
  const family=visibleFamily(source,false);
  assert.equal(family.get('f').photo,null);
  assert.equal(family.get('r').photo,'male.webp');
  assert.deepEqual(gardenNames(family).map(b=>[b.name,b.anchor]),[['ج','r'],['د','r'],['ب','f']]);
  const guest=visibleFamily(source,true);
  assert.deepEqual(gardenNames(guest),[]);
  assert.deepEqual(guest.get('r').childrenKeys,['s']);
  assert.deepEqual(guest.get('r').spouses,[]);
  assert.deepEqual([...guest.keys()],['r','s']);
  assert.deepEqual(source,original);
});
test('ثبات اللون عند تغيير ترتيب الزوجات وتوافر الألوان الستة',()=>{
  const source=registry();
  const colors=()=>Object.fromEntries(gardenNames(visibleFamily(source,false)).map(b=>[b.name,roseIndex(b.id)]));
  const original=colors();
  source.people.get('r').spouses.reverse();
  assert.deepEqual(colors(),original);
  assert.equal(new Set(Array.from({length:60},(_,n)=>roseIndex('id'+n))).size,6);
});

import {searchFamilyMembers} from '../../src/data/treeManager.ts';
import {between,descendants} from '../../src/fardan3d/journeys/routes.ts';
import {corolla,ROSE_COLORS} from '../../src/fardan3d/tree/roses.ts';
import fs from 'node:fs';

test('الزائر: لا نساء في البحث ولا الرحلات، ولا يُستدل عليهن من الملاحظات',()=>{
  const source=registry();
  source.people.get('s').note='أمه نرجس';source.people.get('s').mother={name:'نرجس'};
  const guest=visibleFamily(source,true);
  assert.deepEqual(searchFamilyMembers('نرجس',guest,99,{excludeFemales:true}),[]);
  assert.deepEqual(searchFamilyMembers('ج',guest,99,{excludeFemales:true}),[]);
  assert.deepEqual(descendants(guest,'r',Infinity).keys,['r','s']);
  assert.equal(between(guest,'s','f'),null);
  assert.equal(between(guest,'s','d'),null);
  assert.ok(![...guest.values()].some(p=>JSON.stringify(p).includes('نرجس')||JSON.stringify(p).includes('hidden.webp')));
});
test('العائلة: رحلات النساء تتبع الروابط المسجّلة، وبلا أي صورة لهن',()=>{
  const family=visibleFamily(registry(),false);
  assert.deepEqual(descendants(family,'r',Infinity).keys,['r','f','d','f','r','s']);
  assert.equal(between(family,'f','s').summary,'ب وهـ أخت وأخ من الأب');
  assert.equal(between(family,'f','d').summary,'ب والدة و');
  assert.ok(!JSON.stringify([...family.values()]).includes('hidden.webp'));
});
test('الزوجات: من لها سجل لا تتكرر، ولو كان سجلها مخفياً، والترتيب هو المعتمد',()=>{
  const source=registry();
  const names=()=>gardenNames(visibleFamily(source,false)).filter(b=>b.wife).map(b=>[b.name,b.order]);
  assert.deepEqual(names(),[['ج',0],['د',1]]);
  source.people.get('f').deleted=true;
  assert.deepEqual(names(),[['ج',0],['د',1]]);
  assert.ok(!gardenNames(visibleFamily(source,false)).some(b=>b.name==='ب'));
});
test('إضافة امرأة أو تعديل اسمها ينعكس وحده، ولا يغيّر لون غيرها',()=>{
  const source=registry();
  const before=new Map(gardenNames(visibleFamily(source,false)).map(b=>[b.id,roseIndex(b.id)]));
  source.people.set('n',{key:'n',name:'جديدة',parentKey:'r',gender:'f',childrenKeys:[]});
  source.people.get('r').childrenKeys.unshift('n');
  source.people.get('f').name='اسم آخر';
  const after=gardenNames(visibleFamily(source,false));
  assert.ok(after.some(b=>b.name==='جديدة')&&after.some(b=>b.name==='اسم آخر'));
  for(const b of after)if(before.has(b.id))assert.equal(roseIndex(b.id),before.get(b.id));
});
test('توزيع الألوان متوازن على آلاف المعرّفات',()=>{
  const n=Array(ROSE_COLORS).fill(0);
  for(let i=0;i<6000;i++)n[roseIndex('am_'+(i*7919).toString(36)+'x')]++;
  assert.ok(Math.min(...n)>700&&Math.max(...n)<1300,n.join());
});
test('الورود البعيدة خفيفة، والتفصيلية وحدها تتفتّح',()=>{
  const triangles=g=>g.index.count/3;
  const far=corolla('far'),near=corolla('near'),bloom=corolla('bloom');
  assert.ok(triangles(far)<=150,'بعيدة '+triangles(far));
  assert.ok(triangles(near)<=700,'قريبة '+triangles(near));
  assert.ok(triangles(bloom)>50000);
  assert.ok(bloom.morphAttributes.position&&!far.morphAttributes.position);
  assert.ok([far,near,bloom].every(g=>g.getAttribute('position').array.every(Number.isFinite)));
});
test('العرض مرتبط بحالة العائلة وحدها، ولا أزرار ألوان تجريبية',()=>{
  const app=fs.readFileSync('src/App.tsx','utf8'),at=app.indexOf('<Section3DHost');
  assert.match(app.slice(at,at+200),/restricted=\{!isFamilyMember\}/);
  assert.ok(!/roseIndex|shades/.test(fs.readFileSync('src/fardan3d/FardanJourney.tsx','utf8')));
});
test('ورود زوجات الرجل الواحد لا تتداخل',()=>{
  const at=Array.from({length:4},(_,i)=>wifeOffset(i));
  for(let i=0;i<4;i++)for(let j=0;j<i;j++)assert.ok(Math.hypot(...at[i].map((v,k)=>v-at[j][k]))>.88,i+' و'+j);
});
test('سطر البحث: المرأة وردة دائماً، ولا تصل صورتها ولا وجه افتراضي إلى مكوّن الصور',()=>{
  const row=fs.readFileSync('src/fardan3d/PersonRow.tsx','utf8');
  assert.match(row,/const woman = !!wife \|\| person\.gender === 'f'/);
  assert.match(row,/\{woman \? \(\s*<Rose[^]*?\) : \(\s*<MemberAvatar/);
  assert.equal(row.split('<MemberAvatar').length,2);
});
