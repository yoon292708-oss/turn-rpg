// Turn-Based RPG Account, Save Migration & Friend Share Link Module
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const Data = require('./public/turn-rpg/data.js');

const DATA_DIR = process.env.TURN_RPG_DATA_DIR || path.join(__dirname, 'data');
const ACC_FILE = path.join(DATA_DIR, 'turn_rpg_accounts.json');
fs.mkdirSync(DATA_DIR, { recursive: true });

function loadJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

const db = loadJSON(ACC_FILE, { accounts: {}, tokens: {}, chat: [] });
db.accounts = db.accounts || {};
db.tokens = db.tokens || {};
db.chat = Array.isArray(db.chat) ? db.chat.slice(-60) : [];

// Optional external persistent storage for Render / ephemeral hosts:
// 1) Upstash Redis REST: UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
// 2) Private GitHub Gist: TURN_RPG_GIST_ID + TURN_RPG_GH_TOKEN
const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const UPSTASH_KEY = process.env.TURN_RPG_REDIS_KEY || 'turn_rpg_db_v1';

const GIST_ID = process.env.TURN_RPG_GIST_ID || '';
const GIST_TOKEN = process.env.TURN_RPG_GH_TOKEN || '';
const GIST_FILE = 'turn_rpg_accounts.json';

function hasCloudStore() {
  return Boolean((UPSTASH_URL && UPSTASH_TOKEN) || (GIST_ID && GIST_TOKEN));
}

function applyLoadedDb(raw) {
  if (!raw || typeof raw !== 'object') return;
  if (raw.accounts && typeof raw.accounts === 'object') {
    for (const [nick, acc] of Object.entries(raw.accounts)) {
      if (acc && typeof acc === 'object') {
        db.accounts[nick] = {
          ...acc,
          save: sanitizeSave(acc.save),
        };
      }
    }
  }
  if (raw.tokens && typeof raw.tokens === 'object') {
    Object.assign(db.tokens, raw.tokens);
  }
  if (Array.isArray(raw.chat)) {
    db.chat = raw.chat.slice(-60);
  }
}

