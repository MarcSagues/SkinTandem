import {tr,intl} from './i18n';
import {fadeLabel} from './fade';
import {missingPriceReason} from './pricing-status';
export type Api = <T>(path:string,method?:string,body?:unknown)=>Promise<T>;
/** slot, wear (0 = unscraped) and pattern come from the item certificate when it is trusted (S07-E). */
export type Decoration={name:string;icon:string|null;slot?:number;wear?:number;pattern?:number};
export type Attachments={stickers:Decoration[];charms:Decoration[]};
export type ItemDetails = {accessory_prices?:Record<string,number>|null;attachments?:Attachments|null;stickers?:string[]|null;float?:number|string|null;phase?:string|null;paint_seed?:number|null;paint_index?:number|null;inspect_link?:string|null;/** Visitors: what the 3D view needs, without the item's number on Steam (S26-AV). */view_code?:string|null;float_source?:string|null;seed_source?:string|null;finish_source?:string|null};
export const formatItemFloat=(value:ItemDetails['float'])=>{
 if(value==null||value==='')return '';
 const n=Number(value);return Number.isFinite(n)&&n>=0&&n<=1?(n>0&&n<0.000000005?n.toExponential(6):n.toFixed(8)):'';
};
export function stickerLabel(stickers?:readonly string[]|null){
 const counts=new Map<string,number>();
 for(const name of stickers??[])counts.set(name,(counts.get(name)??0)+1);
 return [...counts].map(([name,n])=>n===1?name:n+'× '+name).join(' · ');
}
export const itemDetailText=(item:ItemDetails & {wear?:string|null;title?:string})=>[item.wear==='No wear'?null:item.wear,item.phase,item.paint_index!=null?tr('Finish #')+item.paint_index:null,formatItemFloat(item.float)?tr('Float ')+formatItemFloat(item.float):null,item.paint_seed!=null?tr('Pattern #')+item.paint_seed:null,fadeLabel(item.title,item.paint_seed),item.stickers?.length?'Stickers: '+stickerLabel(item.stickers):null,item.attachments?.charms[0]?'Charm: '+item.attachments.charms[0].name:null].filter(Boolean).join(' · ');
export const safeInspectLink=(value:ItemDetails['inspect_link'])=>typeof value==='string'&&value.length<=4200&&/^steam:\/\/run\/730\/\/\+csgo_econ_action_preview%20(?:[0-9A-F]{2}){8,2048}$/.test(value)?value:null;
export const metadataTooltip=(item:ItemDetails)=>[item.float_source?'Float: '+item.float_source:null,item.seed_source?'Pattern: '+item.seed_source:null,item.finish_source?'Finish: '+item.finish_source:null].filter(Boolean).join(' · ')||tr('Item details');
export interface Item extends ItemDetails {
 price_state?:string|null;quote_listings?:number|null;ask_margin_pct?:number|null;ask_minor?:number|null;max_discount_pct?:number|null;
 id:string;owner_id:string;title:string;category:string;wear:string;phase:string|null;price_minor:number;tradable:boolean;listed:boolean;float:string|number|null;price_known?:boolean;icon_path?:string|null;sync_required?:boolean;
 source?:string;sampled_at?:string;price_source?:string|null;price_observed_at?:string|null;catalog_key?:string;reserved?:boolean;listing_id?:string|null;wanted_kind?:string|null;wanted_category?:string|null;wanted_title?:string|null;wanted_min_minor?:number|null;wanted_max_minor?:number|null;
}
export interface Listing extends Item {
 listing_id:string;owner_name:string;owner_avatar?:string|null;wanted_kind:string;wanted_category:string|null;wanted_title:string|null;wanted_min_minor:number|null;wanted_max_minor:number|null;accepts_items_i_own:boolean;
}
export interface Prefill {recipientId:string;recipientName:string;offeredAssetIds:string[];requestedAssetIds:string[]}
export type TradeStatus='SENT'|'COUNTERED'|'AGREED'|'PENDING_ON_STEAM'|'TRADE_PROTECTION'|'FINAL'|'WITHDRAWN'|'DECLINED'|'EXPIRED'|'REVERSED'|'MISMATCH'|'CLOSED_UNVERIFIED'|'SUPERSEDED';
export type TradeTab='Action needed'|'Waiting'|'On Steam'|'Completed';
/** S06-F: enough to draw a thumbnail of a skin in the trades list. */
export interface TradePreview {title:string;phase?:string|null;catalog_key?:string|null;icon_path?:string|null;rarity_color?:string|null}
export interface TradeSummary {offered_preview?:TradePreview[];requested_preview?:TradePreview[];id:string;initiator_id:string;recipient_id:string;sender_id?:string;steam_sender_id?:string|null;proposer_id:string;status:TradeStatus;version:number;current_revision:number;tab:TradeTab;updated_at:string;steam_outcome?:string|null;closure_requested_by?:string|null;closure_requested_at?:string|null;counterparty_name:string;counterparty_avatar?:string|null;offered_count:number;requested_count:number;offered_minor:string|number|null;requested_minor:string|number|null;steam_offer_id?:string|null;steam_verification?:string|null;protected_until?:string|null;steam_seen?:{state:string;observerId:string;offerId:string;seenAt:string}|null;steam_accepted_both?:boolean;canceled?:boolean;said_done?:string[]}
export interface HistoryItem {revision:number;proposer_id:string;side:'offered'|'requested';asset_id:string;snapshot_title:string;snapshot_owner_id:string;snapshot_price_minor:number;snapshot_price_source?:string|null;snapshot_price_observed_at?:string|null;snapshot_attachments?:Attachments|null;snapshot_stickers?:string[]|null;snapshot_wear?:string|null;snapshot_float?:number|null;snapshot_phase?:string|null;snapshot_paint_seed?:number|null;snapshot_paint_index?:number|null;snapshot_float_source?:string|null;snapshot_seed_source?:string|null;snapshot_finish_source?:string|null;icon_path?:string|null;rarity_color?:string|null;catalog_key?:string|null}
export interface EventItem {id:string;actor_id:string|null;status:TradeStatus;kind:string;created_at:string;payload:Record<string,unknown>}
export interface TradeDetail {id:string;initiatorId:string;recipientId:string;/** S26-I: who took the job of sending it on Steam, and when. */senderId?:string|null;senderAt?:string|null;status:TradeStatus;version:number;acceptedRevision:number|null;revision:{number:number;proposerId:string;offeredAssetIds:string[];requestedAssetIds:string[]};steamOfferId?:string|null;protectedUntil?:string|null;steamVerification?:'REPORTED'|'VERIFIED';steamOutcome?:string;lastSteamObservationAt?:string|null;verificationAvailable:boolean;closureRequest?:{requestedBy:string;requestedAt:string;canFinishAt:string}|null;closureCanFinishNow?:boolean;history:HistoryItem[];events:EventItem[];steamObservations?:{observerId:string;offerId:string;state:string;seenAt:string}[]}
export interface Message {id:string;sender_id:string;body:string|null;hidden?:boolean;created_at:string}
export interface Notification {id:string;trade_id:string;kind:string;message:string;created_at:string;read_at:string|null}
export interface Profile {id:string;display_name:string;avatar_hash?:string|null;identity_verified:boolean;listed_count:number;listed_estimate_minor:number|null;completed_trades:number;reversals_last_90_days:number|null;steam_account_age_days:number|null;member_since:string|null;steam_profile_url?:string|null;rep_badge_at?:string|null;blocked_by_me?:boolean}
export {money} from './currency';
import {money} from './currency';
// Display names come from the API (owner_name, counterparty_name, /me…). Demo IDs fall back to their capitalized form;
// opaque real IDs never become a name.
const knownNames=new Map<string,string>();
export const rememberName=(id:string|null|undefined,name:string|null|undefined,avatar?:string|null)=>{if(id&&name)knownNames.set(id,name);if(id&&avatar!==undefined)knownAvatars.set(id,avatar)};
/** S06-G: Steam's avatar of a trader, by hash. The address is always built here, never taken from data. */
const knownAvatars=new Map<string,string|null>();
export const avatarOf=(id:string|undefined)=>id?knownAvatars.get(id)??null:null;
export const avatarUrl=(hash:string|null|undefined,size:'medium'|'full'='medium')=>hash&&/^[0-9a-f]{40}$/.test(hash)?`https://avatars.cloudflare.steamstatic.com/${hash}_${size}.jpg`:null;
const DEMO_NAMES:Record<string,string>={mod:tr('Morgan (moderator)'),mod2:tr('Riley (moderator)')};
export const nameOf=(id:string)=>knownNames.get(id)??DEMO_NAMES[id]??(/^[a-z]{2,20}$/.test(id)?id.charAt(0).toUpperCase()+id.slice(1):'Trader');
export const estimateTooltip=(x:{title?:string;source?:string|null;sampled_at?:string|null;price_source?:string|null;price_observed_at?:string|null;price_known?:boolean;price_minor?:number;phase?:string|null;price_state?:string|null;quote_listings?:number|null})=>{
 if(x.price_known===false||x.price_minor===0)return (x.title!==undefined&&missingPriceReason({...x,title:x.title,price_minor:x.price_minor??0}))||tr('Price estimate unavailable');
 const source=x.price_source??(x.source==='demo'?'demo':null);
 const time=x.price_observed_at??(x.source==='demo'?x.sampled_at:null);
 const date=time?new Date(time):null;
 return tr('Reference estimate · ')+(source==='demo'?tr('Fictional demo data'):source||tr('Source unavailable'))+(date&&!Number.isNaN(date.getTime())?' · '+date.toLocaleString(intl):'')+tr('. Base item only. Charms and applied stickers are excluded.');
};
export function statusLabel(status:TradeStatus,steamOutcome?:string|null){
 if(status==='DECLINED'&&steamOutcome==='DECLINED')return tr('Declined on Steam');
 if(status==='WITHDRAWN'&&steamOutcome==='CANCELED')return tr('Canceled on Steam');
 if(status==='SUPERSEDED')return tr('Item committed elsewhere');
 const labels:Record<TradeStatus,string>={SENT:tr('Sent'),COUNTERED:tr('Countered'),AGREED:tr('Agreed'),PENDING_ON_STEAM:tr('Pending on Steam'),TRADE_PROTECTION:tr('Trade protection'),FINAL:tr('Final'),WITHDRAWN:tr('Withdrawn in SkinTandem'),DECLINED:tr('Declined in SkinTandem'),EXPIRED:tr('Expired'),REVERSED:tr('Reversed on Steam'),MISMATCH:tr('Offer mismatch'),CLOSED_UNVERIFIED:tr('Closed in SkinTandem · unverified'),SUPERSEDED:tr('Item committed elsewhere')};
 return labels[status];
}

