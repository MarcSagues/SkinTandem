import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseRoute,routePath,type Route} from '../app/routes';

test('S10-O: each screen has a URL and the URL brings it back',()=>{
 const cases:[string,Route][]=[['/market',{tab:'Market'}],['/looking-for',{tab:'Looking for'}],['/inventory',{tab:'Inventory'}],['/trades',{tab:'Trades'}],
  ['/traders',{tab:'Traders'}],['/settings',{tab:'Settings'}],['/extension',{tab:'Extension'}],['/moderation',{tab:'Moderation'}],['/trades/t-123',{tab:'Trades',trade:'t-123'}],['/profile/76561198000000001',{tab:'Market',profile:'76561198000000001'}],['/trades/new',{tab:'Trades',draft:true}]];
 for(const [path,route] of cases){assert.deepEqual(parseRoute(path),route,path);assert.equal(routePath(route),path)}
 assert.deepEqual(parseRoute('/'),{tab:'Market'});
});
test('S10-O: unknown or malformed paths fall back safely',()=>{
 for(const bad of ['/nope','/profile','/profile/%E0%A4%A','/profile/a%2Fb','/trades/'+'x'.repeat(81),'/market/extra/deep','/profile/<script>'])
  assert.ok(['Market','Trades'].includes(parseRoute(bad).tab)&&!parseRoute(bad).profile&&!parseRoute(bad).trade,bad);
 assert.equal(routePath({tab:'Market',profile:'a b'}),'/profile/a%20b');
});
