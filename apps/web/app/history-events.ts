// S06-P: one plain sentence per event of a trade, from the reader's side.
import {tr} from './i18n';
import {statusLabel,type EventItem} from './api-types';

type Says=(you:boolean,name:string)=>string;
const by=(mine:string,theirs:string):Says=>(you,name)=>you?tr(mine):tr(theirs,name);
const all=(text:string):Says=>()=>tr(text);
const EVENTS:Record<string,Says>={
 OFFER_SENT:by('You sent the offer','{0} sent the offer'),
 REVISION_SENT:by('You changed the offer','{0} changed the offer'),
 AGREEMENT_REACHED:by('You accepted. The trade is agreed','{0} accepted. The trade is agreed'),
 DECLINED_WEB:by('You declined the offer','{0} declined the offer'),
 WITHDRAWN_WEB:by('You withdrew the offer','{0} withdrew the offer'),
 OFFER_SUPERSEDED:all('Closed: an item went to another agreement'),
 STEAM_OFFER_REPORTED:by('You added the Steam offer number','{0} added the Steam offer number'),
 SENDER_CHANGED:by('You opened the offer on Steam to send it','{0} opened the offer on Steam to send it'),
 STEAM_SEEN_ACTIVE:all('Offer sent on Steam'),
 STEAM_SEEN_NEEDS_CONFIRMATION:all('Waiting for confirmation in the Steam app'),
 STEAM_SEEN_ACCEPTED:all('Offer accepted on Steam'),
 STEAM_SEEN_DECLINED:all('Offer declined on Steam'),
 STEAM_SEEN_CANCELED:all('Offer canceled on Steam'),
 STEAM_SEEN_COUNTERED:all('Counteroffer on Steam'),
 STEAM_SEEN_IN_ESCROW:all('Offer on hold by Steam'),
 STEAM_SEEN_EXPIRED:all('Offer expired on Steam'),OFFER_EXPIRED:all('Offer closed: nobody answered in 14 days'),
 STEAM_SEEN_INVALID:all('Offer no longer valid on Steam'),
 AGREEMENT_CANCELED:by('You canceled the trade','{0} canceled the trade'),
 AGREEMENT_NOT_SENT:by('You canceled: the offer never arrived','{0} canceled: the offer was never sent'),
 EXCHANGE_CONFIRMED:by('You confirmed that you have your skins','{0} confirmed having their skins'),
 STEAM_ACCEPTED_BY_BOTH:all('Exchange completed'),
 SKINS_MOVED:all('The agreed skins left both inventories'),
 EXCHANGE_COMPLETED:all('Exchange completed'),
 CLOSURE_REQUESTED:by('You asked to close the agreement','{0} asked to close the agreement'),
 CLOSURE_WITHDRAWN:by('You withdrew the closure request','{0} withdrew the closure request'),
 CLOSED_UNVERIFIED_BY_BOTH:all('Agreement closed by both'),
 CLOSED_UNVERIFIED_AFTER_WAIT:all('Agreement closed after the wait'),
};
export const eventText=(e:Pick<EventItem,'kind'|'actor_id'|'status'>,actor:string,nameOf:(id:string)=>string)=>EVENTS[e.kind]?.(e.actor_id===actor,e.actor_id?nameOf(e.actor_id):tr('The other trader'))??statusLabel(e.status);
/** good: done or moving on; bad: it stopped there. */
export const eventTone=(kind:string)=>/COMPLETED|ACCEPTED|AGREEMENT_REACHED/.test(kind)?'good':/DECLINED|WITHDRAWN_WEB|CANCELED|EXPIRED|INVALID|SUPERSEDED|CLOSED|NOT_SENT/.test(kind)?'bad':'';
/** Events that put a version of the offer on the table: its skins are shown there. */
export const offersVersion=(kind:string)=>['OFFER_SENT','REVISION_SENT'].includes(kind);
