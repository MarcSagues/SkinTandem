import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ITEM_CATEGORIES,CATEGORY_IDS,railCategories,isSkinCategory,categorySingular} from '../app/categories';
import {Category} from '../../../packages/contracts/src/index';
import {itemDetailText} from '../app/api-types';

test('the web knows exactly the categories the API accepts',()=>{
 assert.deepEqual([...CATEGORY_IDS],[...Category.options]);
 assert.equal(new Set(ITEM_CATEGORIES.map(c=>c.name)).size,ITEM_CATEGORIES.length,'names are unique');
});

test('the market rail always shows weapon types and only the item types that are listed',()=>{
 const ids=(counts:Record<string,number>,active='all')=>railCategories(counts,active).map(c=>c.id);
 assert.deepEqual(ids({}),['knife','glove','rifle','pistol','sniper','smg','shotgun','machinegun','equipment']);
 assert.deepEqual(ids({sticker:3,graffiti:0}).slice(-1),['sticker']);
 assert.ok(ids({},'agent').includes('agent'),'the active filter stays visible even with nothing listed');
});

test('non-skin items read cleanly',()=>{
 assert.equal(isSkinCategory('smg'),true);assert.equal(isSkinCategory('sticker'),false);assert.equal(isSkinCategory(undefined),false);
 assert.equal(categorySingular('container'),'case or capsule');assert.equal(categorySingular(null),'item');
 assert.equal(itemDetailText({title:'Sealed Graffiti | Bling (Wire Blue)',wear:'No wear'}),'');
 assert.equal(itemDetailText({title:'MP7 | Fade',wear:'FT',paint_seed:298}),'FT · Pattern #298 · Fade 93.5%');
});
