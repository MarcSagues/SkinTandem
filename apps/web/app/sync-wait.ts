// S26-AP: how long the sync button waits.
/** Seconds until Steam can be asked again; never more than the wait itself, whatever this device's clock says. */
export function syncWait(s:{lastAttemptAt:string|null;nextSyncAt:string|null}|null,now:number):number{
 if(!s?.nextSyncAt)return 0;
 const next=Date.parse(s.nextSyncAt),whole=s.lastAttemptAt?next-Date.parse(s.lastAttemptAt):300_000;
 return Math.max(0,Math.ceil(Math.min(next-now,whole)/1000))||0;
}
