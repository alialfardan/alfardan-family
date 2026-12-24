import React, {useEffect, useRef, useState} from 'react';
import {loadPortrait, siteImage} from './loadedAvatar';
import {FEATURES} from './config/features';
import {sanitizeAvatarUrl} from '../components/MemberAvatar';

// تجميع طلبات الذاكرة المؤقتة المتزامنة فقط. لا إعادة محاولة من الشبكة.
const pending = new Map<string, Promise<Blob|null>>();
function cached(url: string) {
  const same = pending.get(url);
  if (same) return same;
  const job = fetch(url, {cache:'only-if-cached', mode:'same-origin', redirect:'error'})
    .then(r => r.ok && r.headers.get('content-type')?.startsWith('image/') ? r.blob() : null)
    .catch(() => null).finally(() => pending.delete(url));
  pending.set(url, job);
  return job;
}
// load: لصاحب الرحلة ومن تمر عليه فقط. بدونها لا تنزيل: من ذاكرة الموقع أو المتصفح، وإلا فالحرف الأول.
export function SitePortrait({src:raw, name, load=false}: {src?: string|null; name:string; load?:boolean}) {
  const src=sanitizeAvatarUrl(raw);
  const ref = useRef<HTMLCanvasElement>(null);
  const [shown,show] = useState<string|null>(null);
  useEffect(() => {
    const canvas=ref.current;
    if(!canvas || !src)return;
    let active=true;
    function paint(image:CanvasImageSource,w:number,h:number){
      if(!active||!canvas||!w||!h)return;
      const size=Math.min(w,h);
      const ctx=canvas.getContext('2d');
      if(!ctx)return;
      ctx.clearRect(0,0,256,256);
      ctx.drawImage(image,(w-size)/2,(h-size)/2,size,size,0,0,256,256);
      show(src!);
    }
    async function draw(){
      if(src!.startsWith('data:image/')||src!.startsWith('blob:')){
        const img=new Image();img.src=src!;await img.decode();
        paint(img,img.naturalWidth,img.naturalHeight);return;
      }
      const url=new URL(src!,document.baseURI);
      const image=siteImage(url.href);
      if(image){paint(image,image.naturalWidth,image.naturalHeight);return}
      if(load&&FEATURES.loadPortraits&&['http:','https:'].includes(url.protocol)){
        const fresh=await loadPortrait(url.href);
        if(fresh)paint(fresh,fresh.naturalWidth,fresh.naturalHeight);return;
      }
      if(url.origin!==location.origin||!['http:','https:'].includes(url.protocol))return;
      const blob=await cached(url.href);
      if(!active||!blob)return;
      const bitmap=await createImageBitmap(blob);
      try{paint(bitmap,bitmap.width,bitmap.height)}finally{bitmap.close()}
    }
    void draw().catch(()=>{if(active)show(null)});
    return ()=>{active=false};
  },[src,load]);
  const ready=!!src&&src===shown;
  return <>{!ready&&<span className="letter">{name.slice(0,1)}</span>}<canvas hidden={!ready} className="site-portrait" ref={ref} width={256} height={256} role="img" aria-label={name}/></>;
}
