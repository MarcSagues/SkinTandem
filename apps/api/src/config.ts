import type { Config } from './db.ts';
import { jsonStdout } from './observability.ts';
// AUTH_MODE=steam enables real Steam sign-in (ADR-001) and requires DATABASE_URL, TRADE_LINK_KEY,
// STEAM_REALM, STEAM_CALLBACK_URL and WEB_ORIGIN. Otherwise DEMO_MODE=1 runs the fictional local demo.
// LOG_FORMAT=json (default) writes one redacted JSON line per request; LOG_FORMAT=off silences access logs.
// ALERT_WEBHOOK_URL (https, Discord or Slack) gets a message when something fails and when it is over (monitor.ts).
// METRICS_TOKEN (24+ characters) enables GET /metrics with `Authorization: Bearer <token>`.
// APNS_KEY_BASE64, APNS_KEY_ID and APNS_TEAM_ID (scripts/iphone-push.sh) turn on the notices of the iPhone app.
export const configFromEnv=():Config=>{
 const steam=process.env.AUTH_MODE==='steam';
 return {demo:!steam&&process.env.DEMO_MODE==='1',databaseUrl:process.env.DATABASE_URL,dataDir:steam?undefined:process.env.PGLITE_PATH||'.local-db',seed:!steam,
  log:process.env.LOG_FORMAT==='off'?undefined:jsonStdout,metricsToken:process.env.METRICS_TOKEN||undefined,alertWebhook:process.env.ALERT_WEBHOOK_URL||undefined,tradeLinkKey:process.env.TRADE_LINK_KEY||undefined,trustProxy:process.env.TRUST_PROXY||undefined,
  apple:steam&&process.env.APNS_KEY_BASE64?{keyBase64:process.env.APNS_KEY_BASE64,keyId:process.env.APNS_KEY_ID??'',teamId:process.env.APNS_TEAM_ID??'',topic:process.env.APNS_TOPIC||'com.skintandem.app'}:undefined,
  inspection:steam&&process.env.INSPECTION_SOURCE==='cs2-space'?{apiKey:process.env.CS2_SPACE_API_KEY??''}:undefined,
  steam:steam?{realm:process.env.STEAM_REALM??'',callbackUrl:process.env.STEAM_CALLBACK_URL??'',webOrigin:process.env.WEB_ORIGIN??''}:undefined};
};
