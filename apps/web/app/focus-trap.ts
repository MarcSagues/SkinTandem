import {useEffect,type RefObject} from 'react';
const FOCUSABLE='a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]';
/** Keeps Tab inside an open dialog and returns focus to where it was when the dialog closes. The topmost dialog wins. */
export function useFocusTrap(ref:RefObject<HTMLElement|null>,active=true){
 useEffect(()=>{
  if(!active)return;
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  if(!ref.current?.contains(document.activeElement))ref.current?.focus({preventScroll:true});
  const onKey=(e:KeyboardEvent)=>{
   const box=ref.current;if(e.key!=='Tab'||!box)return;
   if(document.querySelector('[data-top-dialog]')&&!box.closest('[data-top-dialog]'))return;
   const items=[...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(x=>x.offsetParent!==null||x===document.activeElement),first=items[0],last=items.at(-1);
   if(!first||!last){e.preventDefault();return}
   const now=document.activeElement;
   if(!box.contains(now)){e.preventDefault();first.focus()}
   else if(e.shiftKey&&(now===first||now===box)){e.preventDefault();last.focus()}
   else if(!e.shiftKey&&now===last){e.preventDefault();first.focus()}
  };
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);previous?.focus({preventScroll:true})};
 },[ref,active]);
}
