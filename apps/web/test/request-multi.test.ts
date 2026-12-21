// S24-G: several wanted skins in one request (web side).
import test from 'node:test';
import assert from 'node:assert/strict';
import {wantedLabel,bundlePrefill,communityPrefill} from '../app/request-target';

test('the request reads as every wanted skin', () => {
 assert.equal(wantedLabel({target_kind:'skin',target_title:'★ M9 Bayonet | Doppler',target_category:null,phase:'Phase 1',also_want:[{title:'Sport Gloves | Vice',phase:null,wear:'FT'},{title:'★ Karambit | Doppler',phase:'Ruby',wear:null}]}),'★ M9 Bayonet | Doppler (Phase 1) + Sport Gloves | Vice + ★ Karambit | Doppler (Ruby)');
 assert.equal(wantedLabel({target_kind:'category',target_title:null,target_category:'knife',also_want:[{title:'x',phase:null,wear:null}]}),'Any knife','extras only apply to a specific skin');
});

test('a trader bundle becomes one draft asking for all its items', () => {
 const inv=[{id:'mine',title:'Knife',price_minor:100000,tradable:true}];
 assert.deepEqual(bundlePrefill({ownerId:'bob',ownerName:'Bob',items:[{id:'b1'},{id:'b2'}]},['mine','gone'],inv),{recipientId:'bob',recipientName:'Bob',offeredAssetIds:['mine'],requestedAssetIds:['b1','b2']});
});

test('fulfilling a multi-skin request offers the whole set, never a single item', () => {
 const inv=[{id:'g',title:'Gloves',price_minor:50000,tradable:true},{id:'k',title:'Knife',price_minor:50000,tradable:true}];
 const r={owner_id:'alice',owner_name:'Alice',canFulfill:true,fulfillAll:true,fulfillAssetIds:['g','k'],offeredAssets:[{id:'a',title:'Big',price_minor:100000,tradable:true}]};
 assert.deepEqual(communityPrefill(r,inv).prefill.offeredAssetIds,['g','k']);
 assert.equal(communityPrefill({...r,fulfillAssetIds:['g','sold']},inv).canFulfill,false);
});