// Moderation (0.5)
export interface Me {id:string;display_name:string;avatar_hash?:string|null;identity_verified:boolean;is_moderator:boolean;/** S26-K: reviews only the cases that involve every moderator. */is_reserve_moderator?:boolean;/** S26-K: the terms in force, and whether this account accepted them. */terms:{version:string;accepted:boolean};restriction:{id:string;ends_at:string;note:string}|null;trade_setup:{configured:boolean;bound_to_verified_steam:boolean}}
export interface Dispute {id:string;opened_by:string;reason:string;note:string;status:'OPEN'|'RESOLVED'|'DISMISSED';created_at:string;resolved_at:string|null;resolution_note:string|null}
export interface QueueReport {id:string;target_kind:'USER'|'MESSAGE'|'LISTING';target_id:string;reason:string;note:string|null;created_at:string;trade_id:string|null;reporter_id:string;reporter_name:string;subject_user_id:string;subject_name:string;message_body:string|null;message_status:'VISIBLE'|'HIDDEN'|null;listing_title:string|null;open_reports_on_target:number;canResolve:boolean}
export interface QueueDispute {id:string;trade_id:string;reason:string;note:string;created_at:string;opened_by:string;opened_by_name:string;trade_status:string;steam_verification:string|null;initiator_id:string;recipient_id:string;initiator_name:string;recipient_name:string;canResolve:boolean}
export interface ModerationQueue {reports:QueueReport[];disputes:QueueDispute[];agreementCases:number;reserve?:boolean}
export interface DisputeCase {dispute:Dispute&{trade_id:string};trade:{id:string;initiator_id:string;recipient_id:string;initiator_name:string;recipient_name:string;status:string;steam_offer_id:string|null;steam_verification:string|null};items:{asset_id:string;side:string;snapshot_owner_id:string;snapshot_title:string;snapshot_price_minor:number}[];messages:{id:string;sender_id:string;body:string;moderation_status:'VISIBLE'|'HIDDEN';created_at:string}[];actions:{action:string;moderator_id:string;note:string;created_at:string}[];canResolve:boolean}

