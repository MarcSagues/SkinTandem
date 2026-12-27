import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

let db;
const migration = new URL('./migrations/001_initial.sql', import.meta.url);
const seeds = new URL('./seeds/001_demo.sql', import.meta.url);

async function count(table) {
  // Test helper accepts only constant names declared in this file.
  const { rows } = await db.query(`SELECT count(*)::int AS count FROM ${table}`);
  return rows[0].count;
}

before(async () => {
  db = new PGlite();
  await db.exec(await readFile(migration, 'utf8'));
  await db.exec(await readFile(new URL('./migrations/002_superseded.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/003_sessions.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/004_steam_onboarding.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/005_moderation.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/006_sanctions.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/007_trading_setup.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/008_steam_inventory.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/009_inventory_sync_lease.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/010_pricing_catalog.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/011_item_details.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/012_unverified_closure.sql', import.meta.url), 'utf8'));
  // Exercise an in-place upgrade of a populated 0.17 database.
  await db.exec(await readFile(seeds, 'utf8'));
  const beforeUpgrade = await db.query('SELECT id,price_minor,price_known,listed FROM valued_inventory_items ORDER BY id');
  await db.exec(await readFile(new URL('./migrations/013_applied_stickers.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/014_csfloat_accessories.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/015_price_diagnostics.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/016_price_tiers.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/017_item_categories.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/018_accessory_prices.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/019_listing_terms.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/020_user_settings.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/021_skinport_fallback.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/022_item_rarity.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/023_steam_observations.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/024_request_targets.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/025_production_readiness.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/026_steam_profile.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/027_user_blocks.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/028_trader_directory.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/029_extension_tokens.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/030_agreement_penalties.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/031_push_and_penalty_records.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/032_launch_metrics.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/033_steam_sender.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/034_human_review_and_consent.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/035_own_price.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/036_rep_badge.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/037_alerts_and_favourites.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/038_skinport_sales.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('./migrations/039_traders_default.sql', import.meta.url), 'utf8'));
  const afterUpgrade = await db.query('SELECT id,price_minor,price_known,listed FROM valued_inventory_items ORDER BY id');
  assert.deepEqual(afterUpgrade.rows, beforeUpgrade.rows);
});
after(async () => { if (db) await db.close(); });

async function insertTrade(tx, id, firstAsset = 'a-knife', otherAsset = 'b-gloves') {
  await tx.query(`INSERT INTO trades (id, initiator_id, recipient_id, status) VALUES ($1,'alice','bob','SENT')`, [id]);
  await tx.query(`INSERT INTO trade_revisions (trade_id, revision, proposer_id) VALUES ($1,1,'alice')`, [id]);
  await tx.query(`INSERT INTO revision_assets (trade_id, revision, asset_id, side, snapshot_owner_id, snapshot_title, snapshot_price_minor)
    SELECT $1,1,id,'offered',owner_id,title,price_minor FROM inventory_items WHERE id=$2`, [id, firstAsset]);
  await tx.query(`INSERT INTO revision_assets (trade_id, revision, asset_id, side, snapshot_owner_id, snapshot_title, snapshot_price_minor)
    SELECT $1,1,id,'requested',owner_id,title,price_minor FROM inventory_items WHERE id=$2`, [id, otherAsset]);
}

const rejectsSql = (fn, code) => assert.rejects(fn, e => e.code === code);

test('migration, fictional seed and idempotent development data', async () => {
  await db.exec(await readFile(seeds, 'utf8'));
  assert.equal(await count('users'), 3);
  assert.equal(await count('inventory_items'), 7);
  assert.equal(await count('listings'), 4);
  const { rows } = await db.query(`SELECT steam_id, identity_verified FROM users ORDER BY id`);
  assert(rows.every(x => x.steam_id === null && x.identity_verified === false));
  const { rows: locked } = await db.query(`SELECT tradable, listed FROM inventory_items WHERE id='a-locked-gloves'`);
  assert.deepEqual(locked[0], { tradable: false, listed: false });
});

test('user identity cannot be marked verified without Steam ID or duplicated', async () => {
  await rejectsSql(() => db.query(`UPDATE users SET identity_verified=true WHERE id='alice'`), '23514');
  await db.query(`UPDATE users SET steam_id='76561198000000001' WHERE id='alice'`);
  await rejectsSql(() => db.query(`UPDATE users SET steam_id='76561198000000001' WHERE id='bob'`), '23505');
  await db.query(`UPDATE users SET steam_id=NULL WHERE id='alice'`);
});

test('listing owner and wanted discriminator enforced in PostgreSQL', async () => {
  await rejectsSql(() => db.query(`INSERT INTO listings(id,owner_id,asset_id,wanted_kind) VALUES ('wrong-owner','bob','a-vulcan','open')`), '23503');
  await rejectsSql(() => db.query(`INSERT INTO listings(id,owner_id,asset_id,wanted_kind,wanted_min_minor,wanted_max_minor) VALUES ('invalid-range','alice','a-vulcan','range',20000,10000)`), '23514');
  await rejectsSql(() => db.query(`INSERT INTO listings(id,owner_id,asset_id,wanted_kind,wanted_title) VALUES ('invalid-open','alice','a-vulcan','open','skin')`), '23514');
});

test('request targets and value / float bounds', async () => {
  await db.query(`INSERT INTO requests(id,owner_id,target_kind,target_category,tolerance) VALUES ('request-knife','alice','category','knife',20)`);
  await db.query(`INSERT INTO request_assets(request_id,asset_id) VALUES ('request-knife','a-vulcan')`);
  await db.query(`INSERT INTO requests(id,owner_id,target_kind) VALUES ('request-any','alice','any')`);
  await rejectsSql(() => db.query(`INSERT INTO requests(id,owner_id,target_kind,target_category,phase) VALUES ('bad-phase','alice','category','knife','Phase 2')`), '23514');
  await rejectsSql(() => db.query(`INSERT INTO requests(id,owner_id,target_kind,max_float) VALUES ('bad-float','alice','any',1.1)`), '23514');
  await rejectsSql(() => db.query(`INSERT INTO requests(id,owner_id,target_kind,tolerance) VALUES ('bad-tolerance','alice','any',101)`), '23514');
  await rejectsSql(() => db.query(`INSERT INTO request_assets(request_id,asset_id) VALUES ('request-knife','a-vulcan')`), '23505');
});

test('deferred current-revision FK rejects incomplete trade and rolls it back', async () => {
  await rejectsSql(() => db.transaction(tx => tx.query(`INSERT INTO trades(id,initiator_id,recipient_id,status) VALUES ('incomplete','alice','bob','SENT')`)), '23503');
  const { rows } = await db.query(`SELECT id FROM trades WHERE id='incomplete'`);
  assert.equal(rows.length, 0);
});

test('atomic trade creation, immutable revision/snapshot and notification event', async () => {
  await db.transaction(async tx => {
    await insertTrade(tx, 'trade-demo');
    await tx.query(`INSERT INTO trade_events(id,trade_id,actor_id,status,kind) VALUES ('trade-demo-sent','trade-demo','alice','SENT','SENT')`);
    await tx.query(`INSERT INTO notifications(id,user_id,trade_id,event_id,kind,message) VALUES ('trade-demo-notification','bob','trade-demo','trade-demo-sent','TRADE_SENT','New offer')`);
  });
  assert.equal(await count('trade_revisions'), 1);
  assert.equal(await count('revision_assets'), 2);
  await rejectsSql(() => db.query(`UPDATE revision_assets SET snapshot_price_minor=1 WHERE trade_id='trade-demo'`), '23514');
  await rejectsSql(() => db.query(`UPDATE trade_revisions SET proposer_id='bob' WHERE trade_id='trade-demo'`), '23514');
  await rejectsSql(() => db.query(`DELETE FROM trade_events WHERE id='trade-demo-sent'`), '23514');
  await rejectsSql(() => db.query(`INSERT INTO revision_assets (trade_id,revision,asset_id,side,snapshot_owner_id,snapshot_title,snapshot_price_minor) VALUES ('trade-demo',1,'a-knife','requested','alice','x',1)`), '23505');
  await rejectsSql(() => db.query(`INSERT INTO notifications(id,user_id,trade_id,event_id,kind,message) VALUES ('trade-demo-notification-repeat','bob','trade-demo','trade-demo-sent','TRADE_SENT','Repeated offer')`), '23505');
});

test('unique reservation prevents competing agreement and rolls entire update back', async () => {
  await db.transaction(async tx => {
    await tx.query(`UPDATE trades SET status='AGREED',version=2,accepted_revision=1 WHERE id='trade-demo'`);
    await tx.query(`INSERT INTO trade_reservations(asset_id,trade_id) VALUES ('a-knife','trade-demo'),('b-gloves','trade-demo')`);
  });
  await db.transaction(tx => insertTrade(tx, 'trade-competing', 'a-knife', 'b-knife'));
  await rejectsSql(() => db.transaction(async tx => {
    await tx.query(`UPDATE trades SET status='AGREED',version=2,accepted_revision=1 WHERE id='trade-competing'`);
    // Insert the noncolliding asset first to verify it also rolls back.
    await tx.query(`INSERT INTO trade_reservations(asset_id,trade_id) VALUES ('b-knife','trade-competing')`);
    await tx.query(`INSERT INTO trade_reservations(asset_id,trade_id) VALUES ('a-knife','trade-competing')`);
  }), '23505');
  const { rows: competing } = await db.query(`SELECT status,version,accepted_revision FROM trades WHERE id='trade-competing'`);
  assert.deepEqual(competing[0], { status:'SENT', version:1, accepted_revision:null });
  const { rows: remaining } = await db.query(`SELECT asset_id FROM trade_reservations ORDER BY asset_id`);
  assert.deepEqual(remaining.map(x => x.asset_id), ['a-knife','b-gloves']);
});

test('Steam report distinct from verified protection and final state', async () => {
  await db.query(`UPDATE trades SET status='PENDING_ON_STEAM', steam_offer_id='9999999999999999999', steam_verification='REPORTED' WHERE id='trade-demo'`);
  await rejectsSql(() => db.query(`UPDATE trades SET steam_verification='invented' WHERE id='trade-demo'`), '23514');
  await rejectsSql(() => db.query(`UPDATE trades SET status='TRADE_PROTECTION' WHERE id='trade-demo'`), '23514');
  await rejectsSql(() => db.query(`UPDATE trades SET status='TRADE_PROTECTION',protected_until='2026-12-26T00:00:00Z' WHERE id='trade-demo'`), '23514');
  await rejectsSql(() => db.query(`UPDATE trades SET steam_outcome='ACCEPTED' WHERE id='trade-demo'`), '23514');
  await rejectsSql(() => db.query(`UPDATE trades SET steam_verification='VERIFIED' WHERE id='trade-demo'`), '23514');
  // Only an authorized provider may cause the following in the application.
  await db.query(`UPDATE trades SET status='TRADE_PROTECTION',steam_verification='VERIFIED',protected_until='2026-12-26T00:00:00Z',last_steam_observation_at='2026-12-19T00:00:00Z',steam_outcome='ACCEPTED' WHERE id='trade-demo'`);
  await rejectsSql(() => db.query(`UPDATE trades SET steam_outcome='unknown-text' WHERE id='trade-demo'`), '23514');
  const { rows } = await db.query(`SELECT status,steam_offer_id,steam_verification,steam_outcome FROM trades WHERE id='trade-demo'`);
  assert.deepEqual(rows[0], { status:'TRADE_PROTECTION',steam_offer_id:'9999999999999999999',steam_verification:'VERIFIED',steam_outcome:'ACCEPTED' });
});

test('moderation schema: no self-reports, no self-review, one open case, consistent resolution, immutable audit', async () => {
  await db.exec(await readFile(new URL('./seeds/002_moderation_demo.sql', import.meta.url), 'utf8'));
  await db.transaction(tx => insertTrade(tx, 'trade-mod'));
  await db.query(`INSERT INTO messages (id, trade_id, sender_id, body) VALUES ('msg-mod','trade-mod','bob','send me your login')`);
  await rejectsSql(() => db.query(`INSERT INTO reports (id,reporter_id,subject_user_id,target_kind,target_id,reason) VALUES ('r-self','alice','alice','USER','alice','SPAM')`), '23514');
  // Message report must reference the message inside its own trade.
  await rejectsSql(() => db.query(`INSERT INTO reports (id,reporter_id,subject_user_id,target_kind,target_id,trade_id,message_id,reason) VALUES ('r-x','alice','bob','MESSAGE','msg-mod','trade-demo','msg-mod','PHISHING_LINK')`), '23503');
  await rejectsSql(() => db.query(`INSERT INTO reports (id,reporter_id,subject_user_id,target_kind,target_id,reason) VALUES ('r-nomsg','alice','bob','MESSAGE','msg-mod','PHISHING_LINK')`), '23514');
  await db.query(`INSERT INTO reports (id,reporter_id,subject_user_id,target_kind,target_id,trade_id,message_id,reason) VALUES ('r-1','alice','bob','MESSAGE','msg-mod','trade-mod','msg-mod','PHISHING_LINK')`);
  await rejectsSql(() => db.query(`INSERT INTO reports (id,reporter_id,subject_user_id,target_kind,target_id,trade_id,message_id,reason) VALUES ('r-2','alice','bob','MESSAGE','msg-mod','trade-mod','msg-mod','SPAM')`), '23505');
  await rejectsSql(() => db.query(`UPDATE reports SET status='ACTIONED' WHERE id='r-1'`), '23514');
  await rejectsSql(() => db.query(`UPDATE reports SET status='ACTIONED',resolved_at=now(),resolved_by='bob',resolution_note='self' WHERE id='r-1'`), '23514');
  await db.query(`UPDATE reports SET status='ACTIONED',resolved_at=now(),resolved_by='mod',resolution_note='Phishing attempt' WHERE id='r-1'`);
  await db.query(`INSERT INTO reports (id,reporter_id,subject_user_id,target_kind,target_id,trade_id,message_id,reason) VALUES ('r-3','alice','bob','MESSAGE','msg-mod','trade-mod','msg-mod','SPAM')`);
  await rejectsSql(() => db.query(`INSERT INTO disputes (id,trade_id,opened_by,reason,note,status,resolved_at,resolved_by,resolution_note) VALUES ('d-self','trade-mod','alice','OTHER','x','RESOLVED',now(),'alice','x')`), '23514');
  await db.query(`INSERT INTO moderation_actions (id,moderator_id,action,report_id,message_id,note) VALUES ('ma-1','mod','MESSAGE_HIDDEN','r-1','msg-mod','Phishing link')`);
  await rejectsSql(() => db.query(`INSERT INTO moderation_actions (id,moderator_id,action,report_id,note) VALUES ('ma-2','mod','MESSAGE_HIDDEN','r-1','no message')`), '23514');
  await rejectsSql(() => db.query(`UPDATE moderation_actions SET note='rewritten' WHERE id='ma-1'`), '23514');
  await rejectsSql(() => db.query(`DELETE FROM moderation_actions WHERE id='ma-1'`), '23514');
  await rejectsSql(() => db.query(`UPDATE messages SET moderation_status='DELETED' WHERE id='msg-mod'`), '23514');
  const { rows } = await db.query(`SELECT role FROM staff_roles WHERE user_id='mod'`);
  assert.deepEqual(rows, [{ role: 'moderator' }]);
});

test('sanctions schema: temporary restrictions only, no self-sanction, second reviewer for appeals, audit links', async () => {
  await db.exec(await readFile(new URL('./seeds/003_second_moderator_demo.sql', import.meta.url), 'utf8'));
  await rejectsSql(() => db.query(`INSERT INTO sanctions (id,user_id,kind,note,issued_by) VALUES ('s-self','mod','WARNING','x','mod')`), '23514');
  await rejectsSql(() => db.query(`INSERT INTO sanctions (id,user_id,kind,note,issued_by) VALUES ('s-noend','bob','RESTRICTED','x','mod')`), '23514');
  await rejectsSql(() => db.query(`INSERT INTO sanctions (id,user_id,kind,note,issued_by,ends_at) VALUES ('s-long','bob','RESTRICTED','x','mod',now()+interval '120 days')`), '23514');
  await rejectsSql(() => db.query(`INSERT INTO sanctions (id,user_id,kind,note,issued_by,ends_at) VALUES ('s-warnend','bob','WARNING','x','mod',now()+interval '1 day')`), '23514');
  await rejectsSql(() => db.query(`INSERT INTO sanctions (id,user_id,kind,note,issued_by) VALUES ('s-nolisting','bob','LISTING_REMOVED','x','mod')`), '23514');
  await db.query(`INSERT INTO sanctions (id,user_id,kind,note,issued_by,ends_at) VALUES ('s-1','bob','RESTRICTED','Off-platform payment','mod',now()+interval '7 days')`);
  await rejectsSql(() => db.query(`UPDATE sanctions SET revoked_at=now() WHERE id='s-1'`), '23514');
  await db.query(`INSERT INTO appeals (id,sanction_id,user_id,note) VALUES ('ap-1','s-1','bob','It was a misunderstanding')`);
  await rejectsSql(() => db.query(`INSERT INTO appeals (id,sanction_id,user_id,note) VALUES ('ap-2','s-1','bob','again')`), '23505');
  await rejectsSql(() => db.query(`UPDATE appeals SET status='UPHELD',resolved_at=now(),resolved_by='mod',resolution_note='same' WHERE id='ap-1'`), '23514');
  await db.query(`UPDATE appeals SET status='REVOKED',resolved_at=now(),resolved_by='mod2',resolution_note='Evidence unclear' WHERE id='ap-1'`);
  await db.query(`INSERT INTO moderation_actions (id,moderator_id,action,sanction_id,appeal_id,note) VALUES ('ma-ap','mod2','APPEAL_REVOKED','s-1','ap-1','Evidence unclear')`);
  await rejectsSql(() => db.query(`INSERT INTO moderation_actions (id,moderator_id,action,note) VALUES ('ma-none','mod','SANCTION_ISSUED','no subject')`), '23514');
  await rejectsSql(() => db.query(`INSERT INTO moderation_actions (id,moderator_id,action,report_id,note) VALUES ('ma-wrong','mod','SANCTION_ISSUED','r-1','no sanction')`), '23514');
  await rejectsSql(() => db.query(`INSERT INTO moderation_actions (id,moderator_id,action,sanction_id,note) VALUES ('ma-bad','mod','INVENTED','s-1','x')`), '23514');
  await rejectsSql(() => db.query(`UPDATE moderation_actions SET note='edited' WHERE id='ma-ap'`), '23514');
  await rejectsSql(() => db.query(`DELETE FROM moderation_actions WHERE id='ma-ap'`), '23514');
});

test('trading setup schema: encrypted token shape, verified SteamID format, one account per Steam ID, inventory visibility only with a check time', async () => {
  const blob = 'aXY=.dGFn.Y3Q=';
  await rejectsSql(() => db.query(`INSERT INTO steam_trading_setup (user_id,partner_account_id,token_ciphertext,key_version) VALUES ('alice','123','SecretTokInClear',1)`), '23514');
  await rejectsSql(() => db.query(`INSERT INTO steam_trading_setup (user_id,partner_account_id,token_ciphertext,key_version) VALUES ('alice','0123',$1,1)`, [blob]), '23514');
  await rejectsSql(() => db.query(`INSERT INTO steam_trading_setup (user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES ('alice','123',$1,1,'12345')`, [blob]), '23514');
  await db.query(`INSERT INTO steam_trading_setup (user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES ('alice','39734273',$1,1,'76561198000000001')`, [blob]);
  await rejectsSql(() => db.query(`INSERT INTO steam_trading_setup (user_id,partner_account_id,token_ciphertext,key_version,bound_steam_id) VALUES ('bob','39734273',$1,1,'76561198000000001')`, [blob]), '23505');
  await rejectsSql(() => db.query(`UPDATE steam_trading_setup SET inventory_visibility='PUBLIC' WHERE user_id='alice'`), '23514');
  await db.query(`UPDATE steam_trading_setup SET inventory_visibility='PUBLIC',inventory_checked_at=now() WHERE user_id='alice'`);
});

test('closure state requires a participant, timestamp, unverified agreement and no verified terminal outcome',async()=>{
 await db.transaction(tx=>insertTrade(tx,'trade-closure'));
 await rejectsSql(()=>db.query("UPDATE trades SET closure_requested_by='alice',closure_requested_at=now() WHERE id='trade-closure'"),'23514');
 await db.query("UPDATE trades SET status='AGREED',accepted_revision=1,version=2 WHERE id='trade-closure'");
 await rejectsSql(()=>db.query("UPDATE trades SET closure_requested_by='alice' WHERE id='trade-closure'"),'23514');
 await rejectsSql(()=>db.query("UPDATE trades SET closure_requested_by='charlie',closure_requested_at=now() WHERE id='trade-closure'"),'23514');
 await db.query("UPDATE trades SET closure_requested_by='alice',closure_requested_at=now() WHERE id='trade-closure'");
 await rejectsSql(()=>db.query("UPDATE trades SET status='CLOSED_UNVERIFIED' WHERE id='trade-closure'"),'23514');
 await rejectsSql(()=>db.query("UPDATE trades SET status='PENDING_ON_STEAM',steam_offer_id='99988',steam_verification='VERIFIED',last_steam_observation_at=now(),steam_outcome='PENDING' WHERE id='trade-closure'"),'23514');
 await db.query("UPDATE trades SET status='CLOSED_UNVERIFIED',closure_requested_by=NULL,closure_requested_at=NULL WHERE id='trade-closure'");
 await rejectsSql(()=>db.query("UPDATE trades SET steam_offer_id='99988',steam_verification='VERIFIED',last_steam_observation_at=now(),steam_outcome='PENDING' WHERE id='trade-closure'"),'23514');
});

test('sticker storage is nullable, bounded and separate from the reference quote', async () => {
  const read = async () => (await db.query("SELECT stickers,price_minor FROM valued_inventory_items WHERE id='a-vulcan'")).rows[0];
  const old = await read();
  assert.equal(old.stickers, null);
  const write = stickers => db.query("UPDATE inventory_items SET stickers=$1::jsonb WHERE id='a-vulcan'", [JSON.stringify(stickers)]);
  await rejectsSql(() => write([]), '23514');
  await rejectsSql(() => write(Array(6).fill('X')), '23514');
  await write(['A','A']);
  assert.deepEqual(await read(), {stickers:['A','A'],price_minor:old.price_minor});
  await db.query("UPDATE inventory_items SET stickers=NULL WHERE id='a-vulcan'");
});