let cloudLoadPromise = null;
async function ensureCloudLoaded() {
  if (!hasCloudStore()) return;
  if (cloudLoadPromise) return cloudLoadPromise;
  cloudLoadPromise = (async () => {
    try {
      if (UPSTASH_URL && UPSTASH_TOKEN) {
        const res = await fetch(`${UPSTASH_URL}/get/${encodeURIComponent(UPSTASH_KEY)}`, {
          headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (typeof data.result === 'string' && data.result) {
            applyLoadedDb(JSON.parse(data.result));
          }
        }
      } else if (GIST_ID && GIST_TOKEN) {
        const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
          headers: {
            Authorization: `Bearer ${GIST_TOKEN}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'jpg-turn-rpg-server',
          },
        });
        if (res.ok) {
          const data = await res.json();
          const content = data?.files?.[GIST_FILE]?.content;
          if (typeof content === 'string' && content) {
            applyLoadedDb(JSON.parse(content));
          }
        }
      }
      persistLocalSync();
    } catch (err) {
      console.error('Cloud DB load warning:', err.message);
    }
  })();
  return cloudLoadPromise;
}

let cloudFlushTimer = null;
let cloudFlushing = false;
let cloudPending = false;

async function flushCloudNow() {
  if (!hasCloudStore()) return;
  if (cloudFlushing) {
    cloudPending = true;
    return;
  }
  cloudFlushing = true;
  try {
    const payload = JSON.stringify(db);
    if (UPSTASH_URL && UPSTASH_TOKEN) {
      await fetch(`${UPSTASH_URL}/set/${encodeURIComponent(UPSTASH_KEY)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${UPSTASH_TOKEN}`,
          'Content-Type': 'text/plain; charset=utf-8',
        },
        body: payload,
      });
    } else if (GIST_ID && GIST_TOKEN) {
      await fetch(`https://api.github.com/gists/${GIST_ID}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${GIST_TOKEN}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'User-Agent': 'jpg-turn-rpg-server',
        },
        body: JSON.stringify({ files: { [GIST_FILE]: { content: payload } } }),
      });
    }
  } catch (err) {
    console.error('Cloud DB save warning:', err.message);
  } finally {
    cloudFlushing = false;
    if (cloudPending) {
      cloudPending = false;
      flushCloudNow();
    }
  }
}

function scheduleCloudFlush() {
  if (!hasCloudStore()) return;
  if (cloudFlushTimer) clearTimeout(cloudFlushTimer);
  cloudFlushTimer = setTimeout(() => {
    cloudFlushTimer = null;
    flushCloudNow();
  }, 400);
}

function persistLocalSync() {
  const tmp = ACC_FILE + '.tmp';
  const payload = JSON.stringify(db);
  fs.writeFileSync(tmp, payload, 'utf8');
  try {
    fs.renameSync(tmp, ACC_FILE);
  } catch {
    fs.writeFileSync(ACC_FILE, payload, 'utf8');
    try {
      fs.unlinkSync(tmp);
    } catch {}
  }
}

function persistSync() {
  persistLocalSync();
  scheduleCloudFlush();
}

function hashPw(pw, salt) {
  return crypto.scryptSync(pw, salt, 32).toString('hex');
}

const NICK_RE = /^[가-힣a-zA-Z0-9_]{2,12}$/;
const STARTER_IDS = Data.STARTER_IDS;
const DEFAULT_DECK = Data.DEFAULT_DECK;
const LEGACY_MAP = Data.LEGACY_ID_MAP || {};
const SAVE_VERSION = 2;

function mapCharId(id) {
  if (typeof id !== 'string') return null;
  if (Data.CHAR_MAP[id]) return id;
  if (LEGACY_MAP[id] && Data.CHAR_MAP[LEGACY_MAP[id]]) return LEGACY_MAP[id];
  return null;
}

function createFreshSave() {
  const owned = {};
  for (const id of STARTER_IDS) owned[id] = 1;
  return {
    saveVersion: SAVE_VERSION,
    tCurrency: 1,
    owned,
    deck: [...DEFAULT_DECK],
    record: {
      matches: 0,
      wins: 0,
      losses: 0,
      pvpWins: 0,
      bossCleared: {},
      storyCleared: {},
      towerCleared: 0,
      opponents: {},
      gachaPulls: 0,
      tradesCompleted: 0,
    },
    claimedQuests: {},
  };
}

function sanitizeSave(raw) {
  const fresh = createFreshSave();
  if (!raw || typeof raw !== 'object') return fresh;

  const owned = {};
  if (raw.owned && typeof raw.owned === 'object') {
    for (const [rawKey, v] of Object.entries(raw.owned)) {
      const mapped = mapCharId(rawKey);
      if (mapped && typeof v === 'number' && v > 0) {
        owned[mapped] = (owned[mapped] || 0) + Math.floor(v);
      }
    }
  }
  // 최소 스타터 4종 보장 (기존 계정 업데이트 시 누락 방지)
  for (const id of STARTER_IDS) {
    if (!owned[id] || owned[id] <= 0) owned[id] = 1;
  }

  let deck = Array.isArray(raw.deck)
    ? raw.deck.map(mapCharId).filter((id) => id && owned[id] > 0)
    : [];
  deck = [...new Set(deck)].slice(0, 3);
  if (deck.length < 2) {
    deck = [...DEFAULT_DECK];
  }

  const rawRec = raw.record && typeof raw.record === 'object' ? raw.record : {};
  return {
    saveVersion: SAVE_VERSION,
    tCurrency:
      typeof raw.tCurrency === 'number' && Number.isFinite(raw.tCurrency)
        ? Math.max(0, Math.round(raw.tCurrency * 10) / 10)
        : fresh.tCurrency,
    isAdmin: Boolean(raw.isAdmin),
    owned,
    deck,
    record: {
      matches: Math.max(0, Math.floor(rawRec.matches || 0)),
      wins: Math.max(0, Math.floor(rawRec.wins || 0)),
      losses: Math.max(0, Math.floor(rawRec.losses || 0)),
      pvpWins: Math.max(0, Math.floor(rawRec.pvpWins || 0)),
      bossCleared: rawRec.bossCleared && typeof rawRec.bossCleared === 'object' ? rawRec.bossCleared : {},
      storyCleared: rawRec.storyCleared && typeof rawRec.storyCleared === 'object' ? rawRec.storyCleared : {},
      towerCleared: Math.min(10, Math.max(0, Math.floor(rawRec.towerCleared || 0))),
      opponents: rawRec.opponents && typeof rawRec.opponents === 'object' ? rawRec.opponents : {},
      gachaPulls: Math.max(0, Math.floor(rawRec.gachaPulls || 0)),
      tradesCompleted: Math.max(0, Math.floor(rawRec.tradesCompleted || 0)),
    },
    claimedQuests: raw.claimedQuests && typeof raw.claimedQuests === 'object' ? raw.claimedQuests : {},
  };
}

// 서버 시작 시 기존 저장 데이터도 최신 포맷으로 마이그레이션
let didMigrate = false;
for (const acc of Object.values(db.accounts)) {
  if (acc && acc.save && acc.save.saveVersion !== SAVE_VERSION) {
    acc.save = sanitizeSave(acc.save);
    didMigrate = true;
  }
}
if (didMigrate) persistSync();

function publicProfile(nick) {
  const acc = db.accounts[nick];
  return { nick, save: sanitizeSave(acc.save) };
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 256 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}'));
      } catch {
        resolve({});
      }
    });
  });
}

