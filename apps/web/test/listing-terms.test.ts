import {test} from 'node:test';
import assert from 'node:assert/strict';
import {askingPrice,minimumOffer,accessoryValue,offerCheck,offerWarning} from '../app/listing-terms';

const listed=(price:number,margin:number|null=null,discount:number|null=null)=>({listing_id:'l',price_minor:price,price_known:true,ask_margin_pct:margin,max_discount_pct:discount});
test('asking price is the estimate plus the margin; the minimum is optional',()=>{
 assert.equal(askingPrice(listed(10000)),10800,'default +8 %');
 assert.equal(askingPrice(listed(10000,12.5)),11250);
 assert.equal(askingPrice({...listed(10000),listing_id:null}),null,'not listed');
 assert.equal(askingPrice({...listed(0),price_known:false}),null,'no estimate');
 assert.equal(minimumOffer(listed(10000,8)),null,'no minimum by default');
 assert.equal(minimumOffer(listed(10000,8,10)),9720,'108 € − 10 %');
});

test('never blocks: below the minimum or with unpriced items it only warns, and counts applied stickers apart',()=>{
 const knife=listed(100000,8,10); // minimum 97 200
 const gun={price_minor:1000,price_known:true,stickers:['Kato 2014 (Holo)','Kato 2014 (Holo)'],attachments:{charms:[{name:"Lil' Cat"}]},accessory_prices:{'Sticker | Kato 2014 (Holo)':2500000,"Charm | Lil' Cat":500}};
 const c=offerCheck([knife],[gun,{price_minor:0,price_known:false}])!;
 assert.deepEqual(c,{minimum:97200,offered:1000,shortBy:96200,unpriced:1,accessories:5000500});
 const buyer=offerWarning(c,'buyer','Ana')!;
 assert.match(buyer,/is €962\.00 below Ana's minimum of €972\.00/);
 assert.match(buyer,/1 offered item has no estimate/);
 assert.match(buyer,/about €50,005\.00 reference value, not included in the estimate/);
 assert.match(buyer,/You can still send it\./);
 assert.match(offerWarning(c,'seller','Ana')!,/below your minimum.*You decide whether to accept it\./);
 assert.equal(offerWarning(offerCheck([knife],[{price_minor:97200,price_known:true}]),'buyer','Ana'),null,'at the minimum: nothing to say');
 assert.equal(offerCheck([listed(100000)],[gun]),null,'no minimum set: no check');
 assert.equal(accessoryValue({price_minor:1,stickers:['X'],accessory_prices:null}),0);
});

test('S26-Y: the owner\'s own price wins over the margin and does not need an estimate',()=>{
 const own=(x:object)=>({...listed(10000,8,10),ask_minor:90000,...x});
 assert.equal(askingPrice(own({})),90000);assert.equal(minimumOffer(own({})),81000);
 assert.equal(askingPrice(own({price_minor:0,price_known:false})),90000);
 assert.equal(askingPrice(own({listing_id:null})),null);
});
