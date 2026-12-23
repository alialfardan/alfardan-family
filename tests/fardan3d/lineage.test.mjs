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
