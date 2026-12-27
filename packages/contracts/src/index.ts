import { z } from 'zod';

// All monetary values are integer EUR cents. String identifiers preserve Steam uint64 IDs.
export const Id = z.string().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/);
export const AssetIds = z.array(Id).min(1).max(20).refine(ids => new Set(ids).size === ids.length, 'Duplicate asset ID');
// S07-F: same list as inventory_items.category (migration 017) and the Steam adapter.
export const Category = z.enum(['knife','glove','rifle','pistol','sniper','smg','shotgun','machinegun','equipment','sticker','agent','charm','container','graffiti','musickit','patch','collectible','tool','other']);
export const RevisionInput = z.object({ offeredAssetIds:AssetIds, requestedAssetIds:AssetIds }).strict();
export const CreateTradeInput = RevisionInput.extend({ recipientId:Id }).strict();
export const ExpectedVersion = z.object({ expectedVersion:z.number().int().positive() }).strict();
export const ReviseTradeInput = RevisionInput.extend({ expectedVersion:z.number().int().positive() }).strict();
export const UnverifiedClosureInput = ExpectedVersion.extend({confirmedNoOpenOffer:z.literal(true)}).strict();
export const LinkOfferInput = ExpectedVersion.extend({offerId:z.string().regex(/^[1-9][0-9]{0,19}$/)}).strict();
// S16-B (ADR-014 phase 3): what the optional extension saw on the user's own Steam trade offers page.
export const STEAM_OBSERVED_STATES=['ACTIVE','NEEDS_CONFIRMATION','ACCEPTED','DECLINED','CANCELED','COUNTERED','IN_ESCROW','EXPIRED','INVALID'] as const;
export const SteamObservationsInput=z.object({items:z.array(z.object({code:z.string().regex(/^ST-[A-Z0-9]{8}$/),offerId:z.string().regex(/^[1-9][0-9]{0,19}$/),state:z.enum(STEAM_OBSERVED_STATES),seenAt:z.string().datetime()}).strict()).min(1).max(50)}).strict();
export const MessageInput = z.object({body:z.string().trim().min(1).max(500)}).strict();
// What a listing accepts in exchange (shared by single and bulk listing).
export const Wants=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('open')}).strict(),
 z.object({kind:z.literal('category'),category:Category}).strict(),
 z.object({kind:z.literal('item'),title:z.string().trim().min(2).max(160)}).strict(),
 z.object({kind:z.literal('range'),minMinor:z.number().int().nonnegative(),maxMinor:z.number().int().positive()}).strict()
]);
// S09-A: asking margin over the estimate and an optional maximum discount (advisory: offers are never blocked).
export const ListingInput = z.object({assetId:Id,marginPct:z.number().min(-90).max(500).default(8),maxDiscountPct:z.number().min(0).max(95).nullable().default(null),
 /** S26-Y: the owner's own price in EUR cents, instead of the margin. */
 askMinor:z.number().int().min(1).max(100_000_000).nullable().default(null),wants:Wants}).strict().superRefine((v,ctx)=>{if(v.wants.kind==='range'&&v.wants.maxMinor<v.wants.minMinor)ctx.addIssue({code:'custom',path:['wants','maxMinor'],message:'Maximum must be at least minimum'})});
