'use client';
// S26-AZ (Marc): no small print around. What is worth knowing but gets in the way opens from this button.
import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {tr} from '../i18n';
import './info.css';
/** Goes after a title, never inside a <label>: it would press the label's field. */
export default function Info({about,children}:{about:string;children:ReactNode}){
 const id=useId(),button=useRef<HTMLButtonElement>(null),box=useRef<HTMLSpanElement>(null),[open,setOpen]=useState(false),[at,setAt]=useState<{left:number;top:number}|null>(null);
 // The browser keeps it over everything, dialogs included, and closes it on a press outside. Placing it is ours.
 function toggled(now:boolean){
  setOpen(now);if(!now||!button.current||!box.current)return setAt(null);
  const b=button.current.getBoundingClientRect(),p=box.current.getBoundingClientRect(),below=b.bottom+8;
  setAt({left:Math.max(12,Math.min(b.left-16,innerWidth-p.width-12)),top:below+p.height>innerHeight-12&&b.top-8-p.height>12?b.top-8-p.height:below});
 }
 useEffect(()=>{if(!open)return;const hide=()=>box.current?.hidePopover?.();addEventListener('scroll',hide,true);addEventListener('resize',hide);return()=>{removeEventListener('scroll',hide,true);removeEventListener('resize',hide)}},[open]);
 return <><button ref={button} type="button" className="info-btn" aria-label={tr('About: {0}',about)} aria-expanded={open} popoverTarget={id}
   // Inside a dialog, Escape closes this first.
   onKeyDown={e=>{if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();box.current?.hidePopover?.()}}}><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.750"/><path d="M8 7.400v3.800M8 4.700v.1"/></svg></button>
  <span ref={box} id={id} popover="auto" className="info-pop" data-placed={at?'':undefined} style={at??undefined} onToggle={e=>toggled(e.newState==='open')}>{children}</span></>;
}
