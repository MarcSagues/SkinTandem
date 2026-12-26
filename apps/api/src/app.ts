import {REP_BADGE_SERVICE,RepBadgeController,RepBadgeService} from './rep-badge.ts';
import 'reflect-metadata';
import { Module, Catch, HttpException, type ExceptionFilter, type ArgumentsHost, type INestApplication } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiController, SERVICE } from './controller.ts';
import { connectDb, migrate, type Config } from './db.ts';
import { MarketplaceService } from './service.ts';
import { AuthController, SessionGuard, TermsGuard, SESSION_SERVICE, AUTH_SETTINGS, allowedOrigins, type AuthSettings } from './auth.ts';
import { SteamOnboardingService } from './steam-onboarding.ts';
import { SteamLoginFlow } from './steam-login-flow.ts';
import { SteamDirectVerifier } from '../../../packages/steam-adapter/src/openid.ts';
import { SessionService, SESSION_COOKIE } from './session.ts';
import { ApiError } from './errors.ts';
import { startMaintenance } from './maintenance.ts';
import { identityHasher, vapidKey } from './derived-keys.ts';
import { LAUNCH_METRICS, LaunchMetrics, LaunchMetricsController } from './launch-metrics.ts';
import { Monitor, startMonitor } from './monitor.ts';
import { AUTO_LIST, AutoList, AutoListController } from './auto-list.ts';
import { SKIN_ALERTS, SkinAlerts, SkinAlertsController, startSkinAlerts } from './skin-alerts.ts';
import { ApplePush } from './apple-push.ts';
import { startPush, WEB_PUSH, WebPush, WebPushController } from './web-push.ts';
import { BlockController, BlockService, BLOCK_SERVICE } from './blocks.ts';
import { TraderDirectory, TraderDirectoryController, DIRECTORY_SERVICE } from './trader-directory.ts';
import { AccountController, AccountService, ACCOUNT_SERVICE } from './account.ts';
import { ModerationService } from './moderation.ts';
import { TradingSetupService, TradeTokenCipher, seedDemoTradingSetup } from './trading-setup.ts';
import { TradingSetupController, TRADING_SETUP_SERVICE } from './trading-setup-controller.ts';
import { ModerationController, MODERATION_SERVICE } from './moderation-controller.ts';
import { ExchangeRates, ExchangeRatesController, EXCHANGE_RATES, DEMO_RATES, loadEcb } from './exchange-rates.ts';
import { TradeCompletion, TradeCompletionController, TRADE_COMPLETION, startCompletionSweep } from './trade-completion.ts';
import { InventorySyncController, InventorySyncService, INVENTORY_SYNC_SERVICE, DEFAULT_SYNC_OPTIONS } from './inventory-sync.ts';
import { Cs2SpaceInspectionClient } from '../../../packages/steam-adapter/src/inspection.ts';
import { InspectionEnrichment } from './inspection-enrichment.ts';
import { SteamProfileClient } from '../../../packages/steam-adapter/src/profile.ts';
import { SteamProfileSync } from './steam-profile.ts';
import { SteamInventoryClient } from '../../../packages/steam-adapter/src/inventory.ts';
import { RateLimiter, DEFAULT_RATE_POLICY, AddressRateGuard, ActorRateGuard } from './rate-limit.ts';
import { DomainError } from '../../../packages/trade-domain/src/index.ts';
import { createMetrics, requestObservability, metricsHandler, type Metrics, type LogFn, type ObservedRequest } from './observability.ts';
// body-parser errors carry a 4xx status and an `entity.*`/`request.*` type. Map them to the stable
// error shape instead of a 500; never echo the raw body or parser message back to the client.
function bodyParserError(error:unknown):{status:number;body:{error:string;message:string}}|undefined{
 if(!error||typeof error!=='object')return undefined;
 const {status,type}=error as {status?:unknown;type?:unknown};
 if(typeof status!=='number'||status<400||status>499||typeof type!=='string'||!/^(entity|request|charset|encoding)\./.test(type))return undefined;
 if(status===413)return {status,body:{error:'PAYLOAD_TOO_LARGE',message:'Request body too large'}};
 if(type==='entity.parse.failed')return {status:400,body:{error:'INVALID_JSON',message:'Malformed JSON body'}};
 return {status,body:{error:'INVALID_REQUEST_BODY',message:'Unsupported request body'}};
}
/** S26-A: PostgreSQL restarting, unreachable or out of connections: temporary, not a bug. */
export const databaseDown=(e:unknown):boolean=>{const x=e as {code?:unknown;message?:unknown}|null,code=String(x?.code??'');
 return /^(57P0[1-3]|08\d{3}|53300|ECONNREFUSED|ECONNRESET|EPIPE)$/.test(code)||/^(Connection terminated|timeout exceeded when trying to connect|Client has encountered a connection error)/.test(String(x?.message??''))};