function jsonRes(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function getTokenFromReq(req, body = null) {
  const auth = req.headers['authorization'] || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  if (body && typeof body.token === 'string' && body.token.trim()) return body.token.trim();
  return null;
}

// ---------- Built-in Friend Share Link (No .bat required) ----------
let tunnelProc = null;
let tunnelUrl = null;
let tunnelStatus = 'idle'; // 'idle' | 'starting' | 'ready' | 'error'
let tunnelError = null;
let tunnelWaiters = [];

function getLanUrls(port) {
  const urls = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}/turn-rpg/`);
      }
    }
  }
  return urls;
}

function findCachedCloudflared() {
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const npxRoot = path.join(process.env.LOCALAPPDATA, 'npm-cache', '_npx');
    try {
      for (const dir of fs.readdirSync(npxRoot)) {
        const exe = path.join(npxRoot, dir, 'node_modules', 'cloudflared', 'bin', 'cloudflared.exe');
        if (fs.existsSync(exe)) return exe;
      }
    } catch {}
  }
  const localBin = path.join(__dirname, 'node_modules', '.bin', process.platform === 'win32' ? 'cloudflared.cmd' : 'cloudflared');
  if (fs.existsSync(localBin)) return localBin;
  return null;
}

function flushTunnelWaiters(err, url) {
  const list = tunnelWaiters.splice(0, tunnelWaiters.length);
  for (const fn of list) fn(err, url);
}

function startShareTunnel(port) {
  if (tunnelUrl && tunnelProc && !tunnelProc.killed) {
    return Promise.resolve(tunnelUrl);
  }
  if (tunnelStatus === 'starting') {
    return new Promise((resolve, reject) => {
      tunnelWaiters.push((err, url) => (err ? reject(err) : resolve(url)));
    });
  }

  tunnelStatus = 'starting';
  tunnelError = null;
  tunnelUrl = null;

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (!tunnelUrl) {
        tunnelStatus = 'error';
        tunnelError = '외부 터널 연결 시간이 초과되었습니다.';
        flushTunnelWaiters(new Error(tunnelError), null);
      }
    }, 25000);

    tunnelWaiters.push((err, url) => {
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(url);
    });

    const cachedExe = findCachedCloudflared();
    let proc;
    if (cachedExe && cachedExe.endsWith('.exe')) {
      proc = spawn(cachedExe, ['tunnel', '--url', `http://127.0.0.1:${port}`], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } else {
      const cmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
      proc = spawn(cmd, ['--yes', 'cloudflared', 'tunnel', '--url', `http://127.0.0.1:${port}`], {
        windowsHide: true,
        shell: process.platform === 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    }
    tunnelProc = proc;

    const onOutput = (chunk) => {
      const text = chunk.toString('utf8');
      const m = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
      if (m && !tunnelUrl) {
        tunnelUrl = m[0];
        tunnelStatus = 'ready';
        tunnelError = null;
        flushTunnelWaiters(null, tunnelUrl);
      }
    };

    proc.stdout.on('data', onOutput);
    proc.stderr.on('data', onOutput);
    proc.on('error', (err) => {
      tunnelStatus = 'error';
      tunnelError = err.message || '터널 실행 실패';
      tunnelProc = null;
      flushTunnelWaiters(err, null);
    });
    proc.on('exit', () => {
      if (!tunnelUrl && tunnelStatus === 'starting') {
        tunnelStatus = 'error';
        tunnelError = '터널 프로세스가 종료되었습니다.';
        flushTunnelWaiters(new Error(tunnelError), null);
      } else {
        tunnelStatus = 'idle';
      }
      tunnelUrl = null;
      tunnelProc = null;
    });
  });
}

