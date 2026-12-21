'use client';
import {tr} from './i18n';
export default function ErrorPage({reset}:{error:Error&{digest?:string};reset:()=>void}){
 return <main className="main"><div className="empty" role="alert"><h2>{tr('Something went wrong')}</h2><p>{tr('Your trades are safe: nothing was sent. Try again, or go back to the Market.')}</p><p><button className="btn primary" onClick={reset}>{tr('Try again')}</button> <a className="btn outline" href="/market">{tr('Go to the Market')}</a></p></div></main>;
}