const wearLimits={FN:[0,.07],MW:[.07,.15],FT:[.15,.38],WW:[.38,.45],BS:[.45,1]} as const;
/** S24-C: a request may offer nothing ("I'm looking for this, send me offers"). */
export const OptionalAssetIds = z.array(Id).max(20).refine(ids => new Set(ids).size === ids.length, 'Duplicate asset ID').default([]);
export const RequestInput = z.object({target:z.discriminatedUnion('kind',[
 z.object({kind:z.literal('any')}).strict(),z.object({kind:z.literal('category'),category:Category}).strict(),z.object({kind:z.literal('skin'),title:z.string().trim().min(2).max(160)}).strict()
]), offeredAssetIds:OptionalAssetIds, wear:z.enum(['FN','MW','FT','WW','BS']).nullable().default(null), phase:z.string().min(1).max(40).nullable().default(null),maxFloat:z.number().min(0).max(1).optional(),tolerance:z.number().int().min(0).max(100).default(10),
 // S24-G (Marc): more skins wanted together with the first one ("two €500 skins for my €1,000 one"). Skins only.
 alsoWant:z.array(z.object({title:z.string().trim().min(2).max(160),phase:z.string().min(1).max(40).nullable().default(null),wear:z.enum(['FN','MW','FT','WW','BS']).nullable().default(null)}).strict()).max(4).default([])}).strict()
 .transform(v=>({...v,maxFloat:v.maxFloat??(v.wear?wearLimits[v.wear][1]:1),alsoWant:v.alsoWant.map(x=>({...x,maxFloat:x.wear?wearLimits[x.wear][1]:1}))}))
 .superRefine((v,ctx)=>{
  // The wear predicate still filters exact conditions, so accepting the common
  // inclusive maximum (e.g. FN <= 0.07) cannot leak an item from the next wear.
  if(v.wear&&(v.maxFloat<wearLimits[v.wear][0]||v.maxFloat>wearLimits[v.wear][1]))ctx.addIssue({code:'custom',path:['maxFloat'],message:'Float and condition must agree'});
  if(v.phase&&(v.target.kind!=='skin'||!/\|\s*(?:Gamma )?Doppler$/i.test(v.target.title)))ctx.addIssue({code:'custom',path:['phase'],message:'Select a specific Doppler skin for phase filtering'});
  if(v.alsoWant.length&&v.target.kind!=='skin')ctx.addIssue({code:'custom',path:['alsoWant'],message:'Several skins can be wanted only together with a specific skin'});
  v.alsoWant.forEach((x,i)=>{if(!x.phase)return;const ok=/\|\s*Gamma Doppler$/i.test(x.title)?['Phase 1','Phase 2','Phase 3','Phase 4','Emerald']:/\|\s*Doppler$/i.test(x.title)?['Phase 1','Phase 2','Phase 3','Phase 4','Ruby','Sapphire','Black Pearl']:[];if(!ok.includes(x.phase))ctx.addIssue({code:'custom',path:['alsoWant',i,'phase'],message:'Unsupported phase for skin'})});
  if(v.phase&&v.target.kind==='skin'){const phases=['Phase 1','Phase 2','Phase 3','Phase 4',...(/\|\s*Gamma Doppler$/i.test(v.target.title)?['Emerald']:['Ruby','Sapphire','Black Pearl'])];if(!phases.includes(v.phase))ctx.addIssue({code:'custom',path:['phase'],message:'Unsupported phase for skin'})}
 });