function stopShareTunnel() {
  if (tunnelProc) {
    try {
      tunnelProc.kill();
    } catch {}
    tunnelProc = null;
  }
  tunnelUrl = null;
  tunnelStatus = 'idle';
  tunnelError = null;
}

process.on('exit', stopShareTunnel);

function isHostRequest(req) {
  const host = String(req.headers['host'] || '').split(':')[0].toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.address.toLowerCase() === host) return true;
    }
  }
  return false;
}

function getRequestPort(req) {
  return req.socket?.localPort || Number(process.env.PORT) || 3000;
}

function buildSharePayload(req) {
  const port = getRequestPort(req);
  const host = String(req.headers['x-forwarded-host'] || req.headers['host'] || '');
  const fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const isCloud =
    fwdProto === 'https' ||
    /\.(trycloudflare\.com|onrender\.com|up\.railway\.app|fly\.dev|koyeb\.app|workers\.dev)$/i.test(host.split(':')[0]);
  const reqOrigin = isCloud && host ? `https://${host}/turn-rpg/` : null;
  const pub = tunnelUrl ? `${tunnelUrl}/turn-rpg/` : reqOrigin;
  return {
    publicUrl: pub,
    lanUrls: getLanUrls(port),
    status: pub ? 'ready' : tunnelStatus,
    error: tunnelError,
    isHost: !isCloud && isHostRequest(req),
  };
}

