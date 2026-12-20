import {test} from 'node:test';
import assert from 'node:assert/strict';
import {formatItemFloat,itemDetailText,safeInspectLink} from '../app/api-types';
test('item details retain precision and zero values; missing values are not invented',()=>{
 assert.equal(formatItemFloat(0.0123456789),'0.01234568');
 assert.equal(formatItemFloat(1e-10),'1.000000e-10');
 assert.equal(formatItemFloat(null),'');
 assert.equal(itemDetailText({wear:'FN',phase:'Ruby',float:0,paint_seed:0}),'FN · Ruby · Float 0.00000000 · Pattern #0');
 assert.equal(itemDetailText({wear:'FN',phase:null,float:null,paint_seed:null}),'FN');
});
test('inspect link allows only the bounded CS2 preview action',()=>{
 const link='steam://run/730//+csgo_econ_action_preview%200123456789ABCDEF';
 assert.equal(safeInspectLink(link),link);
 for(const bad of ['https://example.com','steam://run/730//+quit','javascript:alert(1)',link+'Z',link+'0',link+'?x=1'])assert.equal(safeInspectLink(bad),null);
});

test('sticker summaries preserve multiplicity and distinguish the unpriced craft from base estimates',async()=>{
 const {stickerLabel,estimateTooltip}=await import('../app/api-types');
 assert.equal(stickerLabel(null),'');
 assert.equal(stickerLabel(['A','B','A']),'2× A · B');
 assert.equal(itemDetailText({wear:'FT',stickers:['Holo','Holo']}),'FT · Stickers: 2× Holo');
 assert.match(estimateTooltip({price_minor:1400,price_source:'Skinport (listing median)'}),/stickers are excluded/i);
});

test('inspection views accept certificate links and public render keys only',async()=>{
 const {inspectURL,renderURL}=await import('../app/preview');
 const link='steam://run/730//+csgo_econ_action_preview%200123456789ABCDEF';
 assert.equal(inspectURL('https://invalid.test'),null);
 assert.equal(renderURL(link,'back'),null);
 assert.equal(renderURL(link,'back','private-key'),null);
 const url=new URL(renderURL(link,'back','cs2pk_test')!);
 assert.equal(url.origin,'https://inspekt.gg');
 assert.equal(url.searchParams.get('view'),'back');
 assert.equal(url.searchParams.get('inspect'),'steam://rungame/730/76561202255233023/+csgo_econ_action_preview 0123456789ABCDEF');
 assert.equal(itemDetailText({paint_index:618,attachments:{stickers:[],charms:[{name:'Cat',icon:null}]}}),'Finish #618 · Charm: Cat');
});
