import { makeApp } from './app.ts';
import { configFromEnv } from './config.ts';
import type { Config } from './db.ts';
async function main(){const {app,close}=await makeApp({...configFromEnv(),profileFetch:fetch as unknown as Config['profileFetch']});// HOST=0.0.0.0 only inside a container network behind the reverse proxy; the default stays local.
 const port=Number(process.env.PORT||4000),host=process.env.HOST||'127.0.0.1';await app.listen(port,host);console.log(`SkinTandem API (${process.env.AUTH_MODE==='steam'?'steam':'demo'} mode): http://${host}:${port}/api/v1`);for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{void close().then(()=>process.exit(0))})}
main().catch(e=>{console.error(e instanceof Error?e.message:'API startup failed');process.exitCode=1});
