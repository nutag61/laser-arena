import type { Detection, Rect, Size } from './markers.ts';

export function checkHit(d: Detection | null, screen: Size, now: number): 'head' | 'body' | 'miss' {
  if (!d || now - d.ts > 200) return 'miss';
  const x = screen.width / 2, y = screen.height / 2;
  const inside = (r: Rect | null) => !!r && x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
  return inside(d.head) ? 'head' : inside(d.body) ? 'body' : 'miss';
}
