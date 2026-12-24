export type WeaponId = 'pistol' | 'rifle' | 'shotgun' | 'sniper';
export type Zone = 'head' | 'body' | 'miss';
export interface PlayerState {
  id: number; nickname: string; hp: number; ammo: number; weaponId: WeaponId;
  grenades: number; ready: boolean; connected: boolean; reloading: boolean;
}
export interface Reward { userId: number; coins: number; xp: number }
export type ClientMsg =
  | { type: 'auth'; token: string } | { type: 'create_room' } | { type: 'join_room'; code: string }
  | { type: 'ready' } | { type: 'shot'; seq: number; zone: Zone } | { type: 'reload' }
  | { type: 'switch_weapon'; weaponId: WeaponId } | { type: 'grenade_throw'; seq: number }
  | { type: 'grenade_result'; seq: number; hit: boolean } | { type: 'leave' } | { type: 'ping' };
export type ServerMsg =
  | { type: 'auth_ok'; userId: number }
  | { type: 'room_update'; code: string; players: PlayerState[] }
  | { type: 'countdown'; seconds: number } | { type: 'match_start'; durationSec: number }
  | { type: 'state'; players: PlayerState[]; timeLeft: number }
  | { type: 'grenade_thrown'; from: number }
  | { type: 'hit'; from: number; to: number; damage: number; source: 'weapon' | 'grenade' }
  | { type: 'match_end'; winnerId: number | null; rewards: Reward[] }
  | { type: 'error'; code: string; message: string } | { type: 'pong' };
