import {test} from 'node:test';
import assert from 'node:assert/strict';
import {visibleFamily,lineage} from '../../src/fardan3d/lineage.ts';
const data = [
  ['root',null,['a','b','deleted','wrong','f']],
  ['a','root',['c']], ['b','root',[]], ['c','a',[]],
  ['deleted','root',[],true], ['wrong','other',[]],
  ['f','root',['d']], ['d','f',[]],
];
const registry = {rootKey:'root', people:new Map(data.map(([key,parentKey,childrenKeys,deleted])=>
  [key,{key,name:'اسم مكرر',gender:key==='f'?'f':'m',parentKey,childrenKeys,deleted}]))};
test('المسار يعتمد على معرّف الأب حتى لو تكررت الأسماء',()=>{
  const people=visibleFamily(registry,true);
  assert.deepEqual([...people.keys()],['root','a','c','b']);
  assert.deepEqual(lineage(people,'c').map(p=>p.key),['root','a','c']);
  assert.deepEqual(lineage(people,'d'),[]);
});
test('وضع العائلة يتيح الفرع المخفي ويحجب المحذوف والربط غير المتطابق',()=>{
  const people=visibleFamily(registry,false);
  assert.deepEqual([...people.keys()],['root','a','c','b','f','d']);
  assert.deepEqual(lineage(people,'d').map(p=>p.key),['root','f','d']);
});

// نص القرابة: الجنس وجهة الأم والأب (وضع العائلة) — أسماء اختبار
import {between} from '../../src/fardan3d/journeys/routes.ts';
const g=[['r',null,'m',['a','b','w','z']],['a','r','m',['a1','a2']],['b','r','m',['b1']],['w','r','f',['w1','w2']],['z','r','f',['z1']],
  ['a1','a','m',['a3']],['a2','a','f',[]],['a3','a1','m',[]],['b1','b','m',[]],['w1','w','m',['w3']],['w2','w','f',[]],['w3','w1','f',[]],['z1','z','m',[]]];
const kin=new Map(g.map(([key,parentKey,gender,childrenKeys])=>[key,{key,name:key,gender,parentKey,childrenKeys,deleted:false}]));
const say=(x,y)=>between(kin,x,y).summary;
test('نص القرابة صحيح للرجال والنساء ومن جهتي الأب والأم',()=>{
  for(const [x,y,text] of [
    ['r','a','r والد a'],['w','w1','w والدة w1'],['w3','w','w جدّة w3'],['a','b','a وb أخوان من الأب'],['a1','a2','a1 وa2 أخ وأخت من الأب'],['w1','w2','w1 وw2 أخ وأخت من الأم'],['w','z','w وz أختان من الأب'],
    ['a','b1','a عمّ b1'],['w','a1','w عمّة a1'],['a','w1','a خال w1'],['z','w1','z خالة w1'],['b','a3','b عمّ والد a3'],['z','w3','z خالة والد w3'],
    ['a1','b1','a1 وb1 ابنا عمّ'],['w1','a1','w1 ابن عمّة a1'],['a1','w1','a1 ابن خال w1'],['w1','z1','w1 ابن خالة z1'],['a2','b1','a2 ابنة عمّ b1']])
    assert.equal(say(x,y),text);
});
test('الرحلة العكسية تمر بالأشخاص أنفسهم بترتيب معكوس',()=>{
  for(const [x] of g)for(const [y] of g)if(x!==y)assert.deepEqual(between(kin,x,y).keys,[...between(kin,y,x).keys].reverse());
});
