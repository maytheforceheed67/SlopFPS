// Sore Loser server. No packages to install: run "node server.js" and open the address it prints.
// It serves the game and passes messages between the two players at a table. Nothing is saved.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const PORT = Number(process.env.PORT) || 8080, DIR = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const MAX_MESSAGE = 32 * 1024, MAX_TABLES = 500, MAX_RATE = 240; // bytes, tables, messages per second per player

const server = http.createServer((req, res) => {
  let name; try { name = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400).end(); return; }
  if (name === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }).end('ok'); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  const file = path.normalize(path.join(DIR, name === '/' ? 'index.html' : name));
  if (!file.startsWith(DIR + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': file.endsWith('.html') ? 'no-cache' : 'public, max-age=86400', 'x-content-type-options': 'nosniff' }).end(req.method === 'HEAD' ? undefined : data);
  });
});

/* tables: code -> { h: player, g: player }. A seat is held for 30 seconds after a dropped connection */
const tables = new Map();
const tell = (p, o) => { if (p && p.sock) write(p.sock, 1, Buffer.from(JSON.stringify(o))); };
const other = p => p.table[p.role === 'h' ? 'g' : 'h'];

server.on('upgrade', (req, sock) => {
  let q; try { q = new URL(req.url, 'http://x'); } catch (e) { sock.destroy(); return; }
  const key = req.headers['sec-websocket-key'], code = q.searchParams.get('c') || '', role = q.searchParams.get('r'), id = q.searchParams.get('i') || '';
  if (q.pathname !== '/ws' || !key || !/^[A-Z]{4}$/.test(code) || !/^[hg]$/.test(role) || !/^[a-z0-9]{1,12}$/.test(id)) { sock.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
  sock.setNoDelay(true); sock.on('error', () => sock.destroy());
  const refuse = x => { write(sock, 1, Buffer.from(JSON.stringify({ x }))); write(sock, 8, Buffer.alloc(0)); sock.end(); };
  let table = tables.get(code);
  if (role === 'g' && !table) return refuse('none');
  if (!table) { if (tables.size >= MAX_TABLES) return refuse('busy'); table = { code, h: null, g: null }; tables.set(code, table); }
  let me = table[role];
  if (me && me.id !== id) { if (me.sock) return refuse(role === 'h' ? 'taken' : 'full'); clearTimeout(me.hold); me = null; }
  if (!me) me = table[role] = { id, role, table, sock: null };
  if (me.sock) me.sock.destroy(); clearTimeout(me.hold); me.sock = sock; me.alive = true;
  let count = 0, since = Date.now();
  read(sock, text => {
    const now = Date.now(); if (now - since > 1000) { since = now; count = 0; } if (++count > MAX_RATE) return;
    if (text.subarray(0, 4).toString() === '{"x"') return; // only the server speaks in x
    const to = other(me); if (to && to.sock && to.sock.writableLength < 1 << 18) write(to.sock, 1, text);
  }, () => { me.alive = true; });
  sock.on('close', () => { if (me.sock !== sock) return; me.sock = null; tell(other(me), { x: 'gone' }); me.hold = setTimeout(() => { if (table[role] === me) table[role] = null; if (!table.h && !table.g) tables.delete(code); }, 30000); });
});
setInterval(() => { for (const t of tables.values()) for (const p of [t.h, t.g]) if (p && p.sock) { if (!p.alive) p.sock.destroy(); else { p.alive = false; write(p.sock, 9, Buffer.alloc(0)); } } }, 20000).unref();

/* the WebSocket wire format, just the parts browsers use */
function write(sock, op, data) {
  if (sock.destroyed) return; const n = data.length; let head;
  if (n < 126) head = Buffer.from([128 | op, n]); else if (n < 65536) { head = Buffer.alloc(4); head[0] = 128 | op; head[1] = 126; head.writeUInt16BE(n, 2); } else { head = Buffer.alloc(10); head[0] = 128 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
  sock.write(Buffer.concat([head, data]));
}
function read(sock, onText, onPong) {
  let buf = Buffer.alloc(0), parts = [], size = 0;
  sock.on('data', chunk => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    for (;;) {
      if (buf.length < 2) return; const op = buf[0] & 15, end = buf[0] & 128, masked = buf[1] & 128; let n = buf[1] & 127, at = 2;
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4; } else if (n === 127) { if (buf.length < 10) return; const big = buf.readBigUInt64BE(2); if (big > BigInt(MAX_MESSAGE)) return sock.destroy(); n = Number(big); at = 10; }
      if (!masked || n > MAX_MESSAGE) return sock.destroy(); if (buf.length < at + 4 + n) return;
      const mask = buf.subarray(at, at + 4), data = Buffer.from(buf.subarray(at + 4, at + 4 + n)); for (let i = 0; i < n; i++) data[i] ^= mask[i & 3]; buf = buf.subarray(at + 4 + n);
      if (op === 8) { write(sock, 8, data.subarray(0, 2)); sock.end(); return; } if (op === 9) { write(sock, 10, data); continue; } if (op === 10) { onPong(); continue; }
      if (op !== 0 && op !== 1) return sock.destroy(); parts.push(data); size += n; if (size > MAX_MESSAGE) return sock.destroy(); if (end) { const all = parts.length === 1 ? parts[0] : Buffer.concat(parts); parts = []; size = 0; onPong(); onText(all); }
    }
  });
}

server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Try: PORT=8081 node server.js` : e.message); process.exit(1); });
server.listen(PORT, () => {
  console.log('\nSore Loser is running.\n\n  On this computer:   http://localhost:' + PORT);
  for (const l of Object.values(os.networkInterfaces())) for (const a of l || []) if (a.family === 'IPv4' && !a.internal) console.log('  On the same Wi-Fi:  http://' + a.address + ':' + PORT);
  console.log('\nLeave this window open while you play. Ctrl+C stops it.\n');
});
