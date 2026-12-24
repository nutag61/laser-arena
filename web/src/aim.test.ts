import test from 'node:test';
import assert from 'node:assert/strict';
import { detect } from './markers.ts';
import { checkHit } from './aim.ts';

const size = { width: 160, height: 90 };
function frame(color: number[]) {
  const f = new Uint8Array(160 * 90 * 3).fill(100);
  for (let y = 35; y < 55; y++) for (let x = 70; x < 90; x++) f.set(color, (y * 160 + x) * 3);
  return f;
}
test('зелёная метка в центре — голова', () =>
  assert.equal(checkHit(detect(frame([20, 220, 60]), size, size, 0), size, 100), 'head'));
test('малиновая метка — корпус', () =>
  assert.equal(checkHit(detect(frame([230, 20, 160]), size, size, 0), size, 100), 'body'));
test('серый кадр и старый результат — промах', () => {
  assert.equal(checkHit(detect(frame([100, 100, 100]), size, size, 0), size, 0), 'miss');
  assert.equal(checkHit(detect(frame([20, 220, 60]), size, size, 0), size, 300), 'miss');
});
