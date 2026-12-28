import { Controller, Get, Post, HttpCode, Patch, Delete, Body, Param, Query, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import { inventoryLookup } from './inventory-lookup.ts';
import { ApiTags, ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import { MarketplaceService } from './service.ts';
import { fail } from './errors.ts';
import { MIGRATIONS } from './db.ts';
import { Actor, Anonymous, AUTH_SETTINGS, type AuthSettings } from './auth.ts';
import { RateLimit } from './rate-limit.ts';
import { CreateTradeInput, ReviseTradeInput, ExpectedVersion, LinkOfferInput, UnverifiedClosureInput, ListingInput, BulkListingInput, BulkUnlistInput, SettingsInput, RequestInput, MessageInput, Category, Id, MarketQuery } from '../../../packages/contracts/src/index.ts';
export const SERVICE='MARKETPLACE_SERVICE';
/** S14-C: what an offer needs from the inventory sync (a literal token avoids an import cycle with inventory-sync.ts). */
type HoldingCheck={verifyHolding(owner:string,assetIds:readonly string[]):Promise<{verified:boolean;missing:string[]}>};
const PrecheckInput=z.object({recipientId:Id,requestedAssetIds:z.array(Id).max(20),offeredAssetIds:z.array(Id).max(20).default([])}).strict();
const parse=<T>(schema:z.ZodType<T>,input:unknown):T=>{const parsed=schema.safeParse(input);if(!parsed.success)fail(422,'INVALID_INPUT',parsed.error.issues.map(x=>`${x.path.join('.')||'body'}: ${x.message}`).join('; '));return parsed.data};
@ApiTags('SkinTandem MVP · demo')
@ApiCookieAuth('session')
@Controller('api/v1')
export class ApiController {
 constructor(@Inject(SERVICE) private readonly svc:MarketplaceService,
  @Inject('INVENTORY_SYNC_SERVICE') private readonly holdings:HoldingCheck,
  @Inject(AUTH_SETTINGS) private readonly auth:Pick<AuthSettings,'mode'>){}
 @Anonymous() @RateLimit(false) @Get('health/live') live(){return {status:'ok',mode:this.auth.mode==='steam'?'steam':'local-demo'}}
 @Anonymous() @RateLimit(false) @Get('health/ready') async ready(){
  // Ready only when the database answers and every migration this build expects is applied.
  const applied=new Set((await this.svc.db.query<{version:string}>('SELECT version FROM schema_migrations')).map(r=>r.version));
  const missing=MIGRATIONS.filter(m=>!applied.has(m));if(missing.length)fail(503,'NOT_READY','Database schema is not up to date');
  return {status:'ready',schema:MIGRATIONS[MIGRATIONS.length-1],steamVerification:false}}
 @Get('me') async me(@Actor() actor:string){return this.svc.me(await this.svc.actor(actor))}
 @Get('me/settings') async settings(@Actor() actor:string){return this.svc.settings(await this.svc.actor(actor))}
 @Patch('me/settings') async saveSettings(@Actor() actor:string,@Body()body:unknown){return this.svc.saveSettings(await this.svc.actor(actor),parse(SettingsInput,body))}
 @HttpCode(200) @Post('me/inventory/lookup')
 async lookup(@Actor() actor:string,@Body() body:unknown){
  const {title}=parse(z.object({title:z.string().trim().min(3).max(100).regex(/^[^\x00-\x1f\x7f]+$/)}).strict(),body);
  return inventoryLookup(this.svc.db,await this.svc.actor(actor),title);
 }
 @Get('me/inventory') async inventory(@Actor() actor:string){return this.svc.inventory(await this.svc.actor(actor))}
 @Get('traders/:id') async trader(@Actor() actor:string,@Param('id')id:string){return this.svc.traderProfile(parse(Id,id),await this.svc.actor(actor))}
 @Get('traders/:id/inventory') async traderInventory(@Actor() actor:string,@Param('id')id:string,@Query('tradeId')tradeId?:string){return this.svc.traderInventory(await this.svc.actor(actor),parse(Id,id),tradeId===undefined?undefined:parse(Id,tradeId))}
 /** S06-J: what a visitor sees before signing in: a few listed skins, never who has them. */
 @Anonymous() @Get('public/listings') publicListings(@Res({passthrough:true})res:Response){res.setHeader('Cache-Control','public, max-age=60');return this.svc.publicListings()}
 /** S20-E: the Market and one listing for visitors, without traders. */
 @Anonymous() @RateLimit('public') @Get('public/market') publicMarket(@Query()query:Record<string,unknown>,@Res({passthrough:true})res:Response){res.setHeader('Cache-Control','public, max-age=30');return this.svc.publicMarket(parse(MarketQuery,query))}
 @Anonymous() @RateLimit('public') @Get('public/listings/:id') publicListing(@Param('id')id:string,@Res({passthrough:true})res:Response){res.setHeader('Cache-Control','no-store');return this.svc.publicListing(parse(Id,id))}
 /** S26-S: the pages of each skin, read by the web's own server. */
 @Anonymous() @RateLimit('public') @Get('public/skins') publicSkins(@Res({passthrough:true})res:Response){res.setHeader('Cache-Control','public, max-age=60');return this.svc.publicSkins()}
 @Anonymous() @RateLimit('public') @Get('public/skins/:slug') publicSkin(@Param('slug')slug:string,@Res({passthrough:true})res:Response){res.setHeader('Cache-Control','public, max-age=60');return this.svc.publicSkin(parse(z.string().regex(/^[a-z0-9-]{1,120}$/),slug))}
 @Get('catalog/prices') async catalogPrices(@Actor()actor:string,@Query('title')title?:string,@Query('phase')phase?:string){await this.svc.actor(actor);return this.svc.catalogPrices(parse(z.string().min(1).max(200),title),phase?parse(z.string().max(40),phase):null)}
 @Get('catalog') async catalog(@Actor()actor:string,@Query('q')q?:string){await this.svc.actor(actor);return this.svc.catalog(q?parse(z.string().max(100),q):'')}
 @Get('listings/:id') async listing(@Actor()actor:string,@Param('id')id:string){return this.svc.listing(await this.svc.actor(actor),parse(Id,id))}
 @Get('market') async marketPage(@Actor() actor:string,@Query()query:Record<string,unknown>){return this.svc.marketPage(await this.svc.actor(actor),parse(MarketQuery,query))}
 @Get('listings') async market(@Actor() actor:string,@Query('category')cat?:string,@Query('q')q?:string,@Query('acceptsOwn')own?:string){return this.svc.market(await this.svc.actor(actor),cat?parse(Category,cat):undefined,typeof q==='string'?q:undefined,own==='true')}
 @Post('listings') async postListing(@Actor() actor:string,@Body()body:unknown){return this.svc.createListing(await this.svc.actor(actor),parse(ListingInput,body))}
 @Post('listings/bulk') async postListings(@Actor() actor:string,@Body()body:unknown){return this.svc.createListings(await this.svc.actor(actor),parse(BulkListingInput,body))}
 @HttpCode(200) @Post('listings/bulk-close') async closeListings(@Actor() actor:string,@Body()body:unknown){return this.svc.closeListings(await this.svc.actor(actor),parse(BulkUnlistInput,body).assetIds)}
 @Delete('listings/:id') async hide(@Actor() actor:string,@Param('id')id:string){return this.svc.hideListing(await this.svc.actor(actor),parse(Id,id))}
 @Post('requests') async request(@Actor()actor:string,@Body()body:unknown){return this.svc.createRequest(await this.svc.actor(actor),parse(RequestInput,body))}
 @Get('requests') async requests(@Actor()actor:string){return this.svc.requests(await this.svc.actor(actor))}
 @Get('requests/community') async community(@Actor() actor:string){return this.svc.community(await this.svc.actor(actor))}
 @Patch('requests/:id') async editRequest(@Actor() actor:string,@Param('id')id:string,@Body()body:unknown){return this.svc.editRequest(await this.svc.actor(actor),parse(Id,id),parse(RequestInput,body))}
 @Delete('requests/:id') async deleteRequest(@Actor()actor:string,@Param('id')id:string){return this.svc.deleteRequest(await this.svc.actor(actor),parse(Id,id))}
 @Patch('requests/:id/active') async activeRequest(@Actor()actor:string,@Param('id')id:string,@Body()body:unknown){return this.svc.setRequestActive(await this.svc.actor(actor),parse(Id,id),parse(z.object({active:z.boolean()}).strict(),body).active)}
 @Get('requests/:id/matches') async matches(@Actor()actor:string,@Param('id')id:string){return this.svc.matches(await this.svc.actor(actor),parse(Id,id))}
 // S14-C: both sides are re-read from Steam (at most once a minute per trader) right before the offer is created.
 private async holdingCheck(actor:string,recipientId:string,offered:readonly string[],requested:readonly string[]){
  const [mine,theirs]=await Promise.all([this.holdings.verifyHolding(actor,offered),this.holdings.verifyHolding(recipientId,requested)]);
  return {verified:mine.verified&&theirs.verified,missingOffered:mine.missing,missingRequested:theirs.missing};
 }
 @HttpCode(200) @Post('trades/precheck') async precheck(@Actor()actor:string,@Body()body:unknown){
  const dto=parse(PrecheckInput,body);return this.holdingCheck(await this.svc.actor(actor),dto.recipientId,dto.offeredAssetIds,dto.requestedAssetIds);
 }
 @Post('trades') async send(@Actor()actor:string,@Body()body:unknown){
  const who=await this.svc.actor(actor),dto=parse(CreateTradeInput,body);
  const check=await this.holdingCheck(who,dto.recipientId,dto.offeredAssetIds,dto.requestedAssetIds);
  if(check.missingRequested.length)fail(409,'ASSET_GONE','A skin in this offer is no longer in the other trader\'s Steam inventory.');
  if(check.missingOffered.length)fail(409,'ASSET_GONE','A skin you offered is no longer in your Steam inventory.');
  return {...await this.svc.send(who,dto),inventoryVerified:check.verified};
 }
 @Get('trades') async trades(@Actor()actor:string){return this.svc.listTrades(await this.svc.actor(actor))}
 @Get('trades/:id') async detail(@Actor()actor:string,@Param('id')id:string){return this.svc.detail(await this.svc.actor(actor),parse(Id,id))}
 @Post('trades/:id/revisions') async revise(@Actor()actor:string,@Param('id')id:string,@Body()body:unknown){const dto=parse(ReviseTradeInput,body);return this.svc.change(await this.svc.actor(actor),parse(Id,id),'revise',dto.expectedVersion,dto)}
 @Post('trades/:id/accept') async accept(@Actor()actor:string,@Param('id')id:string,@Body()body:unknown){return this.svc.change(await this.svc.actor(actor),parse(Id,id),'accept',parse(ExpectedVersion,body).expectedVersion)}
 @Post('trades/:id/decline') async decline(@Actor()actor:string,@Param('id')id:string,@Body()body:unknown){return this.svc.change(await this.svc.actor(actor),parse(Id,id),'decline',parse(ExpectedVersion,body).expectedVersion)}
 @Post('trades/:id/withdraw') async withdraw(@Actor()actor:string,@Param('id')id:string,@Body()body:unknown){return this.svc.change(await this.svc.actor(actor),parse(Id,id),'withdraw',parse(ExpectedVersion,body).expectedVersion)}
 @Post('trades/:id/steam-offer') async link(@Actor()actor:string,@Param('id')id:string,@Body()body:unknown){const d=parse(LinkOfferInput,body);return this.svc.change(await this.svc.actor(actor),parse(Id,id),'link',d.expectedVersion,d.offerId)}
 /** S26-I: whoever opens the agreed offer on Steam takes the job of sending it. */
 @HttpCode(200) @Post('trades/:id/sender') async sender(@Actor()actor:string,@Param('id')id:string){return this.svc.takeSending(await this.svc.actor(actor),parse(Id,id))}
 @Post('trades/:id/closure/request') async requestClosure(@Actor()actor:string,@Param('id')id:string,@Body()body:unknown){const d=parse(UnverifiedClosureInput,body);return this.svc.changeClosure(await this.svc.actor(actor),parse(Id,id),'request',d.expectedVersion,d.confirmedNoOpenOffer)}
 @Post('trades/:id/closure/withdraw') async withdrawClosure(@Actor()actor:string,@Param('id')id:string,@Body()body:unknown){return this.svc.changeClosure(await this.svc.actor(actor),parse(Id,id),'withdraw',parse(ExpectedVersion,body).expectedVersion)}
 @Post('trades/:id/closure/confirm') async confirmClosure(@Actor()actor:string,@Param('id')id:string,@Body()body:unknown){const d=parse(UnverifiedClosureInput,body);return this.svc.changeClosure(await this.svc.actor(actor),parse(Id,id),'confirm',d.expectedVersion,d.confirmedNoOpenOffer)}
 @Get('trades/:id/messages') async messages(@Actor()actor:string,@Param('id')id:string,@Query('before')before?:string){return this.svc.messages(await this.svc.actor(actor),parse(Id,id),before===undefined?undefined:parse(Id,before))}
 @RateLimit('message') @Post('trades/:id/messages') async message(@Actor()actor:string,@Param('id')id:string,@Body()body:unknown){return this.svc.message(await this.svc.actor(actor),parse(Id,id),parse(MessageInput,body).body)}
 @Get('notifications') async notifications(@Actor()actor:string){return this.svc.notifications(await this.svc.actor(actor))}
 @Patch('notifications/read') async readAll(@Actor()actor:string){return this.svc.markAllRead(await this.svc.actor(actor))}
 @Patch('notifications/:id/read') async read(@Actor()actor:string,@Param('id')id:string){return this.svc.markRead(await this.svc.actor(actor),parse(Id,id))}
}
