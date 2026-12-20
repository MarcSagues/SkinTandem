import {connectDb,migrate} from '../db.ts';
import {CatalogRefreshService} from './refresh.ts';
import {SkinportCatalogClient} from '../../../../packages/pricing/src/skinport.ts';

async function main(){
 // A deliberate operator opt-in, after checking data-use/redistribution terms. Never runs in demo.
 if(process.env.PRICE_SOURCE!=='skinport'||!process.env.DATABASE_URL||process.env.DEMO_MODE==='1')
  throw new Error('Pricing worker requires explicit PRICE_SOURCE=skinport and a separate PostgreSQL DATABASE_URL');
 const config={demo:false,seed:false,databaseUrl:process.env.DATABASE_URL};
 const db=await connectDb(config);
 let stop=false,wake:()=>void=()=>{};
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{stop=true;wake()});
 try{
  await migrate(db,config);const service=new CatalogRefreshService(db,new SkinportCatalogClient());
  do{
   try{const result=await service.refresh();console.log(JSON.stringify({msg:'pricing_refresh',provider:'skinport',result}));if(process.argv.includes('--once')&&result!=='OK'&&result!=='COOLDOWN')process.exitCode=1}
   catch{console.error(JSON.stringify({msg:'pricing_refresh_failed',provider:'skinport'}));if(process.argv.includes('--once'))process.exitCode=1}
   if(stop||process.argv.includes('--once'))break;
   // Check once per minute; the DB claim enforces the ten-minute upstream interval.
   await new Promise<void>(resolve=>{const t=setTimeout(resolve,60_000);wake=()=>{clearTimeout(t);resolve()}});
  }while(!stop);
 }finally{await db.close()}
}
main().catch(()=>{console.error('Pricing worker startup failed. Check configuration and database availability.');process.exitCode=1});
