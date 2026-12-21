import type { Database } from './db.ts';
import type { SteamProfileClient } from '../../../packages/steam-adapter/src/profile.ts';

/**
 * S06-G: keeps the public Steam name and avatar of the signed-in user current. Asked at most once a day per account (an
 * hour after a failure) and only when that user opens SkinTandem. A failure changes nothing and is never an error.
 */
export class SteamProfileSync {
  constructor(private readonly db: Database, private readonly client: SteamProfileClient) {}
  async refresh(actor: string): Promise<boolean> {
    // The claim is atomic: two tabs never ask Steam twice.
    const [user] = await this.db.query<{ steam_id: string }>(`UPDATE users SET profile_checked_at=now()
      WHERE id=$1 AND identity_verified AND steam_id IS NOT NULL AND deleted_at IS NULL
      AND (profile_checked_at IS NULL OR profile_checked_at<now()-interval '1 day') RETURNING steam_id`, [actor]);
    if (!user) return false;
    const result = await this.client.fetchProfile(user.steam_id);
    if (result.kind !== 'OK') {
      await this.db.query("UPDATE users SET profile_checked_at=now()-interval '23 hours' WHERE id=$1", [actor]);
      return false;
    }
    // Same SteamID as asked, so an account deleted meanwhile stays anonymous. An unusable name goes back to the neutral one.
    await this.db.query('UPDATE users SET display_name=$3,avatar_hash=$4 WHERE id=$1 AND steam_id=$2 AND deleted_at IS NULL',
      [actor, user.steam_id, result.profile.name ?? `Steam user ${user.steam_id.slice(-4)}`, result.profile.avatarHash]);
    return true;
  }
}
