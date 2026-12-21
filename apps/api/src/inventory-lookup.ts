import type {SQL} from './db.ts';

// Owner-only diagnostic. No raw titles or identifiers leave the database.
// A historical row is evidence of an earlier import, never of a Steam trade.
export async function inventoryLookup(db:SQL,owner:string,title:string){
 const [row]=await db.query<{current:boolean;previous:boolean;last_result:string|null;has_sync:boolean}>(`
  WITH matches AS (
   SELECT removed_at FROM inventory_items
    WHERE owner_id=$1 AND source='steam' AND strpos(lower(title),lower($2::text))>0
  )
  SELECT EXISTS(SELECT 1 FROM matches WHERE removed_at IS NULL) AS current,
         EXISTS(SELECT 1 FROM matches WHERE removed_at IS NOT NULL) AS previous,
         (SELECT last_result FROM steam_inventory_sync WHERE user_id=$1) AS last_result,
         EXISTS(SELECT 1 FROM steam_inventory_sync WHERE user_id=$1 AND last_success_at IS NOT NULL) AS has_sync`,
  [owner,title]);
 if(!row)throw new Error('Inventory lookup unavailable');
 return {
  match:row.current?'CURRENT':row.previous?'PREVIOUS':'NONE',
  sync:row.last_result==='OK'?'OK':row.last_result||row.has_sync?'CHECK_SYNC':'NO_SYNC'
 };
}
