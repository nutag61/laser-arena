import test from 'node:test';
import assert from 'node:assert/strict';
import { Match } from './match.ts';
import type { ServerMsg } from './protocol.ts';

function start() {
  const out: ServerMsg[] = [];
  const g = new Match(m => out.push(m));
  g.add(1, 'a'); g.add(2, 'b'); g.ready(1, 0); g.ready(2, 0); g.tick(3000);
  return { g, out };
}
test('повторный seq и частая стрельба не проходят', () => {
  const { g } = start();
  g.shot(1, 1, 'body', 3000); g.shot(1, 1, 'body', 4000); g.shot(1, 2, 'body', 3100);
  assert.equal(g.players[1].hp, 85);
});
test('смена оружия не восполняет патроны', () => {
  const { g } = start();
  g.shot(1, 1, 'miss', 3000); g.switchWeapon(1, 'rifle'); g.switchWeapon(1, 'pistol');
  assert.equal(g.players[0].ammo.pistol, 11);
});
test('граната засчитывается один раз и не раньше взрыва', () => {
  const { g } = start();
  g.throwGrenade(1, 1, 3000); g.grenadeResult(1, 1, true, 3500);
  g.grenadeResult(1, 1, true, 5000); g.grenadeResult(1, 1, true, 5100);
  assert.equal(g.players[1].hp, 40);
});
test('отключение на 20 секунд — победа соперника', () => {
  const { g, out } = start();
  g.setConnected(2, false, 4000); g.tick(24_000);
  const end = out.find(m => m.type === 'match_end');
  assert.ok(end && end.type === 'match_end' && end.winnerId === 1);
});