@Catch()
class ErrorFilter implements ExceptionFilter {constructor(private readonly metrics:Metrics,private readonly log?:LogFn){}catch(error:unknown,host:ArgumentsHost){const r=host.switchToHttp().getResponse<Response>(),req=host.switchToHttp().getRequest<ObservedRequest>();if(error instanceof ApiError||error instanceof DomainError){return r.status(error.status).json({error:error.code,message:error.message})}const parserError=bodyParserError(error);if(parserError)return r.status(parserError.status).json(parserError.body);if(error instanceof HttpException)return r.status(error.getStatus()).json({error:'HTTP_ERROR',message:error.message});if(error&&typeof error==='object'&&'code' in error&&error.code==='23505')return r.status(409).json({error:'CONFLICT',message:'An existing record conflicts with this operation'});// Error name only: messages and stacks can contain SQL, parameters or personal data.
 // S26-X: PostgreSQL cannot store U+0000. It is what someone sent, not a fault here: it must not wake the operator up.
 if((error as {code?:unknown}|null)?.code==='22021')return r.status(422).json({error:'INVALID_INPUT',message:'Remove the characters that cannot be read and try again'});
 if(databaseDown(error)){this.metrics.inc('skintandem_database_unavailable_total');r.status(503).setHeader('Retry-After','5').json({error:'SERVICE_UNAVAILABLE',message:'SkinTandem is restarting or busy. Try again in a moment.'});return}
 this.metrics.inc('skintandem_unhandled_errors_total');const name=error instanceof Error?error.name:typeof error;if(this.log)this.log({level:'error',msg:'unhandled_exception',requestId:req?.requestId??null,error:name});else console.error('Unhandled API exception:',name);return r.status(500).json({error:'INTERNAL_ERROR',message:'Unexpected server error'})}}
