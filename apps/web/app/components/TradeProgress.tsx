'use client';
// S16-B: where the trade stands — offer, agreement, Steam offer, Steam result, completion.
import {tr} from '../i18n';
import {tradeProgress,type ProgressInput} from '../trade-progress';
import './trade-progress.css';

export default function TradeProgress({input,actor,name,compact=false}:{/** Labels only: the panel around it says what happens now. */compact?:boolean;input:ProgressInput;actor:string;name:(id:string)=>string}){
 const {steps,next}=tradeProgress(input,actor,name);
 return <section className={'trade-progress'+(compact?' compact':'')} aria-label={tr('Trade progress')}>
  {!compact&&<p className="tp-next"><span className="tp-dot" aria-hidden="true"/>{next||'—'}</p>}
  <ol className="tp-steps">{steps.map((s,i)=><li key={s.id} className={'tp-step '+s.state} title={compact?s.detail:undefined} aria-current={s.state==='current'?'step':undefined}>
   <span className="tp-mark" aria-hidden="true">{s.state==='done'?<svg viewBox="0 0 16 16" width="11" height="11"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/></svg>:s.state==='failed'?<svg viewBox="0 0 16 16" width="10" height="10"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"/></svg>:i+1}</span>
   <div><strong>{s.label}</strong>{!compact&&<small>{s.detail}</small>}</div>
   <span className="sr-only">{s.state==='done'?tr('done'):s.state==='current'?tr('in progress'):s.state==='failed'?tr('not completed'):tr('pending')}</span>
  </li>)}</ol>
 </section>;
}
