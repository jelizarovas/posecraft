import React, {useEffect, useRef, useState} from 'react';
import './wwwzard-illustration.css';

// The portfolio owns its scene. Playback comes only from the installed archive.
export default function WwwzardIllustration({compact=false}){
 const host=useRef(null),player=useRef(null),[ready,setReady]=useState(false);
 useEffect(()=>{
  let canceled=false,started=false;
  const element=host.current;
  async function load(){
   if(started)return;started=true;
   try{
    const [{mountIllustration},{illustrationFeatures},{default:scene}]=await Promise.all([
      import('@posecraft/runtime'),import('@posecraft/runtime/features'),import('./wwwzard.scene.json'),
    ]);
    if(canceled)return;
    player.current=mountIllustration(element,scene,{...illustrationFeatures,label:'Wwwzard working at his laptop',reducedMotion:'system',onError:()=>{setReady(false);player.current?.dispose();player.current=null;}});
    setReady(true);
   }catch{if(!canceled)setReady(false);}
  }
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))void load();});
  observer.observe(element);
  return ()=>{canceled=true;observer.disconnect();player.current?.dispose();player.current=null;};
 },[]);
 return <div className={`wwwzard-stage wwwzard-live${compact?' wwwzard-stage-compact':''}`} data-posecraft-ready={ready}
   onClick={()=>player.current?.dispatch('visitor')}>
  {!ready&&<div className="wwwzard-typing-sprite" role="img" aria-label="Wwwzard working at his laptop"/>}
  <div ref={host} className="wwwzard-runtime" aria-hidden={!ready}/>
  {ready&&<button className="wwwzard-greet" type="button" aria-label="Say hello to Wwwzard"/>}
 </div>;
}
