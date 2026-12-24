const COLORS = { head: [90, 150], body: [285, 335] };
const MIN_SATURATION = 0.55, MIN_VALUE = 0.3, MIN_PIXELS = 12;
function matches(r, g, b, [from, to]) {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (max < MIN_VALUE * 255 || d < MIN_SATURATION * max) return false;
  let h = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return h >= from && h <= to;
}
function largestBlob(rgb, { width, height }, range) {
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++)
    mask[i] = matches(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2], range) ? 1 : 0;
  let best = null, bestCount = MIN_PIXELS - 1;
  const stack = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start]) continue;
    mask[start] = 0;
    stack.push(start);
    let count = 0, x0 = width, y0 = height, x1 = 0, y1 = 0;
    while (stack.length) {
      const i = stack.pop(), x = i % width, y = (i - x) / width;
      count++;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (const [n, ok] of [[i - 1, x > 0], [i + 1, x < width - 1], [i - width, y > 0], [i + width, y < height - 1]])
        if (ok && mask[n]) {
          mask[n] = 0;
          stack.push(n);
        }
    }
    if (count > bestCount) {
      bestCount = count;
      best = { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
    }
  }
  return best;
}
function detect(rgb, frame, screen, ts) {
  const k = screen.width / frame.width, m = screen.height / frame.height;
  const scale = (r) => r && { x: r.x * k, y: r.y * m, width: r.width * k, height: r.height * m };
  return { head: scale(largestBlob(rgb, frame, COLORS.head)), body: scale(largestBlob(rgb, frame, COLORS.body)), ts };
}
export {
  COLORS,
  detect
};
