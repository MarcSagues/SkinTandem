'use client';
export default function ErrorPage({reset}:{error:Error&{digest?:string};reset:()=>void}){
 return <main className="main"><div className="empty" role="alert"><h2>Something went wrong</h2><p>Your trades are safe: nothing was sent. Try again, or go back to the Market.</p><p><button className="btn primary" onClick={reset}>Try again</button> <a className="btn outline" href="/market">Go to the Market</a></p></div></main>;
}