async function handleHTTP(req, res) {
  const urlPath = req.url.split('?')[0];
  // Attach body listeners synchronously before any async await so request events are never missed
  const bodyPromise = req.method === 'POST' ? readBody(req) : null;
  await ensureCloudLoaded();

  if (req.method === 'GET' && urlPath === '/api/turn-rpg/share-link') {
    return jsonRes(res, 200, buildSharePayload(req));
  }

  if (req.method === 'POST' && urlPath === '/api/turn-rpg/share-link') {
    if (!isHostRequest(req)) {
      return jsonRes(res, 200, buildSharePayload(req));
    }
    try {
      await startShareTunnel(getRequestPort(req));
      return jsonRes(res, 200, buildSharePayload(req));
    } catch (err) {
      return jsonRes(res, 500, { ...buildSharePayload(req), error: err.message || '링크 생성 실패' });
    }
  }

  if (req.method === 'POST' && urlPath === '/api/turn-rpg/share-link/stop') {
    if (isHostRequest(req)) stopShareTunnel();
    return jsonRes(res, 200, buildSharePayload(req));
  }

  if (req.method === 'POST' && urlPath === '/api/turn-rpg/register') {
    const body = await bodyPromise;
    const nick = String(body.nick || '').trim();
    const pw = String(body.password || '');
    if (!NICK_RE.test(nick)) {
      return jsonRes(res, 400, { error: '닉네임은 2~12자 한글/영문/숫자/_ 만 가능합니다.' });
    }
    if (pw.length < 4) {
      return jsonRes(res, 400, { error: '비밀번호는 4자 이상이어야 합니다.' });
    }
    if (db.accounts[nick]) {
      return jsonRes(res, 409, { error: '이미 존재하는 닉네임입니다.' });
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const pwHash = hashPw(pw, salt);
    const hasInitial = body.initialSave && typeof body.initialSave === 'object';
    db.accounts[nick] = {
      salt,
      pwHash,
      save: hasInitial ? sanitizeSave(body.initialSave) : createFreshSave(),
      createdAt: Date.now(),
    };
    const token = crypto.randomBytes(24).toString('hex');
    db.tokens[token] = nick;
    persistLocalSync();
    await flushCloudNow();
    return jsonRes(res, 200, { token, restored: hasInitial, cloudBacked: hasCloudStore(), profile: publicProfile(nick) });
  }

  if (req.method === 'POST' && urlPath === '/api/turn-rpg/login') {
    const body = await bodyPromise;
    const nick = String(body.nick || '').trim();
    const pw = String(body.password || '');
    const acc = db.accounts[nick];
    if (!acc) {
      return jsonRes(res, 404, { error: '존재하지 않는 닉네임입니다.' });
    }
    if (hashPw(pw, acc.salt) !== acc.pwHash) {
      return jsonRes(res, 401, { error: '비밀번호가 일치하지 않습니다.' });
    }
    const token = crypto.randomBytes(24).toString('hex');
    db.tokens[token] = nick;
    persistSync();
    return jsonRes(res, 200, { token, cloudBacked: hasCloudStore(), profile: publicProfile(nick) });
  }

  if (req.method === 'GET' && urlPath === '/api/turn-rpg/me') {
    const token = getTokenFromReq(req);
    const nick = token && db.tokens[token];
    if (!nick || !db.accounts[nick]) {
      return jsonRes(res, 401, { error: '로그인이 필요합니다.' });
    }
    return jsonRes(res, 200, { cloudBacked: hasCloudStore(), profile: publicProfile(nick) });
  }

  if (req.method === 'POST' && urlPath === '/api/turn-rpg/save') {
    const body = await bodyPromise;
    const token = getTokenFromReq(req, body);
    const nick = token && db.tokens[token];
    if (!nick || !db.accounts[nick]) {
      return jsonRes(res, 401, { error: '로그인이 필요합니다.' });
    }
    db.accounts[nick].save = sanitizeSave(body.save);
    db.accounts[nick].updatedAt = Date.now();
    persistSync();
    return jsonRes(res, 200, { ok: true, cloudBacked: hasCloudStore(), profile: publicProfile(nick) });
  }

  if (req.method === 'POST' && urlPath === '/api/turn-rpg/logout') {
    const body = await bodyPromise;
    const token = getTokenFromReq(req, body);
    if (token && db.tokens[token]) {
      delete db.tokens[token];
      persistSync();
    }
    return jsonRes(res, 200, { ok: true });
  }

  if (req.method === 'GET' && urlPath === '/api/turn-rpg/ranking') {
    const rankings = Object.entries(db.accounts)
      .filter(([, acc]) => acc && acc.save)
      .map(([nick, acc]) => {
        const s = sanitizeSave(acc.save);
        const r = s.record || {};
        const wins = r.wins || 0;
        const matches = r.matches || 0;
        const pvpWins = r.pvpWins || 0;
        const storyCount = Object.values(r.storyCleared || {}).filter((v) => v > 0).length;
        const towerCleared = Math.min(10, Math.max(0, Math.floor(r.towerCleared || 0)));
        const winRate = matches > 0 ? Math.round((wins / matches) * 100) : 0;
        return {
          nick,
          wins,
          matches,
          pvpWins,
          storyCount,
          towerCleared,
          winRate,
          isAdmin: Boolean(s.isAdmin),
        };
      })
      .sort((a, b) => b.wins - a.wins || b.towerCleared - a.towerCleared || b.pvpWins - a.pvpWins || b.storyCount - a.storyCount || a.matches - b.matches)
      .slice(0, 50);
    return jsonRes(res, 200, { rankings, totalUsers: Object.keys(db.accounts).length });
  }

  if (req.method === 'GET' && urlPath === '/api/turn-rpg/chat') {
    return jsonRes(res, 200, { messages: (db.chat || []).slice(-60) });
  }

  if (req.method === 'POST' && urlPath === '/api/turn-rpg/chat') {
    const body = await bodyPromise;
    const token = getTokenFromReq(req, body);
    const authedNick = token && db.tokens[token] && db.accounts[db.tokens[token]] ? db.tokens[token] : null;
    const rawText = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!rawText) {
      return jsonRes(res, 400, { error: '메시지를 입력하세요.' });
    }
    const rawNick = String(body.nick || '').trim().slice(0, 12);
    const nick = authedNick || (NICK_RE.test(rawNick) ? rawNick : '게스트');
    const isAdmin = authedNick ? Boolean(db.accounts[authedNick]?.save?.isAdmin) : false;
    const msgObj = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      nick,
      text: rawText,
      isAdmin,
      isGuest: !authedNick,
      ts: Date.now(),
    };
    db.chat = [...(db.chat || []), msgObj].slice(-60);
    persistSync();
    return jsonRes(res, 200, { ok: true, message: msgObj, messages: db.chat });
  }

  return jsonRes(res, 404, { error: 'Unknown endpoint' });
}

module.exports = {
  handleHTTP,
  createFreshSave,
  sanitizeSave,
  buildSharePayload,
};
