import { CanActivate, Controller, createParamDecorator, ExecutionContext, Get, Post, Body, Req, Res, HttpCode, Inject, SetMetadata, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response, CookieOptions } from 'express';
import { z } from 'zod';
import { fail, ApiError } from './errors.ts';
import { RateLimit } from './rate-limit.ts';
import { SESSION_COOKIE, SESSION_TTL_SECONDS, SessionService, type SessionIdentity } from './session.ts';
import type { SteamLoginFlow } from './steam-login-flow.ts';
import { STEAM_LOGIN_TTL_SECONDS } from './steam-onboarding.ts';

export const SESSION_SERVICE='SESSION_SERVICE';
export const AUTH_SETTINGS='AUTH_SETTINGS';
export const LOCAL_WEB_ORIGINS=['http://127.0.0.1:3000','http://localhost:3000'] as const;
export const STEAM_BINDING_COOKIE='skintandem_steam_binding';
const STEAM_COOKIE_PATH='/api/v1/auth/steam';

/**
 * demo: fictional accounts, local HTTP origins, non-Secure cookies, Steam routes answer 503.
 * steam: approved real Steam sign-in (ADR-001), one HTTPS web origin, Secure cookies, demo login refused.
 */
export type AuthSettings=
 | {mode:'demo'}
 | {mode:'steam';webOrigin:string;callbackUrl:string;flow:SteamLoginFlow};

const publicKey='local:allow-anonymous';
export const Anonymous=()=>SetMetadata(publicKey,true);
type AuthenticatedRequest=Request&{skinTandemIdentity?:SessionIdentity};
export const Actor=createParamDecorator((_data:unknown,ctx:ExecutionContext)=>{
 const req=ctx.switchToHttp().getRequest<AuthenticatedRequest>();
 if(!req.skinTandemIdentity)fail(401,'AUTH_REQUIRED','Sign in to SkinTandem first');return req.skinTandemIdentity.actor;
});
export const allowedOrigins=(s:AuthSettings):string[]=>s.mode==='demo'?[...LOCAL_WEB_ORIGINS]:[s.webOrigin];
export const isTrustedLocalOrigin=(origin:unknown)=>typeof origin==='string'&&(LOCAL_WEB_ORIGINS as readonly string[]).includes(origin);
const sessionCookieOptions=(s:AuthSettings):CookieOptions=>({httpOnly:true,sameSite:'strict',secure:s.mode==='steam',path:'/api/v1'});
// Lax is required: the Steam callback arrives as a cross-site top-level GET navigation.
const bindingCookieOptions:CookieOptions={httpOnly:true,sameSite:'lax',secure:true,path:STEAM_COOKIE_PATH};

function readCookie(req:Request,name:string):string|undefined {
 const values=(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));
 if(values.length!==1)return undefined;
 return values[0]!.slice(name.length+1);
}
export const sessionCookie=(req:Request)=>readCookie(req,SESSION_COOKIE);
function rejectForeignOrigin(req:Request,required:boolean,s:AuthSettings){
 const origin=req.headers.origin;
 if((required||origin!==undefined)&&!(typeof origin==='string'&&allowedOrigins(s).includes(origin)))fail(403,'ORIGIN_REJECTED','Untrusted browser origin');
}

@Injectable()
export class SessionGuard implements CanActivate {
 constructor(private readonly reflector:Reflector,@Inject(SESSION_SERVICE) private readonly sessions:SessionService,@Inject(AUTH_SETTINGS) private readonly settings:AuthSettings){}
 async canActivate(ctx:ExecutionContext):Promise<boolean>{
  if(this.reflector.getAllAndOverride<boolean>(publicKey,[ctx.getHandler(),ctx.getClass()]))return true;
  const req=ctx.switchToHttp().getRequest<AuthenticatedRequest>(),res=ctx.switchToHttp().getResponse<Response>();
  res.setHeader('Cache-Control','no-store');
  // Never derive identity from headers, query strings, actor IDs in bodies or Steam claims.
  const token=sessionCookie(req),method=req.method.toUpperCase();
  rejectForeignOrigin(req,!['GET','HEAD','OPTIONS'].includes(method),this.settings);
  // Reads are bound to the active browser session too, so a stale tab cannot show another account's data.
  const csrf=req.headers['x-csrf-token'];
  req.skinTandemIdentity=await this.sessions.verifyCsrf(token,typeof csrf==='string'?csrf:undefined);
  return true;
 }
}

