import React, {useEffect, useRef, useState} from 'react';
import {characterUsage} from './usage';
import './portfolio-character.css';

const scenes={
  stories:()=>import('./wwwzard-stories.scene.json'),
  projects:()=>import('./wwwzard-projects.scene.json'),
  contact:()=>import('./wwwzard-contact.scene.json'),
};

// Page intent is translated into exported scene events here. Form values never
// enter the animation runtime, and each route loads only its own scene.
export default function PortfolioCharacter({scene,activity,variant='section'}){
  const host=useRef(null),player=useRef(null),intent=useRef(activity),sent=useRef(null),lastVisitor=useRef(0);
  const [ready,setReady]=useState(false);
  intent.current=activity;
  useEffect(()=>{
    let canceled=false,started=false;
    const element=host.current;
    setReady(false);sent.current=null;
    const fail=()=>{
      if(canceled)return;
      player.current?.dispose();player.current=null;setReady(false);
    };
    async function load(){
      if(started)return;started=true;
      try{
        const [{mountIllustration},{illustrationFeatures},{default:document}]=await Promise.all([
          import('@posecraft/runtime'),import('@posecraft/runtime/features'),scenes[scene](),
        ]);
        if(canceled)return;
        player.current=mountIllustration(element,document,{...illustrationFeatures,label:`Wwwzard ${scene} illustration`,reducedMotion:'system',onError:fail});
        element.querySelector('svg')?.setAttribute('preserveAspectRatio',scene==='contact'?'xMidYMax meet':'xMidYMid meet');
        if(scene==='contact'&&intent.current){player.current.dispatch(intent.current);sent.current=intent.current;}
        setReady(true);
      }catch{fail();}
    }
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))void load();});
    observer.observe(element);
    return()=>{canceled=true;observer.disconnect();player.current?.dispose();player.current=null;};
  },[scene]);
  useEffect(()=>{
    if(scene!=='contact'||!player.current||!activity||sent.current===activity)return;
    player.current.dispatch(activity);sent.current=activity;
  },[activity,scene,ready]);
  const source=characterUsage[scene],prefix=variant==='studio'?'studio-character':'section-wwwzard';
  return <div className="portfolio-character" data-scene={scene} data-posecraft-ready={ready} data-activity={activity}
    onPointerEnter={()=>{const now=performance.now();if(scene!=='contact'&&now-lastVisitor.current>5000){lastVisitor.current=now;player.current?.dispatch('visitor');}}}>
    {!ready&&<><img className={`${prefix}-motion`} src={source.motion} alt="" aria-hidden="true"/><img className={`${prefix}-still`} src={source.still} alt="" aria-hidden="true"/></>}
    <div ref={host} className="portfolio-character-runtime" aria-hidden="true"/>
  </div>;
}
