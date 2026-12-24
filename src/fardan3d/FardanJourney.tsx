import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Rose } from 'lucide-react';
import { normalizeForGenealogySearch, searchFamilyMembers } from '../data/treeManager';
import { BackButton, PageHeader, HeritageButton as Button, HeritageSearch, HeritageCard } from '../design-system';
import { PersonRow, ResultsPanel } from './PersonRow';
import { SitePortrait } from './SitePortrait';
import { afterLayers, useBackLayers } from './useBackLayers';
import { lineage, nasab, visibleFamily, gardenNames } from './lineage';
import { between, descendants, type Trip } from './journeys/routes';
import { createFamilyGarden, type FamilyGarden } from './scenes/familyGarden';
import { FEATURES } from './config/features';
import type { Section3DProps } from './config/sections';
import './journey.css';

export default function FardanJourney({registry,restricted,back,openPerson}:Section3DProps) {
  const people=useMemo(()=>visibleFamily(registry,restricted),[registry,restricted]);
  const canvas=useRef<HTMLCanvasElement>(null);
  const tags=useRef(new Map<string,HTMLButtonElement>());
  const scene=useRef<FamilyGarden|null>(null);
  const drag=useRef<{x:number;y:number;distance:number}|null>(null);
  const [query,setQuery]=useState('');
  const [destination,setDestination]=useState('');
  const [passing,setPassing]=useState('');
  const [current,setCurrent]=useState('');
  const [arrived,setArrived]=useState(false);
  const [paused,setPaused]=useState(false);
  const [failed,setFailed]=useState(false);
  const [hide,setHide]=useState(false);
  const [life,living]=useState(true);
  const [hour,setHour]=useState(0);
  const [detail,detailTo]=useState(0);
  const [effects,configure]=useState([true,true,true]);
  const [rate,changeRate]=useState(1);
  const [limited,setLimited]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{
    const media=window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync=()=>setLimited(media.matches);
    media.addEventListener('change',sync);return ()=>media.removeEventListener('change',sync);
  },[]);
  const [limit,setLimit]=useState(12);
  const person=people.get(destination);
  const [plan,setPlan]=useState<Trip|null>(null);
  const [base,setBase]=useState(''),[other,second]=useState(''),[term,find]=useState('');
  const returnTab=useRef<'menu'|'pair'|'family'>('menu');
  const [more,showMore]=useState(40);
  const [page,tab]=useState<'menu'|'pair'|'family'|'pick'|'flowers'>('menu');
  const [depth,scope]=useState(2);
  const dialog=useRef<HTMLDialogElement>(null);
  const [sheet,setSheet]=useState(false);
  const wasPlaying=useRef(false);
  const origin=people.get(base);
  const flowers=useMemo(()=>restricted||!FEATURES.familyRoses?[]:gardenNames(people),[people,restricted]);
  const [wifeId,setWife]=useState('');
  const wife=flowers.find(b=>b.wife&&b.id===wifeId);
  const rose=!!wife||FEATURES.familyRoses&&person?.gender==='f';
  const selectedName=wife?.name||person?.name;
  const personName=(k:string)=>nasab(lineage(people,k).slice(-4).reverse());
  // نص كل وردة ومفتاح بحثها يُحسبان مرة واحدة، لا مع كل حرف
  const flowerIndex=useMemo(()=>page!=='flowers'?[]:flowers.map(b=>{
    const label=b.wife?b.name+' · زوجة '+personName(b.anchor):personName(b.anchor);
    const line=lineage(people,b.anchor).reverse().map(p=>p.name).join(' ');
    return {...b,label,words:normalizeForGenealogySearch(b.wife?b.name+' زوجة '+line:line)};
  }),[flowers,page,people]);
  const flowerMatches=useMemo(()=>{
    const q=normalizeForGenealogySearch(term).split(/\s+/).filter(w=>w&&w!=='بن'&&w!=='بنت');
    return flowerIndex.filter(b=>q.every(w=>b.words.includes(w)));
  },[flowerIndex,term]);
  const relationPlan=useMemo(()=>between(people,base,other),[people,base,other]);
  const familyPlan=useMemo(()=>descendants(people,base,depth),[people,base,depth]);
  const candidates=useMemo(()=>{
    const matches=term.trim()?searchFamilyMembers(term,people,people.size,{excludeFemales:restricted}):[...people.values()];
    return matches.filter(p=>people.has(p.key)&&(page==='pick'||p.key!==base))
  },[term,base,page,people,restricted]);
  function pickStart(mode:'family'|'pair'){
    if(person&&!wife)choose(person.key,mode);
    else {choose('','pick');returnTab.current=mode}
  }
  function choose(k:string,mode:typeof page='menu',to=''){
    if(mode==='pick')returnTab.current='menu';
    showMore(40);setBase(k);second(to);find('');tab(mode);scope(2);
    if(!dialog.current?.open){
      wasPlaying.current=!!person&&!arrived&&!paused;
      if(wasPlaying.current)scene.current?.pause(true);
      dialog.current?.showModal();setSheet(true);
    }
  }
  function dismiss(){dialog.current?.close();setSheet(false);if(wasPlaying.current)scene.current?.pause(false);wasPlaying.current=false}
  function portrait(k:string,load=false){
    const p=people.get(k);
    if(FEATURES.familyRoses&&p?.gender==='f')return <Rose className="petal-symbol" aria-hidden="true"/>;
    return p?<SitePortrait key={k} src={p.photo} name={p.name} load={load}/>:null
  }
  function tour(route:Trip,instant=false){
    if(route.keys.length<2)return;
    dismiss();setWife('');setPlan(route);setPassing('');detailTo(0);setPaused(false);setArrived(failed);
    const last=route.keys[route.keys.length-1];
    setDestination(last);setCurrent(failed?last:route.anchor);
    const el=canvas.current?.parentElement;el?.style.setProperty('--open','0');
    if(!failed)scene.current?.journey(route,instant);
    if(!wide)el?.scrollIntoView({block:'start'});
  }
  function replay(instant=false){if(plan)tour(plan,instant);else start(destination,instant,wifeId)}
  const shared=(r:Trip)=>r.meeting===0||r.meeting===r.keys.length-1?'النسب المباشر':r.meeting===1&&r.keys.length===3?(people.get(r.keys[1])?.gender==='f'?'الأم المشتركة':'الأب المشترك'):'السلف المشترك';
  const meetingName=(r:Trip)=>people.get(r.keys[r.meeting])?.name;
  function result(r:Trip){
    return <div className="route-summary">
      <strong>{r.summary}</strong>
      {r.mode==='pair'&&<><small>{shared(r)} · {personName(r.keys[r.meeting])}</small>
        <div className="path-steps">{r.keys.map((k,i)=><button key={k} aria-current={r===plan&&current===k} className={i===r.meeting?'mid':i<r.meeting?'up':'down'} onClick={()=>choose(k)}>{people.get(k)?.name}</button>)}</div></>}
    </div>
  }
  const routeCaption=plan?.mode==='pair'?(current===plan.keys[plan.meeting]?shared(plan):plan.keys.indexOf(current)<plan.meeting?'صعود في النسب':'نزول إلى الفرع الثاني'):plan?.mode==='family'?(current===plan.anchor?'بداية الفرع':people.get(current)?.parentKey===plan.anchor?'من الأبناء':'من الأحفاد والذرية'):'';
  const visitor=people.get(passing);
  const sibling=!plan&&!!visitor&&!!person?.parentKey&&visitor.parentKey===person.parentKey&&visitor.key!==person.key;
  const brotherKeys=useMemo(()=>person?.parentKey?people.get(person.parentKey)?.childrenKeys.filter(k=>k!==person.key&&people.get(k)?.parentKey===person.parentKey&&people.has(k))||[]:[],[person,people]);
  const chain=useMemo(()=>lineage(people,destination),[people,destination]);
  const list=useMemo(()=>query.trim()
    ? searchFamilyMembers(query,people,people.size,{excludeFemales:restricted}).filter(p=>people.has(p.key))
    : [...people.values()].sort((a,b)=>a.generation-b.generation),[query,people,restricted]);
  const names=useMemo(()=>Array.from(new Set([...chain.map(p=>p.key),...list.slice(0,55).map(p=>p.key)])),[chain,list]);

  const [wide,expand]=useState(false),[hud,showHud]=useState(true);
  const root=useRef<HTMLElement|null>(null);
  const entry=useRef<HTMLButtonElement|null>(null);
  function leave(){
    expand(false);
    if(document.fullscreenElement===root.current&&root.current)document.exitFullscreen?.().catch(()=>{});
  }
  function enter(){
    const el=canvas.current?.closest<HTMLElement>('.hds-page')||document.documentElement;
    root.current=el;expand(true);showHud(true);
    if(document.fullscreenEnabled&&!document.fullscreenElement)el.requestFullscreen?.().catch(()=>{});
    if(!person){const sample=list[0]||people.get(registry.rootKey);if(sample)start(sample.key)}
  }
  // زر الرجوع: النافذة أولاً، ثم ملء الشاشة، ثم الخروج من القسم
  useBackLayers((wide?1:0)+(sheet?1:0),()=>{if(sheet)dismiss();else leave()});
  // قفل وضع العائلة أو مغادرة القسم أثناء ملء الشاشة: لا يبقى المتصفح ممتلئاً
  useEffect(()=>()=>{if(root.current&&document.fullscreenElement===root.current)document.exitFullscreen?.().catch(()=>{})},[]);
  function pauseFilm(){scene.current?.pause(!paused);setPaused(!paused);showHud(true)}
  useEffect(()=>{
    if(!wide)return;
    if(failed){leave();return}
    const main=root.current!,node=canvas.current!.parentElement!;
    const prior=main.scrollTop;
    main.classList.add('movie-main');
    const others:HTMLElement[]=[];
    for(let child=node;child!==main&&child.parentElement;child=child.parentElement){
      for(const sib of Array.from(child.parentElement.children))if(sib!==child&&sib instanceof HTMLElement&&!sib.inert){others.push(sib);sib.inert=true}
    }
    node.focus({preventScroll:true});
    const sync=()=>{if(!document.fullscreenElement)expand(false)};
    const key=(e:KeyboardEvent)=>{
      if(dialog.current?.open)return;
      if(e.key==='Escape'){leave();return}
      if(e.key==='Tab')showHud(true);
      if(e.code==='Space'&&e.target===node){e.preventDefault();showHud(v=>!v)}
    };
    document.addEventListener('fullscreenchange',sync);document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('fullscreenchange',sync);document.removeEventListener('keydown',key);
      main.classList.remove('movie-main');others.forEach(el=>el.inert=false);
      main.scrollTop=prior;entry.current?.focus({preventScroll:true})}
  },[wide,failed]);
  useEffect(()=>{
    if(!wide||paused||arrived||!hud)return;
    const id=setTimeout(()=>showHud(false),2300);return ()=>clearTimeout(id)
  },[wide,paused,arrived,hud,rate,destination]);
  function reset(){setWife('');setPlan(null);setPassing('');
    setHide(false);scene.current?.hideNames(false);detailTo(0);setDestination('');setCurrent('');setArrived(false);setPaused(false);scene.current?.reset();
  }
  useEffect(()=>{
    reset();setFailed(false);
    if(!canvas.current||!people.size)return;
    try {
      const engine=createFamilyGarden(canvas.current,people,registry.rootKey,tags.current,{
        visit:setPassing,
        step:(k,end)=>{setCurrent(k);setArrived(end)},
        lost:()=>{setFailed(true);setArrived(true);setPaused(false)}
      });
      scene.current=engine;
      return ()=>{scene.current=null;engine.dispose()};
    } catch (e){console.error(e);setFailed(true)}
  },[people,registry.rootKey]);

  useEffect(()=>{scene.current?.effects(effects[0],effects[1],effects[2])},[effects,people]);
  useEffect(()=>{scene.current?.animate(life)},[life,people]);
  useEffect(()=>{scene.current?.daylight(hour)},[hour,people]);
  useEffect(()=>{scene.current?.speed(rate)},[rate,people]);
  useEffect(()=>{scene.current?.refresh()},[names]);

  function start(key:string,instant=false,flowerId=''){
    if(!people.has(key))return;
    dismiss();setQuery('');setWife(flowerId);setPlan(null);setPassing('');
    canvas.current?.parentElement?.style.setProperty('--open','0');detailTo(0);setDestination(key);setCurrent(failed?key:'');setArrived(failed);setPaused(false);
    if(!failed)scene.current?.travel(key,instant,flowerId);
    requestAnimationFrame(()=>{const el=canvas.current?.parentElement;if(!el||el.classList.contains('movie'))return;const box=el.getBoundingClientRect();if(box.top<0||box.bottom>window.innerHeight-120)el.scrollIntoView({block:'start'})});
  }
  const describe=(k:string)=>lineage(people,k).map(p=>p.name).reverse().join(' ← ');
  const relation=plan?routeCaption:sibling?(visitor?.gender==='f'?'أخت ':'أخ ')+person?.name:passing===person?.parentKey?(visitor?.gender==='f'?'الأم':'الأب'):passing===registry.rootKey?'الجدّ الأكبر':'من الأجداد';
  const caption=plan?routeCaption:sibling?'من الإخوة':current?'تمرّ الآن عبر':'الحديقة';
  return <section className="fd-journey max-w-7xl mx-auto px-3 py-4 space-y-4" dir="rtl">
    <BackButton label="الرجوع إلى سجل العائلة" onClick={back}/>
    <PageHeader title={<bdi>الفردان 3D</bdi>} subtitle="اختر اسمًا لتتبع نسبه من الجدّ الأكبر حتى فرعه."/>
    {!people.size ? <p>لا توجد أسماء متاحة للعرض.</p> :
    <div className="fd-layout">
      <div className="fd-find" role="search" onKeyDown={e=>{if(e.key==='Escape')setQuery('')}}>
        <HeritageSearch value={query} placeholder="ابحث بالاسم أو النسب" aria-label="ابحث بالاسم أو النسب"
          onChange={e=>{setQuery(e.target.value);setLimit(12)}}/>
        {/* النتائج أثناء الكتابة فقط، فوق الشجرة ولا تدفعها (بطلب المالك 24 ديسمبر 2026) */}
        {!!query.trim()&&<ResultsPanel className="fd-results" key={query} count={list.length} empty={`لا توجد أسماء مطابقة لـ «${query.trim()}»`}>
          {list.slice(0,limit).map(p=><PersonRow key={p.key} person={p} lineage={personName(p.key)} action="اختر" onPick={()=>{setQuery('');choose(p.key)}}/>)}
          {limit<list.length&&<button className="fd-more" onClick={()=>setLimit(n=>n+30)}>عرض المزيد</button>}
        </ResultsPanel>}
      </div>
      <div className="min-w-0">
        {!wide&&<div className="journey-menu"><button onClick={()=>choose(person?.key||'','pick')}>اختر شخصًا</button>{FEATURES.descendantsJourney&&<button onClick={()=>pickStart('family')}>ذريتي</button>}{FEATURES.kinshipJourney&&<button onClick={()=>pickStart('pair')}>صلة القرابة</button>}</div>}
        {!failed&&!person&&<div className="inspect">{['الشجرة','الجذع','الأغصان','الأوراق','الحديقة','البركة'].map((label,i)=>(i<5||FEATURES.pond)&&<Button key={i} variant={detail===i?'gold':'secondary'} aria-pressed={detail===i} onClick={()=>{detailTo(i);scene.current?.inspect(i)}}>{label}</Button>)}</div>}
        <div data-sky={hour} tabIndex={-1} className={'fd-stage'+(person&&!failed?' in-flight':'')+(wide?' movie':'')+(wide&&!hud&&!paused&&!arrived?' quiet':'')}>
          {!!flowers.length&&!person&&<Button size="sm" className="flowers-key" variant="gold" onClick={()=>choose('','flowers')}><Rose size={18} aria-hidden="true"/>زهور العائلة</Button>}
          <dialog className="routes hds-overlay" ref={dialog} onCancel={e=>{e.preventDefault();dismiss()}} onClick={e=>{if(e.target===dialog.current)dismiss()}}>
            <div className="route-sheet">
              <div className="route-title"><b>رحلات العائلة</b><button aria-label="إغلاق" onClick={dismiss}>×</button></div>
              {page==='flowers'&&!restricted&&<>
                <label htmlFor="flower-query">زهور العائلة</label>
                <HeritageSearch id="flower-query" value={term} onChange={e=>{find(e.target.value);showMore(40)}} placeholder="ابحث بالاسم أو النسب"/>
                <ResultsPanel className="matches" count={flowerMatches.length} empty="لا توجد أسماء مطابقة">
                  {flowerMatches.slice(0,more).map(b=><PersonRow key={b.id} person={people.get(b.anchor)!} wife={b.wife?b:undefined} lineage={(b.wife?'زوجة ':'')+personName(b.anchor)} action="رحلتها" onPick={()=>start(b.anchor,false,b.wife?b.id:'')}/>)}
                  {flowerMatches.length>more&&<button className="fd-more" onClick={()=>showMore(n=>n+40)}>عرض المزيد</button>}
                </ResultsPanel>
              </>}
              {origin&&page!=='pick'&&page!=='flowers'&&<button className="chosen" onClick={()=>{returnTab.current=page;tab('pick');showMore(40);find('')}}>{portrait(base,true)}<strong>{personName(base)}</strong><small>تغيير</small></button>}
              {page==='menu'&&origin&&<div className="route-choices">
                <button onClick={()=>start(base)}><b>أجدادي</b><small>من الجذع حتى فرعي</small></button>
                {FEATURES.descendantsJourney&&<button onClick={()=>tab('family')}><b>ذريتي</b><small>الأبناء والأحفاد</small></button>}
                {FEATURES.kinshipJourney&&<button onClick={()=>tab('pair')}><b>صلة القرابة</b><small>بين شخصين</small></button>}
              </div>}
              {page==='family'&&<><h3>إلى أي جيل نصل؟</h3>
                <div className="depth-options">{['الأبناء','حتى الأحفاد','كل الذرية'].map((s,i)=><button aria-pressed={depth===[1,2,Infinity][i]} key={s} onClick={()=>scope([1,2,Infinity][i])}>{s}</button>)}</div>
                {familyPlan.count?<>{result(familyPlan)}
                <p>تتبع الرحلة فروع العائلة. تتبع الكاميرا ترتيب الأبناء المسجّل لكل فرع.</p>
                <button className="launch" onClick={()=>tour(familyPlan)}>ابدأ رحلة الذرية</button></>:<p role="status">لا يوجد أبناء ظاهرون لهذا الشخص في هذه النسخة.</p>}</>}
              {(page==='pick'||page==='pair'&&!other)&&<>
                <label htmlFor="lookup">{page==='pick'?'اختر صاحب الرحلة':'اختر الشخص الثاني'}</label>
                <HeritageSearch id="lookup" value={term} onChange={e=>{showMore(40);find(e.target.value)}} placeholder="ابحث بالاسم أو النسب"/>
                <ResultsPanel className="matches" count={candidates.length} empty="لا توجد أسماء مطابقة">
                  {candidates.slice(0,more).map(p=><PersonRow key={p.key} person={p} lineage={personName(p.key)} action="اختر" onPick={()=>{if(page==='pick')choose(p.key,returnTab.current,p.key===other?'':other);else second(p.key)}}/>)}
                  {candidates.length>more&&<button className="fd-more" onClick={()=>showMore(n=>n+40)}>عرض المزيد</button>}
                </ResultsPanel></>}
              {page==='pair'&&other&&<>
                <button className="chosen" onClick={()=>{second('');find('')}}>{portrait(other,true)}<strong>{personName(other)}</strong><small>تغيير</small></button>
                <button className="swap-route" onClick={()=>choose(other,'pair',base)}>⇄ عكس اتجاه الرحلة</button>
                {relationPlan?<>{result(relationPlan)}<button className="launch" onClick={()=>tour(relationPlan)}>ابدأ رحلة القرابة</button></>:<p>لا يظهر مسار مشترك في هذه النسخة.</p>}
              </>}
              <p>الرحلات تتبع الروابط المسجّلة حسب صلاحية العرض الحالية.</p>
              {page!=='menu'&&base&&<button className="again" onClick={()=>choose(base)}>العودة إلى الرحلات</button>}
            </div>
          </dialog>
          {FEATURES.fullscreen&&!failed&&!wide&&<button ref={entry} className="screen-entry" onClick={enter}>
          <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none"><path d="M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15"/></svg>{person?'ملء الشاشة':'رحلة سينمائية'}</button>}
          {FEATURES.openingShot&&person&&!arrived&&!failed&&!current&&<button className="skip-intro" onClick={()=>scene.current?.skipOpening()}>تخطّي المقدمة</button>}
          {visitor&&person&&!arrived&&<div key={visitor.key} className={'kin-pass'+(sibling?' kin-side':'')} role="status">
            <small>{relation}</small>
            {(visitor.gender==='f'||visitor.photo)&&portrait(visitor.key,true)}
            <b>{visitor.name}</b>
            {sibling&&<span>{(brotherKeys.indexOf(visitor.key)+1).toLocaleString('ar-BH')} من {brotherKeys.length.toLocaleString('ar-BH')}</span>}
          </div>}
          {wide&&person&&<div className="movie-ui" inert={!hud&&!paused&&!arrived?true:undefined}>
            <button className="exit-film" onClick={leave}>×　خروج</button>
            {!arrived&&<div className="film-pad">
              <div className="film-caption">{paused?'متوقفة':caption} <b>{visitor?.name||people.get(current)?.name}</b></div>
              <div><button onClick={pauseFilm}>{paused?'متابعة':'إيقاف مؤقت'}</button>
              <button onClick={()=>changeRate(rate===1?1.65:rate>1?.68:1)}>{rate===1?'عادية':rate>1?'سريعة':'هادئة'}</button>
              <button onClick={()=>replay(true)}>وصول مباشر</button></div>
              <small>المس المشهد لإظهار الأدوات أو إخفائها</small>
            </div>}
          </div>}
          {person&&!failed&&<div className="route-legend"><div><span>{arrived?'وصلت إلى':plan?.mode==='family'?'ذرية':'الوجهة'} <b>{!arrived&&plan?.mode==='family'?people.get(plan.anchor)?.name:selectedName}</b></span><span>{plan?(arrived?'اكتملت الرحلة':routeCaption):!current?'مقدمة الرحلة':sibling?'فروع الإخوة':wife?(arrived?'زوجة '+person.name:'إلى فرع الزوج'):<>الجيل {Math.max(1,chain.findIndex(p=>p.key===current)+1).toLocaleString('ar-BH')} من {chain.length.toLocaleString('ar-BH')}</>}</span></div><div className="route-bar"><i/></div></div>}
          {!person&&!failed&&!detail&&<Button className="fd-hide" size="sm" variant="secondary" aria-pressed={hide} onClick={()=>{scene.current?.hideNames(!hide);setHide(!hide)}}>{hide?'إظهار الأسماء':'إخفاء الأسماء'}</Button>}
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
              if(wide&&d&&d.distance<=6&&!arrived&&!paused){showHud(v=>!v);return}
              if(!person&&d&&d.distance<=6){
                const box=e.currentTarget.getBoundingClientRect();scene.current?.splash(e.clientX-box.left,e.clientY-box.top)
              }
              if(detail||person||!d||d.distance>6)return;
              const rect=e.currentTarget.getBoundingClientRect();
              const k=scene.current?.pick(e.clientX-rect.left,e.clientY-rect.top);
              const bloom=flowers.find(b=>b.id===k);
              if(bloom?.wife)start(bloom.anchor,false,bloom.id);
              else if(k)choose(k);
            }}/>
          {failed?<p className="fd-warning">تعذّر عرض المجسّم على هذا الجهاز. اختر اسمًا لرؤية مسار نسبه وبطاقته.</p>:
          names.map(k=><Button key={k} size="sm" variant={k===current?'gold':'primary'}
            tabIndex={wide?-1:undefined} className="fd-tag" title={describe(k)} aria-label={describe(k)}
            ref={el=>{if(el)tags.current.set(k,el);else tags.current.delete(k)}}
            onClick={()=>{if(!person||arrived)choose(k)}}>{FEATURES.familyRoses&&people.get(k)?.gender==='f'&&<Rose size={14} aria-hidden="true"/>}{people.get(k)?.name}</Button>)}
          {person&&!failed&&rose&&<div className="unfold rose-reveal" aria-hidden={!arrived}>
            <button className="seal" disabled={!arrived} aria-label={'زهرة '+selectedName} onClick={()=>wife?choose('','flowers'):choose(person.key)}/>
            <div className="sealname"><strong>{selectedName}</strong></div>
          </div>}
          {person&&!failed&&!rose&&<div className="unfold" aria-hidden={!arrived}>
            <button type="button" className="seal" disabled={!arrived} aria-label={'رحلات '+person.name} onClick={()=>choose(person.key)}>
              <span className="rim">{portrait(person.key,true)}</span>
              <svg viewBox="-100 -100 200 200" aria-hidden="true">
                {[-1,1].map(side=><g key={side} transform={'scale('+side+' 1)'} stroke="var(--hds-icon-on-emerald)" fill="var(--hds-gold)" strokeWidth=".7">
                <path d="M0 89 Q83 80 86 0" fill="none"/>
                {Array.from({length:8},(_,i)=><g key={i} transform={'rotate('+(-10-i*10)+') translate(0 87)'}><path d="M0 0Q3 8 14 6Q7 0 0 0M0 0Q7 -1 10 -8Q3 -6 0 0"/></g>)}</g>)}
                <path fill="var(--hds-icon-on-emerald)" d="M0 -100L3 -91L12 -88L3 -85L0 -76L-3 -85L-12 -88L-3 -91Z M0 83L5 89L0 96L-5 89Z"/>
              </svg>
            </button>
            <div className="sealname"><strong>{person.name}</strong><small>{nasab(chain.slice(-4).reverse()).slice(person.name.length).trim()||'الجدّ الأكبر'}</small></div>
          </div>}
          {person&&arrived&&<div className="fd-arrival" role="status">
            {wide&&<button className="re-film" onClick={()=>{showHud(true);replay()}}>إعادة الرحلة</button>}
            {failed&&<strong>{selectedName}</strong>}
            {rose?<Button size="sm" variant="gold" onClick={()=>choose('','flowers')}>زهور العائلة</Button>:<Button size="sm" variant="gold" onClick={()=>afterLayers(()=>openPerson(person.key))}>بطاقة الفرد</Button>}
          </div>}
        </div>
        {plan&&result(plan)}
        {plan?.mode==='family'&&<div className="descend-list">{[...new Set(plan.keys)].slice(1).map(k=><button key={k} aria-current={k===current} onClick={()=>choose(k)}>{portrait(k)}{people.get(k)?.name}</button>)}</div>}
        {!failed&&!person&&detail===5&&<p className="localnote">{limited?'اسحب لتغيير زاوية المشاهدة':'المس الماء لرؤية التموجات، واسحب لتغيير الزاوية'}</p>}
        {FEATURES.dayCycle&&!failed&&<div className="skytime" role="group" aria-label="إضاءة الحديقة">{['النهار','الغروب','الليل'].map((label,i)=><button key={i} aria-pressed={hour===i} onClick={()=>setHour(i)}><i/>{label}</button>)}</div>}
        {!failed&&!limited&&<div className="pace" role="group" aria-label="سرعة الكاميرا"><span>سرعة الرحلة</span>{[.68,1,1.65].map((v,i)=><Button key={v} variant={rate===v?'gold':'secondary'} size="sm" aria-pressed={v===rate} onClick={()=>changeRate(v)}>{['هادئة','عادية','سريعة'][i]}</Button>)}</div>}
        {!failed&&<div className="atmosphere" role="group" aria-label="مؤثرات الطبيعة">
          {['النسيم',hour===2?'ضوء القمر':'أشعة الشمس','تساقط الأوراق'].map((label,i)=>{
            if(i===1&&!FEATURES.sunRays||i===2&&!FEATURES.fallingLeaves)return null;
            const disabled=limited&&i!==1, on=effects[i]&&!disabled;
            return <Button key={i} size="sm" aria-pressed={on} disabled={disabled} variant="secondary" onClick={()=>configure(prev=>prev.map((v,j)=>j===i?!v:v))}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d={['M2 8h10a3 3 0 1 0-3-3 M2 12h17a3 3 0 1 0-3-3 M4 16h10a3 3 0 1 1-3 3','M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 1v3 M12 20v3 M1 12h3 M20 12h3 M4 4l2 2 M18 18l2 2 M4 20l2-2 M18 6l2-2','M5 18Q0 6 20 3Q23 20 5 18 M2 22L15 9'][i]}/></svg>
              {label}
            </Button>
          })}
        </div>}
        {(FEATURES.birds||FEATURES.butterflies||FEATURES.fireflies)&&!failed&&!limited&&<div className="livingSwitch"><button aria-pressed={life} onClick={()=>living(!life)}>{life?'إيقاف حركة الطيور والحشرات':'تشغيل حركة الطيور والحشرات'}</button></div>}
        {limited&&<p className="text-center text-sm">حركة الطبيعة متوقفة حسب إعداد تقليل الحركة في جهازك.</p>}
        <div className="fd-tools">
          {!failed&&(!person?<><Button variant="secondary" aria-label="تكبير" onClick={()=>scene.current?.magnify(.8)}>＋</Button>
            <Button variant="secondary" aria-label="تصغير" onClick={()=>scene.current?.magnify(1.25)}>−</Button></>:
            arrived?<Button onClick={()=>replay()}>إعادة الرحلة</Button>:
            <><Button onClick={()=>{scene.current?.pause(!paused);setPaused(!paused)}}>{paused?'متابعة':'إيقاف مؤقت'}</Button>
            <Button variant="gold" onClick={()=>replay(true)}>وصول مباشر</Button></>)}
          <Button variant="secondary" onClick={reset}>{person?'الشجرة كاملة':'إعادة الضبط'}</Button>
        </div>
        {person&&!plan&&!wife?<HeritageCard>
          <p aria-live="polite">{arrived?'وصلت إلى':caption} <strong>{visitor?.name||people.get(current)?.name}</strong></p>
          <div className="fd-tools">{chain.map((p,i)=><React.Fragment key={p.key}>
            {i>0&&<span aria-hidden="true">←</span>}
            <Button variant={p.key===current?'gold':'secondary'} size="sm" onClick={()=>start(p.key)}>{p.name}</Button>
          </React.Fragment>)}</div>
          {!!brotherKeys.length&&<div className="kin-list"><span>إخوة وأخوات {person.name} {people.get(person.parentKey||'')?.gender==='f'?'من الأم':'من الأب'}</span><div>{brotherKeys.map(k=><button key={k} aria-current={passing===k} onClick={()=>start(k)}>{portrait(k)}{people.get(k)?.name}</button>)}</div></div>}
        </HeritageCard>:!person&&!failed&&<p className="text-center text-sm">{detail?'اسحب لمعاينة التفاصيل من زاوية مختلفة.':'اسحب لتدوير الشجرة، واضغط على اسم أو ورقة لبدء الرحلة.'}</p>}
      </div>
    </div>}
  </section>
}
