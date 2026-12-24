// حارس بنية «الفردان 3D»: مصدر البيانات الموحد، والتحميل عند الفتح فقط، واستقلال الوحدات، وتوثيق الإصدار
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const DIR='src/fardan3d',read=f=>fs.readFileSync(path.join(DIR,f),'utf8');
const files=fs.readdirSync(DIR,{recursive:true}).map(String).filter(f=>/\.tsx?$/.test(f));
const imports=f=>[...read(f).matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map(m=>m[1]);
test('لا اتصال بقاعدة البيانات ولا طلبات شبكة في أي وحدة',()=>{
  for(const f of files){
    assert.ok(!imports(f).some(i=>/firebase|firestore/i.test(i)),f);
    const code=read(f);
    assert.ok(!/XMLHttpRequest|WebSocket|sendBeacon/.test(code),f);
    // الاستثناء الوحيد: قراءة صورة من ذاكرة المتصفح دون شبكة
    for(const call of code.match(/fetch\([^)]*\)/g)||[])assert.match(call,/only-if-cached/,f);
  }
});
test('تحميل الصور من مكان واحد، والقوائم لا تُحمّل صوراً',()=>{
  for(const f of files.filter(f=>f!=='home/HomeButton.tsx'&&f!=='loadedAvatar.ts'))assert.ok(!/new Image\(\)/.test(read(f).replace("const img=new Image();img.src=src!",'')),f);
  const ui=read('FardanJourney.tsx');
  for(const list of ['candidates.slice(0,more)','new Set(plan.keys)','brotherKeys.map(','list.slice(0,limit)']){const at=ui.indexOf(list);assert.ok(at>0,list);assert.ok(!/portrait\([^)]*,true\)/.test(ui.slice(at,at+260)),list)}
});
test('ملفات الإعدادات خفيفة: لا تستورد مكتبة الرسوم ولا المشاهد مباشرة',()=>{
  for(const f of files.filter(f=>/^(config|home)\//.test(f)||f==='Section3DHost.tsx'))
    for(const line of read(f).split('\n').filter(l=>/^import /.test(l)))assert.ok(!/three|scenes|core\//.test(line),f+': '+line);
});
test('النواة لا تعرف الوحدات، والوحدات لا تستورد المشهد الجامع',()=>{
  for(const f of files.filter(f=>f.startsWith('core/')))for(const i of imports(f))assert.ok(i==='three'||i.startsWith('./'),f+' ← '+i);
  for(const f of files.filter(f=>/^(tree|camera|lighting|effects|environment|journeys|labels)\//.test(f)))assert.ok(!imports(f).some(i=>i.includes('familyGarden')),f);
});
test('كل ميزة في ملف الإعدادات مستعملة فعلاً',()=>{
  const names=[...read('config/features.ts').matchAll(/^  (\w+): (?:true|false)/gm)].map(m=>m[1]);
  assert.ok(names.length>15);
  const code=files.filter(f=>f!=='config/features.ts').map(read).join('\n');
  for(const n of names)assert.match(code,new RegExp('(?:FEATURES|features)\\.'+n+'\\b'),n);
});
test('كل خامة مطلوبة موجودة في الموقع',()=>{
  for(const f of files.concat('journey.css'))for(const [,u] of read(f).matchAll(/['(](\/(?:fardan3d|heritage)\/[\w.-]+)/g))assert.ok(fs.existsSync('public'+u),u);
});
test('رقم الإصدار في VERSION.md هو أحدث رقم في CHANGELOG.md',()=>{
  assert.equal(read('VERSION.md').match(/الحالي: ([\d.]+)/)[1],read('CHANGELOG.md').match(/^## ([\d.]+)/m)[1]);
});
