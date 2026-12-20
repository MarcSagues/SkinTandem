import {test} from 'node:test';
import assert from 'node:assert/strict';
import {feedMessage,type PricingStatus} from '../app/pricing-status';
test('do not tell a trader to configure CSFloat for an ECB denial',()=>{
 const base:PricingStatus={provider:'csfloat',result:'ACCESS_DENIED',httpStatus:403,lastSuccessAt:null,fresh:false,refreshing:false,quoteCount:null};
 assert.match(feedMessage({...base,failureStage:'ecb'}),/ECB.*HTTP 403/);
 assert.doesNotMatch(feedMessage({...base,failureStage:'ecb'}),/key/i);
 assert.match(feedMessage({...base,failureStage:'csfloat',keyMissing:true}),/without an API key/);
 assert.match(feedMessage({...base,failureStage:'csfloat',keyMissing:false}),/permissions/);
 assert.match(feedMessage({...base,result:'RATE_LIMITED',httpStatus:429}),/rate limited.*429/);
});
