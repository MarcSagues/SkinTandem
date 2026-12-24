import {useCallback,useEffect,useState} from 'react';
/**
 * S25-C: a long list is drawn a piece at a time, like the Market: with 1000 skins only what is near the screen exists.
 * Put `ref` on an element after the list. `reset` starts again from the top (a search, another tab).
 */
export function useMore(total:number,step:number,reset:unknown){
 const [state,setState]=useState({n:step,reset}),n=state.reset===reset?state.n:step;
 useEffect(()=>{setState(s=>s.reset===reset?s:{n:step,reset})},[reset,step]);
 const [el,ref]=useState<HTMLElement|null>(null);
 const more=useCallback(()=>setState(s=>({n:(s.reset===reset?s.n:step)+step,reset})),[reset,step]);
 useEffect(()=>{if(!el||n>=total)return;if(typeof IntersectionObserver==='undefined'){more();return}
  const o=new IntersectionObserver(e=>{if(e.some(x=>x.isIntersecting))more()},{rootMargin:'800px 0px'});o.observe(el);return()=>o.disconnect()},[el,n,total,more]);
 return {shown:Math.min(n,total),ref};
}
