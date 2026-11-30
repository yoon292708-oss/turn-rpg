// Standalone 24/7 Cloud-Ready Server for 턴제RPG (Zero npm dependencies)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const turnRpg = require('./turn_rpg_server');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

const server = http.createServer(async (req, res) => {
  const urlPathRaw = (req.url || '/').split('?')[0];

  if (urlPathRaw === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ok');
    return;
  }

  if (urlPathRaw === '/' || urlPathRaw === '/turn-rpg' || urlPathRaw === '/jpg' || urlPathRaw === '/jpg/') {
    const qs = (req.url || '').includes('?') ? '?' + req.url.split('?').slice(1).join('?') : '';
    res.writeHead(302, { Location: `/turn-rpg/${qs}` });
    res.end();
    return;
  }

  if (urlPathRaw.startsWith('/api/turn-rpg/')) {
    await turnRpg.handleHTTP(req, res);
    return;
  }

  let urlPath = urlPathRaw;
  try {
    urlPath = decodeURIComponent(urlPath);
  } catch {}
  if (urlPath.endsWith('/')) urlPath += 'index.html';

  const filePath = path.join(PUBLIC_DIR, path.normalize(urlPath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500);
      res.end(err.code === 'ENOENT' ? 'Not Found' : 'Server Error');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
});

// --- Zero-Dependency WebSocket & 4-Digit Room Manager ---
const rooms = new Map();

function sendWS(ws, obj) {
  if (!ws || ws.destroyed) return;
  const payload = Buffer.from(JSON.stringify(obj), 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  try {
    ws.write(Buffer.concat([header, payload]));
  } catch {}
}

function generateRoomCode() {
  for (let i = 0; i < 50; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!rooms.has(code) && code.toUpperCase() !== 'FFJF') return code;
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

function cleanupSocket(ws) {
  if (!ws.roomCode) return;
  const room = rooms.get(ws.roomCode);
  if (!room) return;
  const other = room.host === ws ? room.guest : room.host;
  if (other && !other.destroyed) {
    sendWS(other, { type: 'partner_left' });
  }
  rooms.delete(ws.roomCode);
  ws.roomCode = null;
}

function handleWSMessage(ws, raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (msg.type === 'create_room') {
    cleanupSocket(ws);
    const code = generateRoomCode();
    rooms.set(code, { host: ws, guest: null, difficulty: msg.difficulty || 'normal' });
    ws.roomCode = code;
    ws.role = 'host';
    sendWS(ws, { type: 'room_created', code });
  } else if (msg.type === 'join_room') {
    const code = String(msg.code || '').trim();
    const room = rooms.get(code);
    if (!room) {
      sendWS(ws, { type: 'join_error', reason: '존재하지 않는 방 코드입니다.' });
      return;
    }
    if (room.guest && !room.guest.destroyed) {
      sendWS(ws, { type: 'join_error', reason: '이미 인원이 가득 찬 방입니다.' });
      return;
    }
    cleanupSocket(ws);
    room.guest = ws;
    ws.roomCode = code;
    ws.role = 'guest';
    sendWS(room.host, { type: 'match_ready', role: 'host', code, difficulty: room.difficulty });
    sendWS(room.guest, { type: 'match_ready', role: 'guest', code, difficulty: room.difficulty });
  } else if (msg.type === 'relay' && ws.roomCode) {
    const room = rooms.get(ws.roomCode);
    if (!room) return;
    const target = room.host === ws ? room.guest : room.host;
    if (target && !target.destroyed) {
      sendWS(target, { type: 'relay', payload: msg.payload });
    }
  }
}

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  let buf = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let payloadLen = buf[1] & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buf.length < 4) return;
        payloadLen = buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buf.length < 10) return;
        payloadLen = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (payloadLen > 2 * 1024 * 1024) {
        cleanupSocket(socket);
        socket.destroy();
        return;
      }
      if (buf.length < offset + maskLen + payloadLen) return;

      const mask = masked ? buf.subarray(offset, offset + 4) : null;
      const data = Buffer.from(buf.subarray(offset + maskLen, offset + maskLen + payloadLen));
      buf = buf.subarray(offset + maskLen + payloadLen);

      if (opcode === 0x8) {
        cleanupSocket(socket);
        socket.end();
        return;
      }
      if (opcode === 0x9) {
        socket.write(Buffer.from([0x8a, 0x00]));
        continue;
      }
      if (opcode === 0x1) {
        if (mask) {
          for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
        }
        handleWSMessage(socket, data.toString('utf8'));
      }
    }
  });

  socket.on('close', () => cleanupSocket(socket));
  socket.on('error', () => cleanupSocket(socket));
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`JPG (JUST RPG) 서버 실행 중: http://localhost:${PORT}/turn-rpg/`);
  });
}

module.exports = { server };
