import {test} from 'node:test';
import assert from 'node:assert/strict';
import {topBarCategories,categoryName,ITEM_CATEGORIES,CATEGORY_IDS,railCategories,isSkinCategory,categorySingular} from '../app/categories';
import {itemDetailText} from '../app/api-types';

// The web = contract check lives in apps/api/test/item-categories.test.ts: the web Docker image contains only
// apps/web and its build typechecks these tests (S07-G).
test('category names are unique',()=>{
 assert.equal(new Set(ITEM_CATEGORIES.map(c=>c.name)).size,ITEM_CATEGORIES.length);
 assert.equal(new Set(CATEGORY_IDS).size,CATEGORY_IDS.length);
});

test('the market rail always shows the five main weapon types and only the other types that are listed',()=>{
 const ids=(counts:Record<string,number>,active='all')=>railCategories(counts,active).map(c=>c.id);
 assert.deepEqual(ids({}),['knife','glove','rifle','pistol','sniper']);
 assert.deepEqual(ids({smg:2,shotgun:0}),['knife','glove','rifle','pistol','sniper','smg'],'an empty shotgun tab is noise');
 assert.deepEqual(ids({sticker:3,graffiti:0}).slice(-1),['sticker']);
 assert.ok(ids({},'agent').includes('agent'),'the active filter stays visible even with nothing listed');
});

test('non-skin items read cleanly',()=>{
 assert.equal(isSkinCategory('smg'),true);assert.equal(isSkinCategory('sticker'),false);assert.equal(isSkinCategory(undefined),false);
 assert.equal(categorySingular('container'),'case or capsule');assert.equal(categorySingular(null),'item');
 assert.equal(itemDetailText({title:'Sealed Graffiti | Bling (Wire Blue)',wear:'No wear'}),'');
 assert.equal(itemDetailText({title:'MP7 | Fade',wear:'FT',paint_seed:298}),'FT · Pattern #298 · Fade 93.5%');
});

test('S26-F: the filter tag has a name for every tab, also those that join several categories',()=>{
 for(const c of topBarCategories())assert.equal(categoryName(c.id),c.name);
 assert.equal(categoryName('rifles'),'Rifles');assert.equal(categoryName('sniper'),'Snipers');
});
