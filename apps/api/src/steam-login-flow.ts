import type { IssuedSession, SessionService } from './session.ts';
import { fail } from './errors.ts';

export interface SteamLoginChallenge {
 state:string;
 browserBinding:string;
 redirectUrl:string;
 expiresAt:string;
}
export interface SteamLoginCompletion {
 state:string;
 browserBinding:string;
 callbackUrl:string;
}
export type SteamEnrollmentResult=
 | {verification:'SIMULATED';steamId64:string}
 | {verification:'VERIFIED';actor:string;steamId64:string;remember?:boolean};
export interface SteamEnrollmentPort {
 begin(source?:string,remember?:boolean):Promise<SteamLoginChallenge>;
 complete(input:SteamLoginCompletion):Promise<SteamEnrollmentResult>;
}
/**
 * Server-only coordinator. HTTP handlers MUST NOT accept enrollment or
 * verification results as request body fields. Only a configured provider
 * can return a VERIFIED result. No public controller registers this flow
 * in the local demo. SIMULATED evidence is explicitly incapable of login.
 */
export class SteamLoginFlow {
 constructor(private readonly enrollment:SteamEnrollmentPort,private readonly sessions:Pick<SessionService,'issueSteam'>){}
 async begin(source?:string,remember=false):Promise<SteamLoginChallenge>{return this.enrollment.begin(source,remember)}
 async complete(input:SteamLoginCompletion,priorSession?:string):Promise<IssuedSession>{
  const account=await this.enrollment.complete(input);
  if(account.verification!=='VERIFIED')fail(403,'STEAM_IDENTITY_NOT_VERIFIED','Steam login requires an authorized identity verification');
  return this.sessions.issueSteam(account,priorSession);
 }
}
