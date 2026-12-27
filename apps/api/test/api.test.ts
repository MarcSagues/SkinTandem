import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../src/app.ts';
import { testConfig } from './db-target.ts';
const origin='http://127.0.0.1:3000';
const login=async(url:string,actor:string,previous?:string)=>{
 const response=await fetch(url+'/auth/demo',{method:'POST',headers:{'content-type':'application/json',origin,...(previous?{cookie:previous}:{})},body:JSON.stringify({actor})});
 assert.equal(response.status,200);const data=await response.json() as {actor:string;csrfToken:string;expiresAt:string};const cookie=response.headers.get('set-cookie')!.split(';')[0]!;
 return {cookie,...data};
};
function sessionClient(url:string){
 const sessions=new Map<string,Promise<Awaited<ReturnType<typeof login>>>>();
 return async function req(path:string,actor?:string,method='GET',body?:unknown){
  const headers:Record<string,string>={'content-type':'application/json',origin};
  if(actor){if(!sessions.has(actor))sessions.set(actor,login(url,actor));const session=await sessions.get(actor)!;headers.cookie=session.cookie;headers['x-csrf-token']=session.csrfToken;}
  const res=await fetch(url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  return {status:res.status,data:await res.json() as any};
 };
}


test('HTTP vertical slice: two users, category matching, stale revisions, reservations, Steam report and IDOR',async()=>{
 const {app,close}=await makeApp(await testConfig());try{
  await app.listen(0,'127.0.0.1');const url=await app.getUrl()+'/api/v1';
  const req=sessionClient(url);
  assert.equal((await req('/health/ready')).status,200);
  assert.equal((await req('/me/inventory')).status,401);
  assert.equal((await req('/me/inventory','alice')).data.length,3);
  const market=(await req('/listings','alice')).data;assert.equal(market.length,4);
  assert.deepEqual(market.filter((l:any)=>l.mine).map((l:any)=>[l.owner_id,l.accepts_items_i_own]),[['alice',false]],'own listing visible, marked mine, never "accepts items I own"');
  assert.equal((await req('/listings?acceptsOwn=true','alice')).data.length,2);
  const linked=market.find((l:any)=>!l.mine),one=await req('/listings/'+linked.listing_id,'alice');assert.equal(one.status,200,JSON.stringify(one.data));assert.equal(one.data.listing_id,linked.listing_id);assert.equal(one.data.mine,false);assert.equal(one.data.accepts_items_i_own,linked.accepts_items_i_own);
  assert.equal((await req('/listings/not-a-listing','alice')).status,404);assert.equal((await req('/listings/'+linked.listing_id)).status,401);
  const community=await req('/requests/community','alice');assert.equal(community.status,200);assert(community.data.some((r:any)=>r.id==='r-b-any-knife'&&r.canFulfill&&r.fulfillAssetIds.includes('a-knife')));
  assert.equal((await req('/requests/r-b-any-knife/active','alice','PATCH',{active:false})).status,404);
  assert.equal((await req('/requests/r-b-any-knife/active','bob','PATCH',{active:false})).status,200);
  assert.equal((await req('/requests/community','alice')).data.length,0);
  for(const [target,expected] of [[{kind:'any'},2],[{kind:'category',category:'knife'},1],[{kind:'category',category:'glove'},1]] as const){
   const r=await req('/requests','alice','POST',{target,offeredAssetIds:['a-knife'],tolerance:10});assert.equal(r.status,201,JSON.stringify(r.data));const m=await req('/requests/'+r.data.id+'/matches','alice');assert.equal(m.status,200,JSON.stringify(m.data));assert.equal(m.data.matches.length,expected);assert.equal((await req('/requests/'+r.data.id+'/matches','bob')).status,404);
  }
  assert.equal((await req('/requests','alice','POST',{target:{kind:'any'},offeredAssetIds:['a-locked-gloves']})).status,422);
  const first=await req('/trades','alice','POST',{recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']});assert.equal(first.status,201,JSON.stringify(first.data));const id=first.data.id;assert.equal(first.data.status,'SENT');assert.equal(first.data.version,1);
  assert.equal((await req('/trades/'+id,'charlie')).status,404);
  assert.equal((await req('/trades/'+id+'/accept','alice','POST',{expectedVersion:1})).status,409);
  const counter=await req('/trades/'+id+'/revisions','bob','POST',{expectedVersion:1,offeredAssetIds:['a-knife','a-vulcan'],requestedAssetIds:['b-gloves']});assert.equal(counter.status,201,JSON.stringify(counter.data));assert.equal(counter.data.status,'COUNTERED');assert.equal(counter.data.revision.number,2);
  assert.equal((await req('/trades/'+id+'/accept','alice','POST',{expectedVersion:1})).status,409);
  assert.equal((await req('/trades/'+id+'/messages','charlie','POST',{body:'outsider'})).status,404);
  assert.equal((await req('/trades/'+id+'/messages','alice','POST',{body:'Do you accept the Vulcan as well?'})).status,201);
  // The same skin may be proposed to several traders until the first acceptance.
  const second=await req('/trades','alice','POST',{recipientId:'charlie',offeredAssetIds:['a-knife'],requestedAssetIds:['c-knife']});assert.equal(second.status,201,JSON.stringify(second.data));const secondId=second.data.id;
  const agreed=await req('/trades/'+id+'/accept','alice','POST',{expectedVersion:2});assert.equal(agreed.status,201,JSON.stringify(agreed.data));assert.equal(agreed.data.status,'AGREED');assert.equal(agreed.data.acceptedRevision,2);
  assert.equal((await req('/trades/'+secondId,'charlie')).data.status,'SUPERSEDED');
  assert.equal((await req('/trades','alice')).data.find((x:any)=>x.id===id).tab,'Action needed','the initiator still has to send it on Steam');assert.equal((await req('/trades','bob')).data.find((x:any)=>x.id===id).tab,'On Steam');
  assert.equal((await req('/trades/'+secondId+'/accept','charlie','POST',{expectedVersion:1})).status,409);
  assert((await req('/notifications','charlie')).data.some((n:any)=>n.kind==='OFFER_SUPERSEDED'&&n.trade_id===secondId));
  assert.equal((await req('/trades','alice','POST',{recipientId:'charlie',offeredAssetIds:['a-knife'],requestedAssetIds:['c-knife']})).status,409);
  const reported=await req('/trades/'+id+'/steam-offer','alice','POST',{expectedVersion:3,offerId:'18446744073709551614'});assert.equal(reported.status,201,JSON.stringify(reported.data));assert.equal(reported.data.steamVerification,'REPORTED');assert.equal(reported.data.status,'PENDING_ON_STEAM');assert.equal(reported.data.steamOfferId,'18446744073709551614');
  const row=(await req('/trades','bob')).data.find((t:any)=>t.id===id);
  assert.deepEqual(row.offered_preview.map((x:any)=>x.catalog_key).sort(),['ak47-vulcan','karambit-tiger-tooth'],'the list carries both skins of the current revision');
  assert.deepEqual(Object.keys(row.requested_preview[0]).sort(),['catalog_key','icon_path','phase','rarity_color','title'],'nothing private in a preview');
  const charlieUnread=(await req('/notifications','charlie')).data.filter((n:any)=>!n.read_at).length;assert(charlieUnread>0);
  const readAll=await req('/notifications/read','bob','PATCH');assert.equal(readAll.status,200,JSON.stringify(readAll.data));assert(readAll.data.read>0);
  assert.equal((await req('/notifications','bob')).data.filter((n:any)=>!n.read_at).length,0);
  assert.equal((await req('/notifications','charlie')).data.filter((n:any)=>!n.read_at).length,charlieUnread,'only your own');
  const detail=await req('/trades/'+id,'bob');assert.equal(detail.status,200);assert.equal(detail.data.verificationAvailable,false);assert.equal(detail.data.history.length,5);
  // S06-M: a notification names who acted, and whoever acted is not notified of it.
  const alerts=async(who:string)=>(await req('/notifications',who)).data.filter((n:any)=>n.trade_id===id).map((n:any)=>n.message);
  const forBob=await alerts('bob'),forAlice=await alerts('alice');
  assert(forBob.includes('Alice sent you an offer')&&!forAlice.includes('Alice sent you an offer'));
  assert(forAlice.includes('Bob changed the offer. Review it.')&&!forBob.includes('Bob changed the offer. Review it.'));
  assert(forBob.includes('Alice accepted. Either of you can now send the offer on Steam.')||forBob.includes('Alice accepted. Your turn: send the offer on Steam.'));
  assert.equal([...forBob,...forAlice].filter(m=>/says the offer is on Steam|added the Steam offer number/.test(m)).length,1);
  assert.equal((await req('/trades/'+id+'/revisions','bob','POST',{expectedVersion:4,offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']})).status,409);
 }finally{await close()}
});
test('steam mode refuses to start unless every deployment piece is present and HTTPS',async()=>{
 const ok={realm:'https://skintandem.example',callbackUrl:'https://skintandem.example/api/v1/auth/steam/callback',webOrigin:'https://skintandem.example'};
 const base={demo:false,databaseUrl:'postgresql://x@127.0.0.1:1/none',tradeLinkKey:Buffer.alloc(32,1).toString('base64')};
 await assert.rejects(makeApp({demo:false}),/Steam mode requires STEAM_REALM/);
 await assert.rejects(makeApp({...base,databaseUrl:undefined,steam:ok}),/DATABASE_URL/);
 await assert.rejects(makeApp({...base,tradeLinkKey:undefined,steam:ok}),/TRADE_LINK_KEY/);
 await assert.rejects(makeApp({...base,steam:{...ok,webOrigin:'http://skintandem.example'}}),/WEB_ORIGIN/);
 await assert.rejects(makeApp({...base,steam:{...ok,webOrigin:'https://skintandem.example/app'}}),/WEB_ORIGIN/);
 await assert.rejects(makeApp({...base,steam:{...ok,callbackUrl:'https://other.example/api/v1/auth/steam/callback'}}),/same origin/);
 await assert.rejects(makeApp({...base,steam:{...ok,callbackUrl:'https://skintandem.example/login'}}),/must end in/);
 await assert.rejects(makeApp({...base,seed:true,steam:ok}),/never seeds/);
});

test('simultaneous accepts: exactly one agreement wins and competing offer closes',async()=>{
 const {app,close}=await makeApp(await testConfig());
 try{
  await app.listen(0,'127.0.0.1');const url=await app.getUrl()+'/api/v1';
  const req=sessionClient(url);
  const b=await req('/trades','alice','POST',{recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']});
  const c=await req('/trades','alice','POST',{recipientId:'charlie',offeredAssetIds:['a-knife'],requestedAssetIds:['c-knife']});
  assert.equal(b.status,201);assert.equal(c.status,201);
  const responses=await Promise.all([req('/trades/'+b.data.id+'/accept','bob','POST',{expectedVersion:1}),req('/trades/'+c.data.id+'/accept','charlie','POST',{expectedVersion:1})]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);
  const all=await req('/trades','alice');assert.deepEqual(all.data.map((t:any)=>t.status).sort(),['AGREED','SUPERSEDED']);
  const loser=responses[0]!.status===409?'bob':'charlie';
  assert((await req('/notifications',loser)).data.some((n:any)=>n.kind==='OFFER_SUPERSEDED'));
  const inv=await req('/me/inventory','alice');assert(inv.data.find((a:any)=>a.id==='a-knife').reserved);
 }finally{await close()}
});

test('UI catalog, public profile and offer picker: authenticated demo, exact room reservations, truthful trust fields, listing management and fuzzy search',async()=>{
 const {app,close}=await makeApp(await testConfig());
 try{
  await app.listen(0,'127.0.0.1');const url=await app.getUrl()+'/api/v1';
  const req=sessionClient(url);
  assert.equal((await req('/traders/bob')).status,401);
  assert.equal((await req('/traders/not-found','alice')).status,404);
  const p=await req('/traders/bob','alice');
  assert.equal(p.status,200);assert.equal(p.data.display_name,'Bob');assert.equal(p.data.identity_verified,false);
  assert.equal(p.data.listed_count,2);assert.equal(p.data.listed_estimate_minor,231800);assert.equal(p.data.completed_trades,0);assert.equal(p.data.reversals_last_90_days,null);assert.equal(p.data.steam_id,undefined);
  assert.equal((await req('/traders/alice/inventory','alice')).status,422);
  const alice=await req('/traders/alice/inventory','bob');assert.equal(alice.status,200);assert.deepEqual(alice.data.map((a:any)=>a.id).sort(),['a-knife','a-vulcan']);
  assert.equal(alice.data.find((a:any)=>a.id==='a-vulcan').listing_id,null);
  const inv=await req('/me/inventory','alice');assert.equal(inv.data.find((a:any)=>a.id==='a-knife').listing_id,'l-a-knife');
  const catalog=await req('/catalog?q=dopler','alice');assert.equal(catalog.status,200);assert(catalog.data.length>30);assert(catalog.data.slice(0,20).every((c:any)=>c.title.includes('Doppler')&&c.phases.includes('Phase 2')));
  const fuzzy=await req('/listings?q=dopler','alice');assert.equal(fuzzy.status,200);assert.equal(fuzzy.data.length,2);
  // Condition alone uses its upper bound; selecting a max beyond its condition fails.
  const wear=await req('/requests','alice','POST',{target:{kind:'category',category:'knife'},offeredAssetIds:['a-knife'],wear:'FN'});assert.equal(wear.status,201);assert.equal(Number(wear.data.max_float),.07);
  assert.equal((await req('/requests','alice','POST',{target:{kind:'any'},offeredAssetIds:['a-knife'],wear:'FN',maxFloat:.2})).status,422);
  assert.equal((await req('/requests','alice','POST',{target:{kind:'skin',title:'M9 Bayonet | Doppler'},offeredAssetIds:['a-knife'],phase:'Emerald'})).status,422);
  const never=await req('/requests','alice','POST',{target:{kind:'skin',title:'AK-47 | Redline'},offeredAssetIds:['a-knife'],wear:'FN'});assert.equal(never.status,422);assert.match(JSON.stringify(never.data),/only exists in/);
  const validPhase=await req('/requests','alice','POST',{target:{kind:'skin',title:'M9 Bayonet | Doppler'},offeredAssetIds:['a-knife'],phase:'Phase 2',wear:'FN',maxFloat:.07});assert.equal(validPhase.status,201);
  const trade=await req('/trades','alice','POST',{recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']});assert.equal(trade.status,201);
  assert.equal((await req('/trades/'+trade.data.id+'/accept','bob','POST',{expectedVersion:1})).status,201);
  assert.equal((await req('/traders/bob/inventory','alice')).data.some((a:any)=>a.id==='b-gloves'),false);
  const room=await req('/traders/bob/inventory?tradeId='+trade.data.id,'alice');assert.equal(room.status,200);assert(room.data.some((a:any)=>a.id==='b-gloves'&&a.reserved));
  assert.equal((await req('/traders/bob/inventory?tradeId='+trade.data.id,'charlie')).status,404);
  assert.equal((await req('/traders/charlie/inventory?tradeId='+trade.data.id,'alice')).status,404);
  assert.equal((await req('/requests','alice','POST',{target:{kind:'any'},offeredAssetIds:['a-knife']})).status,409);
  const m=await req('/requests/'+wear.data.id+'/matches','alice');assert.equal(m.data.offerUnavailable,true);assert.equal(m.data.matches.length,0);
  assert.equal((await req('/traders/bob','alice')).data.listed_estimate_minor,113000);
  assert.equal((await req('/listings/l-a-knife','alice','DELETE')).status,200);
  assert.equal((await req('/me/inventory','alice')).data.find((a:any)=>a.id==='a-knife').listing_id,null);
 }finally{await close()}
});

test('browser session authentication: no header impersonation, origin and CSRF enforcement, rotation and logout',async()=>{
 const {app,close}=await makeApp(await testConfig());
 try{
  await app.listen(0,'127.0.0.1'); const url=await app.getUrl()+'/api/v1';
  const request=(path:string,method='GET',headers:Record<string,string>={},body?:unknown)=>fetch(url+path,{method,headers:{'content-type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});
  assert.equal((await request('/me','GET',{'x-demo-user':'alice'})).status,401);
  assert.equal((await request('/auth/demo','POST',{origin:'https://untrusted.example'},{actor:'alice'})).status,403);
  const a=await login(url,'alice');
  assert.equal((await request('/me','GET',{cookie:a.cookie,origin})).status,403);
  const own=await request('/me','GET',{cookie:a.cookie,origin,'x-csrf-token':a.csrfToken,'x-demo-user':'bob'});
  assert.equal(own.status,200);assert.equal((await own.json() as {id:string}).id,'alice');
  const status=await request('/auth/session','GET',{cookie:a.cookie,origin});assert.equal(status.status,200);assert.equal((await status.json() as {actor:string}).actor,'alice');
  assert.equal((await request('/auth/session','GET',{cookie:a.cookie,origin:'https://untrusted.example'})).status,403);
  const body={recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']};
  assert.equal((await request('/trades','POST',{cookie:a.cookie,origin},body)).status,403);
  assert.equal((await request('/trades','POST',{cookie:a.cookie,origin:'https://untrusted.example','x-csrf-token':a.csrfToken},body)).status,403);
  const b=await login(url,'bob',a.cookie);
  assert.equal((await request('/me','GET',{cookie:a.cookie,origin,'x-csrf-token':a.csrfToken})).status,401);
  assert.equal((await request('/me','GET',{cookie:b.cookie,origin,'x-csrf-token':a.csrfToken})).status,403);
  const bob=await request('/me','GET',{cookie:b.cookie,origin,'x-csrf-token':b.csrfToken});
  assert.equal((await bob.json() as {id:string}).id,'bob');
  const logout=await request('/auth/logout','POST',{cookie:b.cookie,origin,'x-csrf-token':b.csrfToken});
  assert.equal(logout.status,200);assert.match(logout.headers.get('set-cookie')||'',/HttpOnly/i);
  assert.equal((await request('/auth/session','GET',{cookie:b.cookie,origin})).status,401);
 }finally{await close()}
});

test('local app advertises Steam login as unavailable and rejects forged or direct Steam callbacks',async()=>{
 const {app,close}=await makeApp(await testConfig());
 try{
  await app.listen(0,'127.0.0.1'); const url=await app.getUrl()+'/api/v1';
  const cap=await fetch(url+'/auth/capabilities');assert.equal(cap.status,200);
  assert.equal((await cap.json() as any).steamSignIn.available,false);
  const start=await fetch(url+'/auth/steam/start',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'});
  assert.equal(start.status,503);assert.equal(start.headers.get('set-cookie'),null);assert.equal(start.headers.get('location'),null);
  const cb=await fetch(url+'/auth/steam/callback?openid.mode=id_res&openid.claimed_id=http%3A%2F%2Fsteamcommunity.com%2Fopenid%2Fid%2F76561198000000000');
  assert.equal(cb.status,503);assert.equal(cb.headers.get('set-cookie'),null);
  assert.equal((await fetch(url+'/auth/session')).status,401);
 }finally{await close()}
});

test('HTTP closure: explicit attestation, participant/version checks, waiting tabs, handoff pause and safe release',async()=>{
 const {app,close}=await makeApp(await testConfig());
 try{
  await app.listen(0,'127.0.0.1');const req=sessionClient(await app.getUrl()+'/api/v1');
  const sent=await req('/trades','alice','POST',{recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']});assert.equal(sent.status,201);
  const id=sent.data.id,base='/trades/'+id;
  assert.equal((await req(base+'/accept','bob','POST',{expectedVersion:1})).status,201);
  const payload=(expectedVersion:number)=>({expectedVersion,confirmedNoOpenOffer:true});
  assert.equal((await req(base+'/closure/request','charlie','POST',payload(2))).status,404);
  assert.equal((await req(base+'/closure/request','alice','POST',{expectedVersion:2,confirmedNoOpenOffer:false})).status,422);
  const started=await req(base+'/closure/request','alice','POST',payload(2));assert.equal(started.status,201);assert.equal(started.data.status,'AGREED');
  assert.equal((await req(base+'/handoff','alice')).data.reason,'CLOSURE_PENDING');
  assert.equal((await req(base+'/steam-offer','alice','POST',{expectedVersion:3,offerId:'1234'})).status,409);
  assert.equal((await req(base+'/revisions','bob','POST',{expectedVersion:3,offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']})).status,409);
  assert.equal((await req(base+'/closure/confirm','alice','POST',payload(3))).status,409);
  assert.equal((await req(base+'/closure/withdraw','bob','POST',{expectedVersion:3})).status,409);
  assert.equal((await req('/trades','alice')).data.find((x:any)=>x.id===id).tab,'Waiting');
  assert.equal((await req('/trades','bob')).data.find((x:any)=>x.id===id).tab,'Action needed');
  assert.equal((await req(base,'alice')).data.closureCanFinishNow,false);
  assert.equal((await req(base,'bob')).data.closureCanFinishNow,true);
  assert.equal((await req('/me/inventory','alice')).data.find((x:any)=>x.id==='a-knife').reserved,true);
  assert.equal((await req(base+'/closure/withdraw','alice','POST',{expectedVersion:3})).status,201);
  assert.equal((await req(base+'/steam-offer','alice','POST',{expectedVersion:4,offerId:'1234'})).status,201);
  assert.equal((await req(base+'/handoff','alice')).data.reason,'OFFER_REPORTED');
  assert.equal((await req(base+'/closure/request','bob','POST',payload(5))).status,201);
  const confirmed=await req(base+'/closure/confirm','alice','POST',payload(6));assert.equal(confirmed.status,201,JSON.stringify(confirmed.data));
  assert.equal(confirmed.data.status,'CLOSED_UNVERIFIED');assert.equal(confirmed.data.steamVerification,'REPORTED');assert.equal(confirmed.data.steamOutcome,null);
  const audit=(await req(base,'alice')).data.events.find((x:any)=>x.kind==='CLOSED_UNVERIFIED_BY_BOTH');assert.equal(audit.payload.source,'USER_REPORTED');assert.equal(audit.payload.confirmedNoOpenOffer,true);assert.equal(audit.actor_id,'alice');
  assert.equal((await req(base+'/closure/confirm','alice','POST',payload(6))).status,409);
  assert.equal((await req('/trades','alice')).data.find((x:any)=>x.id===id).tab,'Completed');
  assert.equal((await req('/me/inventory','alice')).data.find((x:any)=>x.id==='a-knife').reserved,false);
  for(const uid of ['alice','bob']){
   const notifications=(await req('/notifications',uid)).data.filter((x:any)=>x.trade_id===id);
   assert.equal(notifications.filter((x:any)=>x.kind==='CLOSED_UNVERIFIED_BY_BOTH').length,uid==='bob'?1:0,'alice confirmed it herself');
   assert.equal(notifications.filter((x:any)=>['STEAM_DECLINED','STEAM_REVERSED','STEAM_COMPLETED'].includes(x.kind)).length,0);
  }
  assert.equal((await req('/trades','alice','POST',{recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']})).status,201);
 }finally{await close()}
});

test('chat inbox: recipient-only coalesced alerts, read ownership and new alerts after reading',async()=>{
 const {app,close}=await makeApp(await testConfig());
 try{
  await app.listen(0,'127.0.0.1');const req=sessionClient(await app.getUrl()+'/api/v1');
  const t=await req('/trades','alice','POST',{recipientId:'bob',offeredAssetIds:['a-knife'],requestedAssetIds:['b-gloves']});assert.equal(t.status,201);
  const id=t.data.id,path='/trades/'+id+'/messages';
  const empty=await req(path,'bob');assert.equal(empty.status,200);assert.deepEqual(empty.data,[]);
  const sends=await Promise.all(['Private offer details','Would you consider another skin?'].map(body=>req(path,'alice','POST',{body})));
  assert.deepEqual(sends.map(r=>r.status),[201,201]);
  const alerts=async(actor:string)=>(await req('/notifications',actor)).data.filter((n:any)=>n.kind==='MESSAGE_RECEIVED');
  const bobAlerts=await alerts('bob');assert.equal(bobAlerts.length,1);const notice=bobAlerts[0];
  assert.equal(notice.trade_id,id);assert.equal(notice.read_at,null);assert.equal(notice.message,'New message from Alice');
  assert.equal((await alerts('alice')).length,0);assert.equal((await alerts('charlie')).length,0);
  assert.equal((await req('/notifications/'+notice.id+'/read','alice','PATCH')).status,404);
  assert.equal((await req(path,'charlie')).status,404);
  assert.equal((await req(path+'?before='+sends[0]!.data.id,'charlie')).status,404);
  assert.equal((await req(path+'?before=invalid%20cursor','bob')).status,422);
  assert.equal((await req(path+'?before=missing','bob')).status,404);
  const messages=await req(path,'bob');assert.equal(messages.status,200);assert.equal(messages.data.length,2);
  const older=await req(path+'?before='+messages.data[1].id,'bob');assert.equal(older.status,200);assert.deepEqual(older.data,[messages.data[0]]);
  assert.equal((await req('/notifications/'+notice.id+'/read','bob','PATCH')).status,200);
  assert.equal((await req(path,'alice','POST',{body:'New message after reading'})).status,201);
  const after=await alerts('bob');assert.equal(after.length,2);assert.equal(after.filter((n:any)=>!n.read_at).length,1);assert.notEqual(after.find((n:any)=>!n.read_at).id,notice.id);
  assert.equal((await req(path,'bob','POST',{body:'Thanks!'})).status,201);
  assert.equal((await alerts('alice')).length,1);
  assert.equal((await req('/trades/'+id,'bob')).data.version,1,'chat must not invalidate an agreement revision');
 }finally{await close()}
});