// Broken agreements (S26-K, ADR-019)
export type AgreementReason='CANCELED'|'NOT_SENT'|'WITHDRAWN'|'FALSE_CLAIM'|'CLOSED_ALONE';
export interface MyAgreementCase {id:string;trade_id:string;reason:AgreementReason;status:'OPEN'|'CONFIRMED'|'DISMISSED'|'EXPIRED';statement:string|null;created_at:string;resolved_at:string|null;resolution_note:string|null}
export interface OpenAgreementCase {id:string;trade_id:string;reason:AgreementReason;statement:string|null;created_at:string;user_id:string;user_name:string;other_name:string;explained:boolean;explain_until:string;confirmed_breaches:number;penalty_days:number;canResolve:boolean}
export interface AgreementCaseFile {case:{id:string;user_id:string;reason:AgreementReason;statement:string|null;status:string;created_at:string};trade:{id:string;initiator_id:string;recipient_id:string;initiator_name:string;recipient_name:string;status:string;sender_id:string;steam_offer_id:string|null};items:{asset_id:string;snapshot_owner_id:string;snapshot_title:string;snapshot_price_minor:number}[];events:{id:string;actor_id:string|null;kind:string;created_at:string}[];sightings:{observer_id:string;steam_offer_id:string;state:string;seen_at:string}[];messages:{id:string;sender_id:string;body:string;moderation_status:'VISIBLE'|'HIDDEN';created_at:string}[]}
// Sanctions (0.6)
export interface MySanction {id:string;kind:'WARNING'|'LISTING_REMOVED'|'RESTRICTED';note:string;created_at:string;ends_at:string|null;revoked_at:string|null;revoke_note:string|null;listing_title:string|null;active:boolean;appeal_status:'OPEN'|'UPHELD'|'REVOKED'|null;appeal_resolution:string|null}
export interface OpenAppeal {id:string;note:string;created_at:string;user_id:string;user_name:string;sanction_id:string;kind:string;sanction_note:string;ends_at:string|null;issued_by:string;issued_by_name:string;onlyModerator?:boolean;canResolve:boolean}
export interface ActiveSanction {id:string;user_id:string;user_name:string;kind:string;note:string;created_at:string;ends_at:string|null;issued_by:string;issued_by_name:string;appeal_open:boolean;canRevoke:boolean}
export interface SanctionsOverview {appeals:OpenAppeal[];sanctions:ActiveSanction[]}

// Steam trading setup (0.8)
export interface TradingSetupStatus {tradeUrl:{configured:false}|{configured:true;partnerAccountId:string;maskedUrl:string;boundToVerifiedSteam:boolean;updatedAt:string};inventory:{visibility:'UNKNOWN'|'PUBLIC'|'NOT_PUBLIC';checkedAt:string|null};verifiedSteamIdentity:boolean}
export interface Handoff {role:'SENDER'|'RECIPIENT'|null;available:boolean;url?:string;recipientSteamId64?:string;prefill?:{code:string;give:{assetId:string;title:string}[];receive:{assetId:string;title:string}[]}|null;reason?:'NOT_AGREED'|'CLOSURE_PENDING'|'OFFER_REPORTED'|'OTHER_SENDS'|'RECIPIENT_NOT_VERIFIED'|'RECIPIENT_NOT_CONFIGURED'|'RECIPIENT_LINK_INVALID'}
