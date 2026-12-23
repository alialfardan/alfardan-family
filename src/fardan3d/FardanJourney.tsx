import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { FamilyTreeProcessed } from '../types/family';
import { searchFamilyMembers } from '../data/treeManager';
import { BackButton, PageHeader, HeritageButton as Button, HeritageSearch, HeritageCard } from '../design-system';
import { MemberAvatar } from '../components/MemberAvatar';
import { lineage, visibleFamily } from './lineage';
import { createScene } from './scene';
import './journey.css';

type Props = {
  registry: FamilyTreeProcessed;
  restricted:boolean;
  back:()=>void;
  openPerson:(key:string)=>void;
};

export default function FardanJourney({registry,restricted,back,openPerson}:Props) {
  const people=useMemo(()=>visibleFamily(registry,restricted),[registry,restricted]);
  const canvas=useRef<HTMLCanvasElement>(null);
  const tags=useRef(new Map<string,HTMLButtonElement>());
  const scene=useRef<ReturnType<typeof createScene>|null>(null);
  const drag=useRef<{x:number;y:number;distance:number}|null>(null);
  const [query,setQuery]=useState('');
  const [destination,setDestination]=useState('');
  const [current,setCurrent]=useState('');
  const [arrived,setArrived]=useState(false);
  const [paused,setPaused]=useState(false);
  const [failed,setFailed]=useState(false);
  const [limit,setLimit]=useState(12);
  const person=people.get(destination);
  const chain=useMemo(()=>lineage(people,destination),[people,destination]);
  const list=useMemo(()=>query.trim()
    ? searchFamilyMembers(query,people,people.size,{excludeFemales:restricted}).filter(p=>people.has(p.key))
    : [...people.values()].sort((a,b)=>a.generation-b.generation),[query,people,restricted]);
  const names=useMemo(()=>Array.from(new Set([...chain.map(p=>p.key),...list.slice(0,55).map(p=>p.key)])),[chain,list]);

  function reset(){
    setDestination('');setCurrent('');setArrived(false);setPaused(false);scene.current?.reset();
  }
  useEffect(()=>{
    reset();setFailed(false);
    if(!canvas.current||!people.size)return;
    try {
      const engine=createScene(canvas.current,people,registry.rootKey,tags.current,{
        step:(k,end)=>{setCurrent(k);setArrived(end)},
        lost:()=>{setFailed(true);setArrived(true);setPaused(false)}
      });
      scene.current=engine;
      return ()=>{scene.current=null;engine.dispose()};
    } catch {setFailed(true)}
  },[people,registry.rootKey]);

  useEffect(()=>{scene.current?.refresh()},[names]);

  function start(key:string,instant=false){
    if(!people.has(key))return;
    setDestination(key);setCurrent(key);setArrived(failed);setPaused(false);
    if(!failed)scene.current?.travel(key,instant);
    canvas.current?.parentElement?.scrollIntoView({block:'nearest'});
  }
  const describe=(k:string)=>lineage(people,k).map(p=>p.name).reverse().join(' ← ');
  return <section className="fd-journey max-w-7xl mx-auto px-3 py-4 space-y-4" dir="rtl">
    <BackButton label="الرجوع إلى سجل العائلة" onClick={back}/>
    <PageHeader title={<bdi>الفردان 3D</bdi>} subtitle="اختر اسمًا لتتبع نسبه من الجدّ الأكبر حتى ورقته."/>
    {!people.size ? <p>لا توجد أسماء متاحة للعرض.</p> :
    <div className="fd-layout">
      <div className="min-w-0">
        <div className="fd-stage">
          <canvas ref={canvas} aria-label="شجرة العائلة ثلاثية الأبعاد" hidden={failed}
            onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,distance:0}}}
            onPointerMove={e=>{
              const d=drag.current;if(!d)return;
              const dx=e.clientX-d.x,dy=e.clientY-d.y;d.x=e.clientX;d.y=e.clientY;
              d.distance+=Math.hypot(dx,dy);scene.current?.rotate(dx,dy);
            }}
            onPointerCancel={()=>{drag.current=null}}
            onPointerUp={e=>{
              const d=drag.current;drag.current=null;
              if(!d||d.distance>6)return;
              const rect=e.currentTarget.getBoundingClientRect();
              const k=scene.current?.pick(e.clientX-rect.left,e.clientY-rect.top);
              if(k)start(k);
            }}/>
          {failed?<p className="fd-warning">تعذّر عرض المجسّم على هذا الجهاز. اختر اسمًا لرؤية مسار نسبه وبطاقته.</p>:
          names.map(k=><Button key={k} size="sm" variant={k===current?'gold':'primary'}
            className="fd-tag" title={describe(k)} aria-label={describe(k)}
            ref={el=>{if(el)tags.current.set(k,el);else tags.current.delete(k)}}
            onClick={()=>start(k)}>{people.get(k)?.name}</Button>)}
          {person && arrived && <div className="fd-arrival" role="status">
            <MemberAvatar src={person.photo} personKey={person.key} name={person.name} gender={person.gender}
              alt={person.name} className="w-16 h-16 rounded-full overflow-hidden shrink-0" loading="eager"/>
            <strong>{person.name}</strong>
            <Button size="sm" variant="gold" onClick={()=>openPerson(person.key)}>بطاقة الفرد</Button>
          </div>}
        </div>
        <div className="fd-tools">
          {!failed&&(!person?<><Button variant="secondary" aria-label="تكبير" onClick={()=>scene.current?.magnify(.8)}>＋</Button>
            <Button variant="secondary" aria-label="تصغير" onClick={()=>scene.current?.magnify(1.25)}>−</Button></>:
            arrived?<Button onClick={()=>start(person.key)}>إعادة الرحلة</Button>:
            <><Button onClick={()=>{scene.current?.pause(!paused);setPaused(!paused)}}>{paused?'متابعة':'إيقاف مؤقت'}</Button>
            <Button variant="gold" onClick={()=>start(person.key,true)}>وصول مباشر</Button></>)}
          <Button variant="secondary" onClick={reset}>{person?'الشجرة كاملة':'إعادة الضبط'}</Button>
        </div>
        {person?<HeritageCard>
          <p aria-live="polite">{arrived?'وصلت إلى': 'تمرّ الآن عبر'} <strong>{people.get(current)?.name}</strong></p>
          <div className="fd-tools">{chain.map((p,i)=><React.Fragment key={p.key}>
            {i>0&&<span aria-hidden="true">←</span>}
            <Button variant={p.key===current?'gold':'secondary'} size="sm" onClick={()=>start(p.key)}>{p.name}</Button>
          </React.Fragment>)}</div>
        </HeritageCard>:!failed&&<p className="text-center text-sm">اسحب لتدوير الشجرة، واضغط على اسم أو ورقة لبدء الرحلة.</p>}
      </div>
      <aside className="min-w-0 space-y-2">
        <HeritageSearch value={query} placeholder="ابحث بالاسم أو النسب" aria-label="ابحث بالاسم أو النسب"
          onChange={e=>{setQuery(e.target.value);setLimit(12)}}/>
        <div className="fd-results" key={query}>
          {!list.length&&<p>لم نجد اسمًا مطابقًا.</p>}
          {list.slice(0,limit).map(p=><Button key={p.key} variant={destination===p.key?'gold':'secondary'} block
            className="fd-person" onClick={()=>start(p.key)}><span>{describe(p.key)}</span></Button>)}
          {limit<list.length&&<Button block onClick={()=>setLimit(n=>n+30)}>عرض المزيد</Button>}
        </div>
      </aside>
    </div>}
  </section>
}
