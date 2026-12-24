// ВНИМАНИЕ: входа по паролю пока нет, token = ник. Только для локальной проверки.
import { WebSocketServer, WebSocket } from 'ws';
import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Match } from './match.ts';
import type { ClientMsg, ServerMsg } from './protocol.ts';

interface Room { code: string; match: Match; sockets: Map<number, WebSocket> }
const rooms = new Map<string, Room>();
const ids = new Map<string, number>();
const online = new Map<number, WebSocket>();
const roomOf = (id: number) => [...rooms.values()].find(r => r.sockets.has(id));
const send = (s: WebSocket, m: ServerMsg) => { if (s.readyState === WebSocket.OPEN) s.send(JSON.stringify(m)); };
const all = (r: Room, m: ServerMsg) => r.sockets.forEach(s => send(s, m));
const update = (r: Room) => all(r, { type: 'room_update', code: r.code, players: r.match.states(Date.now()) });

const FILES: Record<string, [string, string]> = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/markers.js': ['markers.js', 'text/javascript'], '/aim.js': ['aim.js', 'text/javascript'],
};
const http = createServer(async (req, res) => {
  const file = FILES[(req.url ?? '').split('?')[0]];
  if (!file) return void res.writeHead(404).end();
  try {
    const body = await readFile(new URL(`../../web/public/${file[0]}`, import.meta.url));
    res.writeHead(200, { 'content-type': file[1] }).end(body);
  } catch { res.writeHead(500).end(); }
});
http.listen(Number(process.env.PORT ?? 8080));
const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 1024 });
wss.on('connection', ws => {
  let id = 0, name = '';
  ws.on('error', () => ws.close());
  ws.on('message', raw => {
    let m: ClientMsg;
    try { m = JSON.parse(String(raw)); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const now = Date.now();
    if (m.type === 'ping') return send(ws, { type: 'pong' });
    if (m.type === 'auth') {
      if (id || typeof m.token !== 'string' || !m.token.trim()) return;
      const key = m.token.trim().slice(0, 20);
      name = key.split('#')[0];
      if (!ids.has(key)) ids.set(key, ids.size + 1);
      id = ids.get(key)!;
      online.set(id, ws);
      send(ws, { type: 'auth_ok', userId: id });
      const r = roomOf(id);                       // переподключение
      if (r) { r.sockets.set(id, ws); r.match.setConnected(id, true, now); update(r); }
      return;
    }
    if (!id) return;
    let r = roomOf(id);
    if (m.type === 'create_room' || m.type === 'join_room') {
      if (r) return;
      if (m.type === 'create_room') {
        let code: string;
        do code = String(randomInt(1_000_000)).padStart(6, '0'); while (rooms.has(code));
        const room: Room = { code, sockets: new Map(), match: new Match(msg => all(room, msg)) };
        rooms.set(code, r = room);
      } else r = rooms.get(String(m.code));
      if (!r || !r.match.add(id, name)) return send(ws, { type: 'error', code: 'no_room', message: 'Комната недоступна' });
      r.sockets.set(id, ws);
      return update(r);
    }
    if (!r) return;
    const g = r.match;
    switch (m.type) {
      case 'ready': g.ready(id, now); break;
      case 'shot': g.shot(id, m.seq, m.zone, now); break;
      case 'reload': g.reload(id, now); break;
      case 'switch_weapon': g.switchWeapon(id, m.weaponId); break;
      case 'grenade_throw': g.throwGrenade(id, m.seq, now); break;
      case 'grenade_result': g.grenadeResult(id, m.seq, m.hit === true, now); break;
      case 'leave': g.setConnected(id, false, now - 20_000); g.tick(now); r.sockets.delete(id); break;
      default: return;
    }
    update(r);
  });
  ws.on('close', () => {
    if (online.get(id) !== ws) return;
    online.delete(id);
    const r = roomOf(id);
    if (!r) return;
    r.match.setConnected(id, false, Date.now());
    if (r.match.phase === 'lobby') r.sockets.delete(id);
    update(r);
  });
});
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    r.match.tick(now);
    if (r.match.phase === 'playing') all(r, { type: 'state', players: r.match.states(now), timeLeft: r.match.timeLeft(now) });
    if (r.match.phase === 'ended' || r.sockets.size === 0) rooms.delete(r.code);
  }
}, 200);