const BEFORE_TERMS='skintandem:before-terms';
/** A write that works before accepting the terms: accepting them, leaving, and deleting the account. */
export const BeforeTerms=()=>SetMetadata(BEFORE_TERMS,true);
/**
 * S26-K (ADR-019): with real accounts, nobody trades, lists or writes without having said they are 18 and accepted the terms in force.
 * Reading stays open, so the site can show what it is asking for. Runs after SessionGuard. The demo has no real people.
 */
@Injectable()
export class TermsGuard implements CanActivate {
 private readonly accepted=new Set<string>();
 constructor(private readonly reflector:Reflector,private readonly hasAccepted:(actor:string)=>Promise<boolean>){}
 async canActivate(ctx:ExecutionContext):Promise<boolean>{
  const req=ctx.switchToHttp().getRequest<AuthenticatedRequest>(),actor=req.skinTandemIdentity?.actor;
  if(!actor||['GET','HEAD','OPTIONS'].includes(req.method.toUpperCase())||this.accepted.has(actor))return true;
  if(this.reflector.getAllAndOverride<boolean>(BEFORE_TERMS,[ctx.getHandler(),ctx.getClass()]))return true;
  if(!await this.hasAccepted(actor))fail(403,'TERMS_REQUIRED','Confirm that you are 18 or older and accept the terms to continue');
  if(this.accepted.size>=50_000)this.accepted.clear();
  this.accepted.add(actor);
  return true;
 }
}

const DemoLogin=z.object({actor:z.enum(['alice','bob','charlie','mod','mod2'])}).strict();
// Only these codes travel back to the web after a failed Steam sign-in; never messages or assertion data.
const LOGIN_FAILURE_CODES=new Set(['STEAM_CHALLENGE_INVALID','STEAM_ASSERTION_INVALID','STEAM_ASSERTION_REPLAY','STEAM_ASSERTION_UNVERIFIED',
 'STEAM_VERIFICATION_UNAVAILABLE','STEAM_ACCOUNT_CONFLICT','STEAM_ONBOARDING_DEMO_DB','STEAM_IDENTITY_NOT_VERIFIED','RATE_LIMITED']);

@ApiTags('Authentication')
@Controller('api/v1/auth')
export class AuthController {
 constructor(@Inject(SESSION_SERVICE) private readonly sessions:SessionService,@Inject(AUTH_SETTINGS) private readonly settings:AuthSettings){}

 @Anonymous()
 @Get('capabilities')
 capabilities(@Res({passthrough:true})res:Response){
  res.setHeader('Cache-Control','no-store');
  if(this.settings.mode==='steam')return {mode:'steam',demoSignIn:false,steamSignIn:{available:true,startPath:'/api/v1/auth/steam/start',reason:'Sign in through Steam. SkinTandem never sees your Steam password.'}};
  return {mode:'local-demo',demoSignIn:true,steamSignIn:{available:false,reason:'Steam sign-in requires an approved verified provider and HTTPS deployment'}};
 }

 /** Demo mode keeps the fail-closed POST. */
 @Anonymous()
 @Post('steam/start')
 @HttpCode(503)
 steamStartPost(@Req()req:Request,@Res({passthrough:true})res:Response){
  rejectForeignOrigin(req,true,this.settings);res.setHeader('Cache-Control','no-store');
  fail(503,'STEAM_LOGIN_DISABLED','Steam sign-in is not enabled in the local demo');
 }

 /** Top-level navigation from the web app's "Sign in with Steam" link. */
 @Anonymous()
 @RateLimit('login')
 @Get('steam/start')
 async steamStart(@Req()req:Request,@Res()res:Response){
  res.setHeader('Cache-Control','no-store');
  if(this.settings.mode!=='steam')fail(503,'STEAM_LOGIN_DISABLED','Steam sign-in is not enabled in the local demo');
  const challenge=await this.settings.flow.begin(typeof req.query.src==='string'&&/^[a-z0-9_.-]{1,40}$/.test(req.query.src)?req.query.src:undefined,req.query.remember==='1');
  res.cookie(STEAM_BINDING_COOKIE,challenge.browserBinding,{...bindingCookieOptions,maxAge:STEAM_LOGIN_TTL_SECONDS*1000});
  res.redirect(303,challenge.redirectUrl);
 }

