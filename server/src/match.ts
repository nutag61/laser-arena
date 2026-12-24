import type { PlayerState, ServerMsg, WeaponId, Zone } from './protocol.ts';

export const WEAPONS = {
  pistol:  { damage: 15, magazine: 12, cooldownMs: 400,  reloadMs: 1500 },
  rifle:   { damage: 12, magazine: 30, cooldownMs: 150,  reloadMs: 2500 },
  shotgun: { damage: 35, magazine: 6,  cooldownMs: 900,  reloadMs: 3000 },
  sniper:  { damage: 60, magazine: 4,  cooldownMs: 1500, reloadMs: 3000 },
} satisfies Record<WeaponId, object>;

interface Player {
  id: number; nickname: string; hp: number; weaponId: WeaponId; grenades: number;
  ready: boolean; lostAt: number | null; ammo: Record<WeaponId, number>;
  nextShot: number; reloadUntil: number; seq: number; thrown: Map<number, number>;
}
const fullAmmo = () => ({ pistol: 12, rifle: 30, shotgun: 6, sniper: 4 });

export class Match {
  players: Player[] = [];
  phase: 'lobby' | 'countdown' | 'playing' | 'ended' = 'lobby';
  private startAt = 0;
  private endAt = 0;
  private emit: (m: ServerMsg) => void;
  constructor(emit: (m: ServerMsg) => void) { this.emit = emit; }

  add(id: number, nickname: string): boolean {
    if (this.phase !== 'lobby' || this.players.length >= 2) return false;
    this.players.push({ id, nickname, hp: 100, weaponId: 'pistol', grenades: 2, ready: false,
      lostAt: null, ammo: fullAmmo(), nextShot: 0, reloadUntil: 0, seq: -1, thrown: new Map() });
    return true;
  }
  states(now: number): PlayerState[] {
    return this.players.map(p => ({ id: p.id, nickname: p.nickname, hp: p.hp, ammo: p.ammo[p.weaponId],
      weaponId: p.weaponId, grenades: p.grenades, ready: p.ready,
      connected: p.lostAt === null, reloading: p.reloadUntil > now }));
  }
  ready(id: number, now: number) {
    const p = this.players.find(x => x.id === id);
    if (!p || this.phase !== 'lobby') return;
    p.ready = true;
    if (this.players.length === 2 && this.players.every(x => x.ready && x.lostAt === null)) {
      this.phase = 'countdown';
      this.startAt = now + 3000;
      this.emit({ type: 'countdown', seconds: 3 });
    }
  }
  switchWeapon(id: number, weaponId: WeaponId) {
    const p = this.players.find(x => x.id === id);
    if (!p || !Object.hasOwn(WEAPONS, weaponId) || this.phase === 'ended') return;
    p.weaponId = weaponId;   // патроны у каждого оружия свои и не восполняются
    p.reloadUntil = 0;       // смена отменяет перезарядку
  }
  reload(id: number, now: number) {
    this.tick(now);
    const p = this.players.find(x => x.id === id);
    if (!p || this.phase !== 'playing' || p.reloadUntil > now) return;
    if (p.ammo[p.weaponId] < WEAPONS[p.weaponId].magazine) p.reloadUntil = now + WEAPONS[p.weaponId].reloadMs;
  }
  shot(id: number, seq: number, zone: Zone, now: number) {
    this.tick(now);
    const p = this.players.find(x => x.id === id);
    if (!p || this.phase !== 'playing' || !(seq > p.seq)) return;
    p.seq = seq;
    const w = WEAPONS[p.weaponId];
    if (now < p.nextShot || p.reloadUntil > now || p.ammo[p.weaponId] <= 0) return;
    p.ammo[p.weaponId]--;
    p.nextShot = now + w.cooldownMs;
    if (zone === 'head') this.damage(p, Math.round(w.damage * 1.5), 'weapon');
    else if (zone === 'body') this.damage(p, w.damage, 'weapon');
  }
  throwGrenade(id: number, seq: number, now: number) {
    this.tick(now);
    const p = this.players.find(x => x.id === id);
    if (!p || this.phase !== 'playing' || p.grenades <= 0 || p.thrown.has(seq)) return;
    p.grenades--;
    p.thrown.set(seq, now);
    this.emit({ type: 'grenade_thrown', from: id });
  }
  grenadeResult(id: number, seq: number, hit: boolean, now: number) {
    this.tick(now);
    const p = this.players.find(x => x.id === id);
    const at = p?.thrown.get(seq);
    if (!p || at === undefined || this.phase !== 'playing') return;
    const age = now - at;
    if (age < 1800) return;                 // взрыв ещё не наступил
    p.thrown.set(seq, -Infinity);           // результат принимается один раз
    if (hit && age <= 3500) this.damage(p, 60, 'grenade');
  }
  setConnected(id: number, on: boolean, now: number) {
    const p = this.players.find(x => x.id === id);
    if (!p) return;
    p.lostAt = on ? null : now;
    if (!on && this.phase === 'lobby') this.players = this.players.filter(x => x !== p);
  }
  tick(now: number) {
    if (this.phase === 'countdown' && now >= this.startAt) {
      this.phase = 'playing';
      this.endAt = this.startAt + 180_000;
      this.emit({ type: 'match_start', durationSec: 180 });
    }
    for (const p of this.players) {
      if (p.reloadUntil && now >= p.reloadUntil) {
        p.ammo[p.weaponId] = WEAPONS[p.weaponId].magazine;
        p.reloadUntil = 0;
      }
    }
    if (this.phase !== 'playing' && this.phase !== 'countdown') return;
    const gone = this.players.filter(p => p.lostAt !== null && now - p.lostAt >= 20_000);
    if (gone.length) this.finish(gone.length === 2 ? null : this.players.find(p => p !== gone[0])!.id);
    else if (this.phase === 'playing' && now >= this.endAt) {
      const [a, b] = this.players;
      this.finish(a.hp === b.hp ? null : a.hp > b.hp ? a.id : b.id);
    }
  }
  timeLeft(now: number) { return Math.max(0, Math.ceil((this.endAt - now) / 1000)); }

  private damage(from: Player, amount: number, source: 'weapon' | 'grenade') {
    const to = this.players.find(x => x !== from)!;
    const dealt = Math.min(amount, to.hp);
    to.hp -= dealt;
    this.emit({ type: 'hit', from: from.id, to: to.id, damage: dealt, source });
    if (to.hp === 0) this.finish(from.id);
  }
  private finish(winnerId: number | null) {
    this.phase = 'ended';
    this.emit({ type: 'match_end', winnerId, rewards: this.players.map(p => ({ userId: p.id,
      coins: winnerId === null ? 60 : p.id === winnerId ? 100 : 40,
      xp: winnerId === null ? 70 : p.id === winnerId ? 100 : 50 })) });
  }
}
