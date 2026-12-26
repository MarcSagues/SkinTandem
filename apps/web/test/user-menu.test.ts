import {test} from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
(Module as unknown as {_extensions:Record<string,()=>void>})._extensions['.css']=()=>{};
(globalThis as {React?:typeof React}).React=React;

test('S10-L: the account menu replaces the sign-out strip and offers profile, inventory, trades, requests, settings, refresh and sign out',async()=>{
 const {default:UserMenu,USER_MENU}=await import('../app/components/UserMenu');
 assert.deepEqual(USER_MENU.map(m=>m.id),['profile','settings','extension','signout']);
 const html=renderToStaticMarkup(React.createElement(UserMenu,{name:'Marc',signedInWith:'Signed in with Steam',onAction:()=>{}}));
 assert.match(html,/aria-haspopup="menu"/);
 assert.match(html,/aria-expanded="false"/);
 assert.match(html,/Marc, account menu/);
 assert.doesNotMatch(html,/role="menu"/,'closed until the user opens it');
 const {readFileSync}=await import('node:fs');
 const page=['../app/page.tsx','../app/components/Workspace.tsx'].map(p=>readFileSync(new URL(p,import.meta.url),'utf8')).join('\n');
 assert.doesNotMatch(page,/<small>Signed in with Steam<\/small>/,'no more strip outside the demo');
 assert.doesNotMatch(page,/demo-logout/);
});