/** Steam mode fails closed: every piece must be present and HTTPS, or the API does not start. */
function assertSteamDeployment(config:Config){
 const s=config.steam;
 if(!s)throw Error('Steam mode requires STEAM_REALM, STEAM_CALLBACK_URL and WEB_ORIGIN');
 if(!config.databaseUrl)throw Error('Steam mode requires DATABASE_URL (standalone PostgreSQL)');
 if(!config.tradeLinkKey)throw Error('Steam mode requires TRADE_LINK_KEY');
 let web:URL,realm:URL,cb:URL;
 try{web=new URL(s.webOrigin);realm=new URL(s.realm);cb=new URL(s.callbackUrl)}catch{throw Error('Steam mode URLs are invalid')}
 if(web.protocol!=='https:'||web.origin!==s.webOrigin)throw Error('WEB_ORIGIN must be an exact https origin, without path');
 if(realm.protocol!=='https:'||cb.protocol!=='https:'||cb.origin!==realm.origin)throw Error('STEAM_REALM and STEAM_CALLBACK_URL must be https on the same origin');
 if(cb.pathname!=='/api/v1/auth/steam/callback')throw Error('STEAM_CALLBACK_URL must end in /api/v1/auth/steam/callback');
 if(config.seed)throw Error('Steam mode never seeds demo data');
}
export async function makeApp(config:Config):Promise<{app:INestApplication;metrics:Metrics;close:()=>Promise<void>}>{
 // Two modes. demo: fictional accounts, never public. steam: real Steam sign-in, fails closed on any missing piece.
 if(!config.demo)assertSteamDeployment(config);
 const metrics=createMetrics(),log=config.log;
 const db=await connectDb({...config,onPoolError:code=>{metrics.inc('skintandem_db_idle_client_errors_total');log?.({level:'warn',msg:'db_idle_client_error',code});config.onPoolError?.(code)}});try{await migrate(db,config);const cipher=TradeTokenCipher.fromConfig(config.demo,config.tradeLinkKey);
 if(config.demo&&config.seed!==false&&!(await db.query('SELECT 1 FROM steam_trading_setup LIMIT 1')).length)await seedDemoTradingSetup(db,cipher);
 const inspection=!config.demo&&config.inspection?new InspectionEnrichment(db,new Cs2SpaceInspectionClient(config.inspection.apiKey,config.inspectionFetch)):undefined;
 const identityHash=identityHasher(config.tradeLinkKey),push=new WebPush(db,vapidKey(config.tradeLinkKey),config.steam?.webOrigin??'http://localhost:3000',undefined,undefined,config.apple?new ApplePush(config.apple):undefined,log);
 const service=new MarketplaceService(db,!config.demo&&config.profileFetch?new SteamProfileSync(db,new SteamProfileClient(config.profileFetch)):undefined,config.demo?0:15_000);const sessions=new SessionService(db,config.demo?'DEMO':'STEAM');
 const launch=new LaunchMetrics(db),monitor=new Monitor(db,metrics,{webhook:config.alertWebhook,log,site:config.steam?.webOrigin??''}),moderation=new ModerationService(db,identityHash);
 const steamClient=new SteamInventoryClient(config.inventoryFetch),readSteam=steamClient.fetchInventory.bind(steamClient);
 // A private inventory is an answer from Steam, not a failure of Steam.
 steamClient.fetchInventory=async id=>{try{const r=await readSteam(id);monitor.steamRead(r.kind==='OK'||r.kind==='PRIVATE');return r}catch(e){monitor.steamRead(false);throw e}};
 const inventorySync=new InventorySyncService(db,steamClient,{...DEFAULT_SYNC_OPTIONS,...config.inventorySync},inspection),autoList=new AutoList(db,service),completion=new TradeCompletion(db,service,inventorySync,Date.now,autoList,3000);
 const accounts=new AccountService(db,identityHash),skinAlerts=new SkinAlerts(db,service);
 const settings:AuthSettings=config.demo?{mode:'demo'}:{mode:'steam',webOrigin:config.steam!.webOrigin,callbackUrl:config.steam!.callbackUrl,
  flow:new SteamLoginFlow(new SteamOnboardingService(db,{mode:'approved',demo:false,openId:{realm:config.steam!.realm,callbackUrl:config.steam!.callbackUrl}},new SteamDirectVerifier(config.steamFetch)),sessions)};
 @Module({controllers:[RepBadgeController,SkinAlertsController,LaunchMetricsController,AutoListController,WebPushController,ExchangeRatesController,TradeCompletionController,BlockController,TraderDirectoryController,AccountController,ApiController,AuthController,ModerationController,TradingSetupController,InventorySyncController],providers:[{provide:SKIN_ALERTS,useValue:skinAlerts},{provide:LAUNCH_METRICS,useValue:{launch,monitor,metrics,log,isModerator:(a:string)=>moderation.isModerator(a)}},{provide:AUTO_LIST,useValue:autoList},{provide:WEB_PUSH,useValue:push},{provide:EXCHANGE_RATES,useValue:config.demo?new ExchangeRates(null,DEMO_RATES):new ExchangeRates(config.ratesFetch??loadEcb,null,log)},{provide:SERVICE,useValue:service},{provide:SESSION_SERVICE,useValue:sessions},{provide:BLOCK_SERVICE,useValue:new BlockService(db)},{provide:REP_BADGE_SERVICE,useValue:new RepBadgeService(db)},{provide:DIRECTORY_SERVICE,useValue:new TraderDirectory(db,!config.demo)},{provide:ACCOUNT_SERVICE,useValue:accounts},{provide:AUTH_SETTINGS,useValue:settings},{provide:MODERATION_SERVICE,useValue:moderation},{provide:TRADING_SETUP_SERVICE,useValue:new TradingSetupService(db,cipher)},{provide:INVENTORY_SYNC_SERVICE,useValue:inventorySync},{provide:TRADE_COMPLETION,useValue:completion}]}) class AppModule{}
 const app=await NestFactory.create<NestExpressApplication>(AppModule,{logger:['error','warn'],bodyParser:true});// Request IDs, access logs and HTTP metrics wrap everything, including body-parser and auth failures.
 if(config.trustProxy)app.set('trust proxy',/^\d+$/.test(config.trustProxy)?Number(config.trustProxy):config.trustProxy.split(',').map(x=>x.trim()));
 app.disable('x-powered-by');
 // The API only returns JSON: nothing it serves may run, be framed or be sniffed as a page (the demo's Swagger UI excepted).
 app.use((req:Request,res:Response,next:()=>void)=>{if(!config.demo||req.path.startsWith('/api/')){res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");res.setHeader('X-Content-Type-Options','nosniff')}next()});
 app.use((req:Request&{skinTandemIdentity?:{actor:string}},res:Response,next:()=>void)=>{
  // S26-A: after someone changes their listings, inventory or trades, the Market reads theirs again.
  if(req.method!=='GET'&&/^\/api\/v1\/(listings|me\/(inventory|trading-setup)|trades\/[^/]+\/(accept|cancel|received|closure|revisions))(\/|$)/.test(req.path))res.on('finish',()=>{if(req.skinTandemIdentity&&res.statusCode<400)service.touchMarket(req.skinTandemIdentity.actor)});next()});
 app.use((req:Request&{skinTandemIdentity?:{actor:string}},res:Response,next:()=>void)=>{res.on('finish',()=>{if(req.skinTandemIdentity)launch.seen(req.skinTandemIdentity.actor)});next()});
 app.use(requestObservability(metrics,log));app.use('/metrics',(req:ObservedRequest,res:Response,next:()=>void)=>req.method==='GET'?void metricsHandler(metrics,db,config.metricsToken)(req,res):next());
 app.useGlobalFilters(new ErrorFilter(metrics,log));app.useBodyParser('json',{limit:'96kb'}) /* 1000 item ids in one bulk listing */;
 const limiter=new RateLimiter({...DEFAULT_RATE_POLICY,...config.rateLimits},Date.now,50_000,bucket=>metrics.inc('skintandem_rate_limited_total',{bucket})),reflector=app.get(Reflector);
 // Order matters: address cap before any session lookup, per-actor caps once the session is known.
 app.useGlobalGuards(new AddressRateGuard(reflector,limiter),new SessionGuard(reflector,sessions,settings),new ActorRateGuard(reflector,limiter),...(config.demo?[]:[new TermsGuard(reflector,a=>accounts.hasAcceptedTerms(a))]));
 app.enableCors({origin:allowedOrigins(settings),methods:['GET','POST','PATCH','PUT','DELETE'],allowedHeaders:['content-type','x-csrf-token'],exposedHeaders:['retry-after','x-request-id'],credentials:true});
 if(config.demo){const swagger=SwaggerModule.createDocument(app,new DocumentBuilder().setTitle('SkinTandem API').setDescription('P2P CS2 skin negotiation. Demo mode or approved Steam sign-in. No Steam trading automation; offer linkage stays unverified without authorized evidence.').setVersion('0.14.0').addCookieAuth(SESSION_COOKIE,{type:'apiKey',in:'cookie'},'session').build());SwaggerModule.setup('docs',app,swagger)}
 await app.init();const stopMaintenance=config.demo?()=>{}:startMaintenance(db,log),stopSweep=config.demo?()=>{}:startCompletionSweep(completion,log),stopPush=config.demo?()=>{}:startPush(push,log),stopAlerts=config.demo?()=>{}:startSkinAlerts(skinAlerts,log),stopMonitor=config.demo?()=>{}:startMonitor(monitor);
 return {app,metrics,close:async()=>{stopMaintenance();stopSweep();stopPush();stopAlerts();stopMonitor();await app.close();await db.close()}}
 }catch(e){await db.close();throw e}
}