export type CreateTradeDto=z.infer<typeof CreateTradeInput>;
export type ReviseTradeDto=z.infer<typeof ReviseTradeInput>;
// Input type: marginPct and maxDiscountPct are optional (defaults 8 and none, S09-A).
export type ListingDto=z.input<typeof ListingInput>;
// S10-E: list up to 200 skins at once with the same terms (one write instead of one per skin).
/** S10-J: one page of the Market. Filters and sort apply to every active listing, not to a capped slice. */
export const MarketSort=z.enum(['value-low','value-high','float','name','newest','best-deal']);
export const Wear=z.enum(['FN','MW','FT','WW','BS']);
// S26-B (Marc, like CSFloat): fewer tabs on the Market bar, some with several categories inside.
export const CATEGORY_GROUPS={rifles:['rifle','sniper'],heavy:['shotgun','machinegun'],more:['graffiti','equipment','tool','other']} as const satisfies Record<string,readonly z.infer<typeof Category>[]>;
export const MarketQuery=z.object({
 category:z.union([Category,z.enum(['rifles','heavy','more'])]).optional(),
 q:z.string().max(100).optional(),
 wear:z.string().max(20).optional().transform(v=>v?v.split(',').filter(Boolean):[]).pipe(z.array(Wear).max(5)),
 /** S26-AW (Marc): only what other people list. */
 hideMine:z.enum(['true','false']).optional().transform(v=>v==='true'),
 acceptsOwn:z.enum(['true','false']).optional().transform(v=>v==='true'),
 acceptsCategory:Category.optional(),
 owner:Id.optional(),
 // S10-N: CSFloat-style filters. Prices in euro cents; float 0–1; special = stattrak, souvenir, normal.
 weapon:z.string().trim().min(1).max(40).optional(),
 skin:z.string().trim().min(1).max(160).optional(),
 minPrice:z.string().regex(/^\d{1,9}$/).optional().transform(v=>v===undefined?undefined:Number(v)),
 maxPrice:z.string().regex(/^\d{1,9}$/).optional().transform(v=>v===undefined?undefined:Number(v)),
 minFloat:z.string().regex(/^(0(\.\d{1,8})?|1(\.0{1,8})?)$/).optional().transform(v=>v===undefined?undefined:Number(v)),
 maxFloat:z.string().regex(/^(0(\.\d{1,8})?|1(\.0{1,8})?)$/).optional().transform(v=>v===undefined?undefined:Number(v)),
 special:z.string().max(40).optional().transform(v=>v?v.split(',').filter(Boolean):[]).pipe(z.array(z.enum(['stattrak','souvenir','normal'])).max(3)),
 /** S26-AW: up to five applied stickers, one per line. The order does not matter; the same name twice asks for two. */
 sticker:z.string().max(310).optional().transform(v=>v===undefined?undefined:v.split('\n').map(x=>x.trim()).filter(Boolean)).pipe(z.array(z.string().max(60)).max(5).optional()),
 charm:z.string().trim().min(1).max(60).optional(),
 sort:MarketSort.default('value-low'),
 cursor:z.string().regex(/^\d{1,5}$/).optional().transform(v=>v?Number(v):0),
 limit:z.string().regex(/^\d{1,3}$/).optional().transform(v=>v?Number(v):48).pipe(z.number().int().min(1).max(100)),
}).strict();
export type MarketQueryDto=z.output<typeof MarketQuery>;
// S25-A: a whole inventory at once.
export const BULK_MAX=1000;
export const BulkUnlistInput=z.object({assetIds:z.array(Id).min(1).max(BULK_MAX)}).strict();
export const BulkListingInput=z.object({assetIds:z.array(Id).min(1).max(BULK_MAX).refine(ids=>new Set(ids).size===ids.length,'Duplicate asset ID'),marginPct:z.number().min(-90).max(500).default(8),maxDiscountPct:z.number().min(0).max(95).nullable().default(null),wants:Wants,
 /** S26-F: when editing skins already on the Market, what each one keeps as it was. */
 keep:z.array(z.enum(['wants','discount'])).max(2).default([])}).strict()
 .superRefine((v,ctx)=>{if(v.wants.kind==='range'&&v.wants.maxMinor<v.wants.minMinor)ctx.addIssue({code:'custom',path:['wants','maxMinor'],message:'Maximum must be at least minimum'})});
export type BulkListingDto=z.input<typeof BulkListingInput>;
// S06-A: per-account defaults for new listings.
export const SettingsInput=z.object({defaultMarginPct:z.number().min(-90).max(500),defaultMaxDiscountPct:z.number().min(0).max(95).nullable()}).strict();
export type SettingsDto=z.infer<typeof SettingsInput>;
export type RequestDto=z.infer<typeof RequestInput>;

