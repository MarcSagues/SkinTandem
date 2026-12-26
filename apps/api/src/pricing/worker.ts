import {CSFloatRefresh} from './csfloat.ts';
import {CSFloatClient} from '../../../../packages/pricing/src/csfloat.ts';
import {connectDb,migrate} from '../db.ts';
import {CatalogRefreshService} from './refresh.ts';
import {SkinportCatalogClient} from '../../../../packages/pricing/src/skinport.ts';

async function main(){
 // A deliberate operator opt-in, after checking data-use/redistribution terms. Never runs in demo.
 const provider=process.env.PRICE_SOURCE;
 if((provider!=='skinport'&&provider!=='csfloat')||!process.env.DATABASE_URL||process.env.DEMO_MODE==='1')
  throw new Error('Pricing worker requires explicit PRICE_SOURCE=csfloat or skinport and a separate PostgreSQL DATABASE_URL');
 const config={demo:false,seed:false,databaseUrl:process.env.DATABASE_URL};
 const db=await connectDb(config);
 let stop=false,wake:()=>void=()=>{};
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{stop=true;wake()});
 try{
  await migrate(db,config);
  // ADR-012: with CSFloat as the main source, the Skinport catalog stays fresh as the fallback.
  // Each service keeps its own lease and interval in pricing_refresh, so a cycle with nothing due is one query.
  // S26-R (ADR-020): real sales instead of asking prices, only when the operator turns it on.
  const sales=process.env.PRICE_SALES==='1',catalog=()=>new CatalogRefreshService(db,new SkinportCatalogClient(fetch,30_000,undefined,sales));
  const services:{provider:'csfloat'|'skinport';service:{refresh():Promise<string>}}[]=provider==='csfloat'
   ?[{provider:'csfloat',service:new CSFloatRefresh(db,new CSFloatClient(process.env.CSFLOAT_API_KEY))},{provider:'skinport',service:catalog()}]
   :[{provider:'skinport',service:catalog()}];
  do{
   for(const {provider:name,service} of services){
    try{const result=await service.refresh();console.log(JSON.stringify({msg:'pricing_refresh',provider:name,result}));if(process.argv.includes('--once')&&name===provider&&result!=='OK'&&result!=='COOLDOWN')process.exitCode=1}
    catch{console.error(JSON.stringify({msg:'pricing_refresh_failed',provider:name}));if(process.argv.includes('--once')&&name===provider)process.exitCode=1}
    if(stop)break;
   }
   if(stop||process.argv.includes('--once'))break;
   // The database lease also throttles concurrent instances.
   await new Promise<void>(resolve=>{const t=setTimeout(resolve,provider==='csfloat'?30_000:60_000);wake=()=>{clearTimeout(t);resolve()}});
  }while(!stop);
 }finally{await db.close()}
}
main().catch(()=>{console.error('Pricing worker startup failed. Check configuration and database availability.');process.exitCode=1});