 @Anonymous()
 @RateLimit('login')
 @Get('steam/callback')
 async steamCallback(@Req()req:Request,@Res()res:Response){
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
  if(this.settings.mode!=='steam')fail(503,'STEAM_LOGIN_DISABLED','Steam sign-in is not enabled in the local demo');
  const {webOrigin,callbackUrl,flow}=this.settings;
  res.clearCookie(STEAM_BINDING_COOKIE,bindingCookieOptions);
  try{
   // Rebuild from the registered callback plus the raw query. Never from Host or forwarded headers.
   const raw=req.originalUrl.indexOf('?')>=0?req.originalUrl.slice(req.originalUrl.indexOf('?')+1):'';
   const state=new URLSearchParams(raw).getAll('state');
   const binding=readCookie(req,STEAM_BINDING_COOKIE);
   if(state.length!==1||!binding)fail(401,'STEAM_CHALLENGE_INVALID','Steam login challenge is invalid or expired');
   const session=await flow.complete({state:state[0]!,browserBinding:binding,callbackUrl:`${callbackUrl}?${raw}`},sessionCookie(req));
   // S26-K: without "Remember me" the cookie has no date, so it goes when the browser closes.
   res.cookie(SESSION_COOKIE,session.sessionToken,{...sessionCookieOptions(this.settings),...(session.remember?{maxAge:SESSION_TTL_SECONDS*1000}:{})});
   res.redirect(303,`${webOrigin}/`);
  }catch(e){
   const code=e instanceof ApiError&&LOGIN_FAILURE_CODES.has(e.code)?e.code:'STEAM_LOGIN_FAILED';
   res.redirect(303,`${webOrigin}/?login=failed&reason=${code}`);
  }
 }

 @Anonymous()
 @RateLimit('login')
 @Post('demo')
 @HttpCode(200)
 async login(@Req()req:Request,@Res({passthrough:true})res:Response,@Body()body:unknown){
  rejectForeignOrigin(req,true,this.settings);
  if(this.settings.mode!=='demo')fail(403,'DEMO_DISABLED','Demo sign-in is not available');
  if(!req.is('application/json'))fail(415,'INVALID_CONTENT_TYPE','Use application/json');
  const parsed=DemoLogin.safeParse(body);if(!parsed.success)fail(422,'INVALID_INPUT','Select a demo account');
  const session=await this.sessions.issue(parsed.data.actor,sessionCookie(req));
  res.setHeader('Cache-Control','no-store');
  res.cookie(SESSION_COOKIE,session.sessionToken,{...sessionCookieOptions(this.settings),maxAge:SESSION_TTL_SECONDS*1000});
  return {actor:session.actor,csrfToken:session.csrfToken,expiresAt:session.expiresAt,mode:'local-demo'};
 }

 @Anonymous()
 @Get('session')
 async session(@Req()req:Request,@Res({passthrough:true})res:Response){
  rejectForeignOrigin(req,false,this.settings);res.setHeader('Cache-Control','no-store');
  const identity=await this.sessions.resolve(sessionCookie(req));if(!identity)fail(401,'AUTH_REQUIRED','Sign in to SkinTandem first');
  return {...identity,mode:this.settings.mode==='steam'?'steam':'local-demo'};
 }

 @BeforeTerms()
 @Post('logout-all')
 @HttpCode(200)
 async logoutAll(@Actor()actor:string,@Res({passthrough:true})res:Response){
  await this.sessions.revokeAll(actor);res.clearCookie(SESSION_COOKIE,sessionCookieOptions(this.settings));
  return {signedOut:true};
 }

 @BeforeTerms()
 @Post('logout')
 @HttpCode(200)
 async logout(@Req()req:Request,@Res({passthrough:true})res:Response){
  await this.sessions.revoke(sessionCookie(req));res.clearCookie(SESSION_COOKIE,sessionCookieOptions(this.settings));
  return {signedOut:true};
 }
}