// Moderation (0.5). Reports and disputes are claims for human review, never Steam evidence.
const ModerationText = z.string().trim().min(1).max(1000);
export const ReportReason = z.enum(['SCAM_ATTEMPT','PHISHING_LINK','IMPERSONATION','HARASSMENT','SPAM','MISLEADING_LISTING','OTHER']);
export const ReportInput = z.object({
 targetKind:z.enum(['USER','MESSAGE','LISTING']),
 targetId:Id,
 reason:ReportReason,
 note:ModerationText.optional(),
}).strict().superRefine((v,ctx)=>{if(v.reason==='OTHER'&&!v.note)ctx.addIssue({code:'custom',path:['note'],message:'Describe the problem'})});
export const DisputeInput = z.object({
 reason:z.enum(['ITEMS_NOT_RECEIVED','WRONG_ITEMS','TRADE_REVERSED','COUNTERPARTY_UNRESPONSIVE','OTHER']),
 note:ModerationText,
}).strict();
export const ResolveReportInput = z.object({
 decision:z.enum(['ACTIONED','DISMISSED']),
 note:ModerationText,
 hideMessage:z.boolean().default(false),
}).strict().superRefine((v,ctx)=>{if(v.hideMessage&&v.decision!=='ACTIONED')ctx.addIssue({code:'custom',path:['hideMessage'],message:'Only an actioned report can hide a message'})});
export const ResolveDisputeInput = z.object({decision:z.enum(['RESOLVED','DISMISSED']),note:ModerationText}).strict();
export type ReportDto=z.infer<typeof ReportInput>;
export type DisputeDto=z.infer<typeof DisputeInput>;
export type ResolveReportDto=z.infer<typeof ResolveReportInput>;
export type ResolveDisputeDto=z.infer<typeof ResolveDisputeInput>;

/**
 * S26-K (ADR-019): the version of the terms in force. Whoever has not accepted this one, and said they are 18 or older, can read
 * but not trade. Change it together with the texts (apps/web/app/terms) and only when a change matters: everybody is asked again.
 */
export const TERMS_VERSION='2026-12-29';
export const TermsInput = z.object({version:z.string().min(1).max(40),adult:z.literal(true),terms:z.literal(true)}).strict();
// Sanctions (0.6). The moderator chooses; restrictions are always temporary (1–90 days).
export const SanctionInput = z.object({
 userId:Id,
 kind:z.enum(['WARNING','LISTING_REMOVED','RESTRICTED']),
 note:ModerationText,
 days:z.number().int().min(1).max(90).optional(),
 listingId:Id.optional(),
 reportId:Id.optional(),
 disputeId:Id.optional(),
}).strict().superRefine((v,ctx)=>{
 if(v.kind==='RESTRICTED'&&v.days===undefined)ctx.addIssue({code:'custom',path:['days'],message:'Choose 1 to 90 days'});
 if(v.kind!=='RESTRICTED'&&v.days!==undefined)ctx.addIssue({code:'custom',path:['days'],message:'Only restrictions have a duration'});
 if((v.kind==='LISTING_REMOVED')!==(v.listingId!==undefined))ctx.addIssue({code:'custom',path:['listingId'],message:'A listing is required only to remove a listing'});
 if(v.reportId&&v.disputeId)ctx.addIssue({code:'custom',path:['disputeId'],message:'Link a report or a dispute, not both'});
});
export const NoteInput = z.object({note:ModerationText}).strict();
export const ResolveAppealInput = z.object({decision:z.enum(['UPHELD','REVOKED']),note:ModerationText}).strict();
/** S26-K (ADR-019): a moderator confirms or dismisses a broken agreement. The ladder, not the moderator, sets the days. */
export const ResolveAgreementCaseInput = z.object({decision:z.enum(['CONFIRMED','DISMISSED']),note:ModerationText}).strict();
export type ResolveAgreementCaseDto=z.infer<typeof ResolveAgreementCaseInput>;
export type SanctionDto=z.infer<typeof SanctionInput>;
export type ResolveAppealDto=z.infer<typeof ResolveAppealInput>;

// Steam trading setup (0.8). Shape is validated by steam-adapter's parseTradeUrl; this only bounds input.
export const TradeUrlInput = z.object({url:z.string().trim().min(1).max(200)}).strict();
