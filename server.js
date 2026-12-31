import http from 'node:http';
import os from 'node:os';
import zlib from 'node:zlib';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const assetsDir = path.join(__dirname, 'assets');
const threeDir = path.join(__dirname, 'node_modules', 'three');

// Asset extensions that MUST return a real 404 (never SPA index.html fallback)
const ASSET_EXT_RE = /\.(glb|gltf|bin|png|jpe?g|webp|ktx2|ico|svg|js|mjs|css|json|map|woff2?|mp3|ogg|wav)$/i;
const COMPRESSIBLE_CT_RE = /^(text\/|application\/(javascript|json|xml|manifest\+json)|image\/svg\+xml|model\/gltf)/i;

// Lightweight HTTP compression middleware (Brotli preferred, gzip fallback, zero extra deps)
function httpCompression(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'POST') return next();
  if (req.headers.range) return next();
  const accept = String(req.headers['accept-encoding'] || '');
  const useBr = /\bbr\b/i.test(accept);
  const useGzip = /\bgzip\b/i.test(accept);
  if (!useBr && !useGzip) return next();

  const origWriteHead = res.writeHead.bind(res);
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  let encoder = null;
  let decided = false;
  let headersArgs = null;

  function shouldCompress() {
    const status = res.statusCode;
    if (status < 200 || status === 204 || status === 304) return false;
    if (res.getHeader('Content-Encoding')) return false;
    const ct = String(res.getHeader('Content-Type') || '');
    if (!COMPRESSIBLE_CT_RE.test(ct)) return false;
    const cl = Number(res.getHeader('Content-Length') || 0);
    if (cl > 0 && cl < 1024) return false;
    return true;
  }

  function initEncoder() {
    if (decided) return encoder;
    decided = true;
    res.setHeader('Vary', 'Accept-Encoding');
    if (!shouldCompress()) return null;

    const rawCl = Number(res.getHeader('Content-Length') || 0);
    res.removeHeader('Content-Length');
    if (useBr) {
      res.setHeader('Content-Encoding', 'br');
      const brParams = { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 };
      if (rawCl > 0) brParams[zlib.constants.BROTLI_PARAM_SIZE_HINT] = rawCl;
      encoder = zlib.createBrotliCompress({ params: brParams });
    } else {
      res.setHeader('Content-Encoding', 'gzip');
      encoder = zlib.createGzip({ level: 5 });
    }

    encoder.on('data', (chunk) => {
      if (!res.destroyed) origWrite(chunk);
    });
    encoder.on('drain', () => {
      if (!res.destroyed) res.emit('drain');
    });
    encoder.on('end', () => {
      if (!res.writableEnded) origEnd();
    });
    encoder.on('error', () => {
      try { if (!res.writableEnded) origEnd(); } catch (_e) {}
    });
    res.on('close', () => {
      if (encoder && !encoder.destroyed) encoder.destroy();
    });
    return encoder;
  }

  res.writeHead = function (statusCode, statusMessage, headers) {
    res.statusCode = statusCode;
    const hdrObj = (typeof statusMessage === 'object' && statusMessage !== null)
      ? statusMessage
      : headers;
    if (hdrObj && typeof hdrObj === 'object') {
      for (const [k, v] of Object.entries(hdrObj)) {
        if (v !== undefined) res.setHeader(k, v);
      }
    }
    headersArgs = typeof statusMessage === 'string' ? statusMessage : undefined;
    initEncoder();
    return headersArgs !== undefined
      ? origWriteHead(res.statusCode, headersArgs)
      : origWriteHead(res.statusCode);
  };

  res.write = function (chunk, encoding, cb) {
    const enc = initEncoder();
    if (enc) {
      if (typeof encoding === 'function') return enc.write(chunk, encoding);
      return enc.write(chunk, encoding, cb);
    }
    return origWrite(chunk, encoding, cb);
  };

  res.end = function (chunk, encoding, cb) {
    const enc = initEncoder();
    if (enc) {
      if (typeof chunk === 'function') {
        enc.once('end', chunk);
        enc.end();
      } else if (typeof encoding === 'function') {
        if (chunk !== undefined && chunk !== null) enc.write(chunk);
        enc.once('end', encoding);
        enc.end();
      } else {
        if (chunk !== undefined && chunk !== null) enc.write(chunk, encoding);
        if (typeof cb === 'function') enc.once('end', cb);
        enc.end();
      }
      return res;
    }
    return origEnd(chunk, encoding, cb);
  };

  next();
}

// Lightweight CORS header for APK / WebView online status checks
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

app.use(httpCompression);

app.use('/vendor/three', express.static(threeDir, { maxAge: '1d' }));
app.use(express.static(assetsDir, {
  setHeaders(res, filePath) {
    if (/\.glb$/i.test(filePath)) {
      res.setHeader('Content-Type', 'model/gltf-binary');
      res.setHeader('Cache-Control', 'public, max-age=86400');
    } else if (/\.gltf$/i.test(filePath)) {
      res.setHeader('Content-Type', 'model/gltf+json');
      res.setHeader('Cache-Control', 'public, max-age=86400');
    } else if (/\.(png|jpg|jpeg|webp|ktx2|ico)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=604800');
    } else if (/\.(html|js|json|css)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-store, must-revalidate');
    }
  },
}));

// === Authoritative Multiplayer State (Room-Scoped + Interest Management + 20Hz Batcher) ===
const DEFAULT_ROOM = 'mundo-principal';
const MAX_PLAYERS_PER_ROOM = Math.max(2, Number(process.env.MAX_PLAYERS_PER_ROOM) || 24);
const MAX_PASSENGERS = 3;
const BATCH_INTERVAL_MS = 50;      // 20 Hz snapshot/delta tick
const MIN_UPDATE_INTERVAL_MS = 50; // ~20 Hz rate-limit/coalescing window per player
const MAX_MSG_PER_SEC = 48;        // Anti-flood ceiling for raw WS frames
const MAX_BUFFERED_BYTES = 65536;  // Skip volatile snapshots on slow mobile links
const INTEREST_RADIUS = 160;       // Proximity radius (meters) for player:batch deltas
const FX_RADIUS = 180;             // Slightly wider radius for gunfire audio/tracer FX
const MAX_COORD_ABS = 2500;
const MAX_Y_MIN = -120;
const MAX_Y_MAX = 400;
const MAX_SPEED_ABS = 90;
const MAX_SHOT_RANGE = 80;

const WEAPON_COOLDOWN_MS = {
  pistol: 260,
  shotgun: 680,
  smg: 95,
};

const WEAPON_DAMAGE = {
  pistol: 22,
  shotgun: 32,
  smg: 14,
};

const players = new Map(); // id -> entry
const rooms = new Map();   // roomName -> Map<id, entry>
let nextPlayerNum = 1;

function sanitizeText(str, maxLen) {
  return String(str || '')
    .replace(/[\r\n\t<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeRoom(raw) {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 24);
  return cleaned || DEFAULT_ROOM;
}

function finiteOr(v, fallback) {
  return (typeof v === 'number' && Number.isFinite(v)) ? v : fallback;
}

function isValidWeapon(v) {
  return v === 'pistol' || v === 'shotgun' || v === 'smg';
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

function getRoomMap(room) {
  let m = rooms.get(room);
  if (!m) {
    m = new Map();
    rooms.set(room, m);
  }
  return m;
}

function addEntryToRoom(entry) {
  players.set(entry.data.id, entry);
  getRoomMap(entry.room).set(entry.data.id, entry);
}

function removeEntryFromRoom(entry) {
  const id = entry.data.id;
  players.delete(id);
  const rm = rooms.get(entry.room);
  if (rm) {
    rm.delete(id);
    for (const other of rm.values()) {
      other.knownPeers.delete(id);
    }
    if (rm.size === 0) rooms.delete(entry.room);
  }
}

function playerPos(entry) {
  const d = entry.data;
  if (d.driving) return { x: d.vehX, z: d.vehZ };
  return { x: d.x, z: d.z };
}

function isRelevantPair(viewer, subject, radius) {
  const v = viewer.data;
  const s = subject.data;
  if (v.id === s.id) return false;
  // Always keep group crew and driver/passenger pairs synced regardless of distance
  if (v.groupId && s.groupId && v.groupId === s.groupId) return true;
  if (v.rideDriverId === s.id || s.rideDriverId === v.id) return true;
  const vp = playerPos(viewer);
  const sp = playerPos(subject);
  return Math.hypot(sp.x - vp.x, sp.z - vp.z) <= radius;
}

function sendRaw(ws, raw, checkBackpressure = false) {
  if (!ws || ws.readyState !== 1) return false;
  if (checkBackpressure && ws.bufferedAmount > MAX_BUFFERED_BYTES) return false;
  try {
    ws.send(raw);
    return true;
  } catch (_e) {
    return false;
  }
}

function sendJson(ws, payload, checkBackpressure = false) {
  if (!ws || ws.readyState !== 1) return false;
  if (checkBackpressure && ws.bufferedAmount > MAX_BUFFERED_BYTES) return false;
  try {
    ws.send(JSON.stringify(payload));
    return true;
  } catch (_e) {
    return false;
  }
}

function broadcastRoom(room, payload, excludeId = null, checkBackpressure = false) {
  const rm = rooms.get(room);
  if (!rm || rm.size === 0) return;
  const raw = JSON.stringify(payload);
  for (const [id, entry] of rm.entries()) {
    if (id === excludeId) continue;
    sendRaw(entry.ws, raw, checkBackpressure);
  }
}

function broadcastNearby(room, originEntry, radius, payload, excludeId = null, checkBackpressure = false) {
  const rm = rooms.get(room);
  if (!rm || rm.size === 0) return;
  const raw = JSON.stringify(payload);
  for (const [id, entry] of rm.entries()) {
    if (id === excludeId) continue;
    if (!isRelevantPair(entry, originEntry, radius)) continue;
    sendRaw(entry.ws, raw, checkBackpressure);
  }
}

function serializeRoomPlayers(room) {
  const rm = rooms.get(room);
  if (!rm) return [];
  const out = [];
  for (const entry of rm.values()) out.push(entry.data);
  return out;
}

function buildCompactDelta(entry, includeMeta) {
  const d = entry.data;
  const p = {
    id: d.id,
    x: round2(d.x),
    y: round2(d.y),
    z: round2(d.z),
    yaw: round3(d.yaw),
    speed: round2(d.speed),
    crouching: d.crouching ? 1 : 0,
    airborne: d.airborne ? 1 : 0,
    dead: d.dead ? 1 : 0,
    driving: d.driving ? 1 : 0,
  };
  if (d.weapon) p.weapon = d.weapon;
  if (d.driving) {
    p.vehX = round2(d.vehX);
    p.vehY = round2(d.vehY);
    p.vehZ = round2(d.vehZ);
    p.vehYaw = round3(d.vehYaw);
    p.vehSpeed = round2(d.vehSpeed);
    p.vehicleKind = d.vehicleKind;
    p.vehicleModel = d.vehicleModel;
    p.vehicleColor = d.vehicleColor;
  }
  if (includeMeta) {
    p.outfit = d.outfit;
    p.weapon = d.weapon;
    p.vehicleKind = d.vehicleKind;
    p.vehicleModel = d.vehicleModel;
    p.vehicleColor = d.vehicleColor;
  }
  return p;
}

function releasePassengersOf(driverEntry) {
  const driverId = driverEntry.data.id;
  const rm = rooms.get(driverEntry.room);
  if (!rm) return;
  for (const entry of rm.values()) {
    if (entry.data.rideDriverId === driverId) {
      entry.data.rideDriverId = null;
      entry.data.rideSeat = -1;
      broadcastRoom(driverEntry.room, {
        type: 'player:ride:state',
        playerId: entry.data.id,
        driverId: null,
        seat: -1,
      });
    }
  }
}

function getLanIps() {
  const ips = [];
  try {
    const nets = os.networkInterfaces();
    for (const ifaces of Object.values(nets)) {
      if (!Array.isArray(ifaces)) continue;
      for (const info of ifaces) {
        if (!info || info.family !== 'IPv4' || info.internal) continue;
        if (!ips.includes(info.address)) ips.push(info.address);
      }
    }
  } catch (_e) {}
  // Prefer typical Wi-Fi / Android Hotspot subnets first
  ips.sort((a, b) => {
    const rank = (ip) => (/^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
    return rank(a) - rank(b);
  });
  return ips;
}

app.get('/api/online', (req, res) => {
  const roomFilter = req.query.room ? sanitizeRoom(req.query.room) : DEFAULT_ROOM;
  const rm = rooms.get(roomFilter);
  res.json({
    online: req.query.room ? (rm ? rm.size : 0) : players.size,
    room: roomFilter,
    rooms: rooms.size,
    maxPlayersPerRoom: MAX_PLAYERS_PER_ROOM,
  });
});

app.get('/api/server-info', (req, res) => {
  const roomFilter = req.query.room ? sanitizeRoom(req.query.room) : DEFAULT_ROOM;
  const rm = rooms.get(roomFilter);
  const lanIps = getLanIps();
  res.json({
    online: req.query.room ? (rm ? rm.size : 0) : players.size,
    room: roomFilter,
    rooms: rooms.size,
    maxPlayersPerRoom: MAX_PLAYERS_PER_ROOM,
    port: PORT,
    lanIps,
    httpUrls: lanIps.map((ip) => `http://${ip}:${PORT}`),
    wsUrls: lanIps.map((ip) => `ws://${ip}:${PORT}/ws`),
  });
});

app.get('/', (_req, res) => {
  res.sendFile(path.join(assetsDir, 'index.html'));
});

app.use((req, res) => {
  // Always return a real 404 for API paths, vendor assets, or known asset file extensions
  if (
    req.path.startsWith('/vendor/') ||
    req.path.startsWith('/api/') ||
    ASSET_EXT_RE.test(req.path)
  ) {
    return res.status(404).type('text/plain').send('Not Found');
  }
  return res.sendFile(path.join(assetsDir, 'index.html'));
});

const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  path: '/ws',
  perMessageDeflate: false,
  maxPayload: 16384,
});

wss.on('connection', (ws, req) => {
  if (ws._socket && typeof ws._socket.setNoDelay === 'function') {
    try { ws._socket.setNoDelay(true); } catch (_e) {}
  }

  let room = DEFAULT_ROOM;
  try {
    const u = new URL(req.url || '/ws', 'http://localhost');
    room = sanitizeRoom(u.searchParams.get('room'));
  } catch (_e) {}

  // Enforce per-room player cap
  const existingRoom = rooms.get(room);
  if (existingRoom && existingRoom.size >= MAX_PLAYERS_PER_ROOM) {
    sendJson(ws, { type: 'system:notice', text: `Sala lotada (máx. ${MAX_PLAYERS_PER_ROOM} jogadores). Tente outra sala!` });
    try { ws.close(1013, 'Room full'); } catch (_e) {}
    return;
  }

  const num = nextPlayerNum++;
  const id = `p_${num}_${Math.random().toString(36).slice(2, 6)}`;
  const initialData = {
    id,
    name: `Piloto ${num}`,
    x: -1.5,
    y: 0,
    z: -7.5,
    yaw: Math.PI,
    speed: 0,
    crouching: false,
    airborne: false,
    punching: false,
    pushing: false,
    weapon: null,
    health: 100,
    dead: false,
    driving: false,
    vehicleKind: null,
    vehicleModel: null,
    vehicleColor: 0x5E1418,
    vehX: 0,
    vehY: 0,
    vehZ: -12,
    vehYaw: 0,
    vehSpeed: 0,
    outfit: { overall: 0x20354f, shirt: 0x5c646d, cap: 0x7c1c22 },
    rideDriverId: null,
    rideSeat: -1,
    groupId: null,
  };

  const entry = {
    ws,
    room,
    data: initialData,
    alive: true,
    dirty: false,
    metaDirty: false,
    pendingUpdate: null,
    knownPeers: new Set(),
    lastUpdateAt: 0,
    lastAttackAt: 0,
    lastShotAt: 0,
    lastChatAt: 0,
    msgWinStart: Date.now(),
    msgWinCount: 0,
  };
  addEntryToRoom(entry);

  // Initial sync to joining player (only nearby + group/ride peers would starve minimap if omitted,
  // so initial welcome includes room roster and subsequent ticks strictly filter by INTEREST_RADIUS)
  sendJson(ws, {
    type: 'welcome',
    id,
    name: initialData.name,
    room,
    maxPlayers: MAX_PLAYERS_PER_ROOM,
    t: Date.now(),
    players: serializeRoomPlayers(room),
  });

  // Notify everyone else in the same room
  broadcastRoom(room, { type: 'player:joined', player: initialData }, id);

  ws.on('pong', () => {
    entry.alive = true;
  });

  ws.on('message', (rawBuf) => {
    const now = Date.now();
    // Global per-socket flood guard
    if (now - entry.msgWinStart >= 1000) {
      entry.msgWinStart = now;
      entry.msgWinCount = 0;
    }
    entry.msgWinCount++;
    if (entry.msgWinCount > MAX_MSG_PER_SEC) return;

    let msg;
    try {
      msg = JSON.parse(rawBuf.toString());
    } catch (_e) {
      return;
    }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.type !== 'string') return;
    const d = entry.data;

    if (msg.type === 'net:ping') {
      sendJson(ws, { type: 'net:pong', c: finiteOr(msg.c, 0), s: now });
      return;
    }

    if (msg.type === 'player:update') {
      const hasCritical =
        (msg.outfit && typeof msg.outfit === 'object') ||
        (!!msg.driving !== d.driving) ||
        (!!msg.dead !== d.dead) ||
        ((isValidWeapon(msg.weapon) ? msg.weapon : null) !== d.weapon);

      // Coalesce rapid updates inside the 50 ms window so the newest pose flushes on the next tick
      if (!hasCritical && now - entry.lastUpdateAt < MIN_UPDATE_INTERVAL_MS) {
        entry.pendingUpdate = msg;
        return;
      }
      entry.pendingUpdate = null;
      applyCoalesced(entry, msg, now);
      return;
    }

    if (msg.type === 'player:rename') {
      if (typeof msg.name !== 'string') return;
      const clean = sanitizeText(msg.name, 16);
      if (clean) {
        d.name = clean;
        broadcastRoom(room, { type: 'player:renamed', id, name: clean });
      }
      return;
    }

    if (msg.type === 'player:respawn') {
      d.health = 100;
      d.dead = false;
      d.rideDriverId = null;
      d.rideSeat = -1;
      entry.dirty = true;
      entry.metaDirty = true;
      broadcastRoom(room, { type: 'player:health', id, health: 100, dead: false });
      return;
    }

    // === Carona (Ride as Passenger inside another player's car!) ===
    if (msg.type === 'player:ride:request') {
      if (typeof msg.driverId !== 'string') return;
      const driver = players.get(msg.driverId);
      if (!driver || driver.room !== room || driver.data.id === id || !driver.data.driving || driver.data.dead) return;
      if (driver.data.vehicleKind === 'bike') {
        sendJson(ws, { type: 'system:notice', text: 'Não cabe carona nessa bicicleta!' });
        return;
      }
      const rm = rooms.get(room);
      const taken = new Set();
      if (rm) {
        for (const other of rm.values()) {
          if (other.data.rideDriverId === driver.data.id) taken.add(other.data.rideSeat);
        }
      }
      const maxSeats = driver.data.vehicleKind === 'moto' ? 1 : MAX_PASSENGERS;
      let seat = -1;
      for (let s = 0; s < maxSeats; s++) {
        if (!taken.has(s)) { seat = s; break; }
      }
      if (seat < 0) {
        sendJson(ws, { type: 'system:notice', text: 'Carro lotado!' });
        return;
      }
      d.rideDriverId = driver.data.id;
      d.rideSeat = seat;
      d.driving = false;
      entry.dirty = true;
      entry.metaDirty = true;
      broadcastRoom(room, {
        type: 'player:ride:state',
        playerId: id,
        driverId: driver.data.id,
        seat,
      });
      broadcastRoom(room, {
        type: 'player:chat',
        id,
        name: d.name,
        text: `entrou na carona de ${driver.data.name}!`,
        system: true,
      });
      return;
    }

    if (msg.type === 'player:ride:leave') {
      if (d.rideDriverId) {
        d.rideDriverId = null;
        d.rideSeat = -1;
        entry.dirty = true;
        broadcastRoom(room, {
          type: 'player:ride:state',
          playerId: id,
          driverId: null,
          seat: -1,
        });
      }
      return;
    }

    // === Grupo (Walk & drive together as a crew!) ===
    if (msg.type === 'player:group:join') {
      if (typeof msg.targetId !== 'string') return;
      const target = players.get(msg.targetId);
      if (!target || target.room !== room || target.data.id === id) return;
      const gId = target.data.groupId || d.groupId || `grp_${target.data.id}`;
      target.data.groupId = gId;
      d.groupId = gId;
      entry.dirty = true;
      entry.metaDirty = true;
      target.dirty = true;
      target.metaDirty = true;
      broadcastRoom(room, { type: 'player:group:state', id: target.data.id, groupId: gId });
      broadcastRoom(room, { type: 'player:group:state', id, groupId: gId });
      broadcastRoom(room, {
        type: 'player:chat',
        id,
        name: d.name,
        text: `entrou no grupo com ${target.data.name}!`,
        system: true,
      });
      return;
    }

    if (msg.type === 'player:group:leave') {
      d.groupId = null;
      broadcastRoom(room, { type: 'player:group:state', id, groupId: null });
      return;
    }

    // === PvP Fighting (Punch, Push & Gunshots with per-weapon cooldowns!) ===
    if (msg.type === 'player:punch' || msg.type === 'player:push') {
      if (now - entry.lastAttackAt < 220) return;
      entry.lastAttackAt = now;
      const isPush = msg.type === 'player:push';
      broadcastNearby(room, entry, FX_RADIUS, {
        type: 'player:action',
        id,
        action: isPush ? 'push' : 'punch',
      }, id);
      if (typeof msg.targetId !== 'string') return;
      const target = players.get(msg.targetId);
      if (!target || target.room !== room || target.data.id === id || target.data.dead) return;
      const dist = Math.hypot(target.data.x - d.x, target.data.z - d.z);
      if (dist > 3.6) return;
      const dmg = isPush ? 8 : 16;
      target.data.health = Math.max(0, (target.data.health ?? 100) - dmg);
      if (target.data.health <= 0) target.data.dead = true;
      broadcastRoom(room, {
        type: 'player:damage',
        targetId: target.data.id,
        attackerId: id,
        attackerName: d.name,
        damage: dmg,
        health: target.data.health,
        dead: target.data.dead,
        kind: isPush ? 'push' : 'punch',
        dx: round2(target.data.x - d.x),
        dz: round2(target.data.z - d.z),
      });
      return;
    }

    if (msg.type === 'player:shoot') {
      const weapon = isValidWeapon(msg.weapon) ? msg.weapon : 'pistol';
      const cd = WEAPON_COOLDOWN_MS[weapon] || 260;
      if (now - entry.lastShotAt < cd) return;
      entry.lastShotAt = now;

      let x0 = clamp(finiteOr(msg.x0, d.x), -MAX_COORD_ABS, MAX_COORD_ABS);
      let y0 = clamp(finiteOr(msg.y0, d.y + 1.25), MAX_Y_MIN, MAX_Y_MAX);
      let z0 = clamp(finiteOr(msg.z0, d.z), -MAX_COORD_ABS, MAX_COORD_ABS);
      // Anchor suspiciously far shot origins to authoritative player position
      if (Math.hypot(x0 - d.x, z0 - d.z) > 6.5) {
        x0 = d.x;
        y0 = d.y + 1.25;
        z0 = d.z;
      }

      let x1 = clamp(finiteOr(msg.x1, x0), -MAX_COORD_ABS, MAX_COORD_ABS);
      const y1 = clamp(finiteOr(msg.y1, y0), MAX_Y_MIN, MAX_Y_MAX);
      let z1 = clamp(finiteOr(msg.z1, z0), -MAX_COORD_ABS, MAX_COORD_ABS);
      const shotDist = Math.hypot(x1 - x0, z1 - z0);
      if (shotDist > MAX_SHOT_RANGE) {
        const sc = MAX_SHOT_RANGE / shotDist;
        x1 = x0 + (x1 - x0) * sc;
        z1 = z0 + (z1 - z0) * sc;
      }

      broadcastNearby(room, entry, FX_RADIUS, {
        type: 'player:shot_fx',
        id,
        weapon,
        x0: round2(x0), y0: round2(y0), z0: round2(z0),
        x1: round2(x1), y1: round2(y1), z1: round2(z1),
      }, id, true);

      if (typeof msg.targetId === 'string' && msg.targetId) {
        const target = players.get(msg.targetId);
        if (target && target.room === room && target.data.id !== id && !target.data.dead) {
          const tp = playerPos(target);
          const dist = Math.hypot(tp.x - x0, tp.z - z0);
          if (dist < 42) {
            const baseDmg = WEAPON_DAMAGE[weapon] || 22;
            const dmg = target.data.driving && target.data.vehicleKind === 'car'
              ? Math.max(4, Math.round(baseDmg * 0.5))
              : baseDmg;
            target.data.health = Math.max(0, (target.data.health ?? 100) - dmg);
            if (target.data.health <= 0) target.data.dead = true;
            broadcastRoom(room, {
              type: 'player:damage',
              targetId: target.data.id,
              attackerId: id,
              attackerName: d.name,
              damage: dmg,
              health: target.data.health,
              dead: target.data.dead,
              kind: 'gun',
              weapon,
              dx: round2(x1 - x0),
              dz: round2(z1 - z0),
            });
          }
        }
      }
      return;
    }

    // === Short Multiplayer Chat / Quick Emotes ===
    if (msg.type === 'player:chat') {
      if (typeof msg.text !== 'string') return;
      if (now - entry.lastChatAt < 450) return;
      entry.lastChatAt = now;
      const text = sanitizeText(msg.text, 64);
      if (!text) return;
      broadcastRoom(room, {
        type: 'player:chat',
        id,
        name: d.name,
        text,
        system: false,
      });
    }
  });

  ws.on('close', () => {
    releasePassengersOf(entry);
    removeEntryFromRoom(entry);
    broadcastRoom(room, { type: 'player:left', id });
  });

  ws.on('error', () => {
    // Handled cleanly on close
  });
});

// === Fixed 20 Hz Room Snapshot Batcher with Proximity Interest Management ===
const batchTimer = setInterval(() => {
  if (rooms.size === 0) return;
  const now = Date.now();

  for (const [, rm] of rooms.entries()) {
    // Flush any coalesced pending updates whose 50 ms window has elapsed
    for (const entry of rm.values()) {
      if (entry.pendingUpdate && now - entry.lastUpdateAt >= MIN_UPDATE_INTERVAL_MS) {
        const pending = entry.pendingUpdate;
        entry.pendingUpdate = null;
        applyCoalesced(entry, pending, now);
      }
    }

    if (rm.size < 2) {
      for (const entry of rm.values()) {
        entry.dirty = false;
        entry.metaDirty = false;
      }
      continue;
    }

    // Build compact deltas once per dirty player (regular & meta variants)
    const dirtyEntries = [];
    for (const entry of rm.values()) {
      if (!entry.dirty) continue;
      dirtyEntries.push({
        entry,
        baseDelta: buildCompactDelta(entry, entry.metaDirty),
        metaDelta: entry.metaDirty ? null : buildCompactDelta(entry, true),
      });
      entry.dirty = false;
      entry.metaDirty = false;
    }
    if (dirtyEntries.length === 0) continue;

    // Send each recipient only players inside their interest radius (or group/ride crew)
    for (const viewer of rm.values()) {
      if (viewer.ws.readyState !== 1 || viewer.ws.bufferedAmount > MAX_BUFFERED_BYTES) continue;
      const out = [];
      for (let i = 0; i < dirtyEntries.length; i++) {
        const item = dirtyEntries[i];
        const subj = item.entry;
        if (subj.data.id === viewer.data.id) continue;
        if (!isRelevantPair(viewer, subj, INTEREST_RADIUS)) {
          viewer.knownPeers.delete(subj.data.id);
          continue;
        }
        const newlyEntered = !viewer.knownPeers.has(subj.data.id);
        viewer.knownPeers.add(subj.data.id);
        out.push(newlyEntered && item.metaDelta ? item.metaDelta : item.baseDelta);
      }
      if (out.length === 0) continue;
      sendRaw(viewer.ws, JSON.stringify({ type: 'player:batch', t: now, players: out }), true);
    }
  }
}, BATCH_INTERVAL_MS);

// Shared helper used by the batcher to flush coalesced pending updates cleanly
function applyCoalesced(entry, msg, now) {
  const d = entry.data;
  const nextWeapon = isValidWeapon(msg.weapon) ? msg.weapon : null;
  const nextDriving = typeof msg.driving === 'boolean' ? msg.driving : !!msg.driving;
  const nextDead = typeof msg.dead === 'boolean' ? msg.dead : !!msg.dead;
  const nextVehKind = typeof msg.vehicleKind === 'string' ? sanitizeText(msg.vehicleKind, 16) : null;
  const nextVehModel = typeof msg.vehicleModel === 'string' ? sanitizeText(msg.vehicleModel, 24) : null;
  const nextVehColor = (typeof msg.vehicleColor === 'number' && Number.isFinite(msg.vehicleColor))
    ? (msg.vehicleColor >>> 0) & 0xffffff
    : d.vehicleColor;

  let outfitChanged = false;
  let nextOutfit = d.outfit;
  if (msg.outfit && typeof msg.outfit === 'object') {
    const ov = (finiteOr(msg.outfit.overall, d.outfit.overall) >>> 0) & 0xffffff;
    const sh = (finiteOr(msg.outfit.shirt, d.outfit.shirt) >>> 0) & 0xffffff;
    const cp = (finiteOr(msg.outfit.cap, d.outfit.cap) >>> 0) & 0xffffff;
    if (ov !== d.outfit.overall || sh !== d.outfit.shirt || cp !== d.outfit.cap) {
      outfitChanged = true;
      nextOutfit = { overall: ov, shirt: sh, cap: cp };
    }
  }

  const criticalChange = outfitChanged
    || nextDriving !== d.driving
    || nextDead !== d.dead
    || nextWeapon !== d.weapon
    || nextVehKind !== d.vehicleKind
    || nextVehModel !== d.vehicleModel
    || nextVehColor !== d.vehicleColor;

  const wasDriving = d.driving;
  entry.lastUpdateAt = now;
  d.x = clamp(finiteOr(msg.x, d.x), -MAX_COORD_ABS, MAX_COORD_ABS);
  d.y = clamp(finiteOr(msg.y, d.y), MAX_Y_MIN, MAX_Y_MAX);
  d.z = clamp(finiteOr(msg.z, d.z), -MAX_COORD_ABS, MAX_COORD_ABS);
  d.yaw = finiteOr(msg.yaw, d.yaw);
  d.speed = clamp(finiteOr(msg.speed, 0), -MAX_SPEED_ABS, MAX_SPEED_ABS);
  d.crouching = !!msg.crouching;
  d.airborne = !!msg.airborne;
  d.weapon = nextWeapon;
  d.dead = nextDead;
  d.driving = nextDriving;
  d.vehicleKind = nextVehKind;
  d.vehicleModel = nextVehModel;
  d.vehicleColor = nextVehColor;
  d.vehX = clamp(finiteOr(msg.vehX, d.x), -MAX_COORD_ABS, MAX_COORD_ABS);
  d.vehY = clamp(finiteOr(msg.vehY, d.y), MAX_Y_MIN, MAX_Y_MAX);
  d.vehZ = clamp(finiteOr(msg.vehZ, d.z), -MAX_COORD_ABS, MAX_COORD_ABS);
  d.vehYaw = finiteOr(msg.vehYaw, d.yaw);
  d.vehSpeed = clamp(finiteOr(msg.vehSpeed, 0), -MAX_SPEED_ABS, MAX_SPEED_ABS);
  d.outfit = nextOutfit;

  if (wasDriving && !d.driving) {
    releasePassengersOf(entry);
  }

  entry.dirty = true;
  if (criticalChange) entry.metaDirty = true;
}

// Keep connections clean with 15s heartbeat
const heartbeat = setInterval(() => {
  for (const [id, entry] of players.entries()) {
    if (!entry.alive) {
      releasePassengersOf(entry);
      removeEntryFromRoom(entry);
      try { entry.ws.terminate(); } catch (_e) {}
      broadcastRoom(entry.room, { type: 'player:left', id });
      continue;
    }
    entry.alive = false;
    try { entry.ws.ping(); } catch (_e) {}
  }
}, 15000);

wss.on('close', () => {
  clearInterval(heartbeat);
  clearInterval(batchTimer);
});

server.listen(PORT, HOST, () => {
  const lanIps = getLanIps();
  console.log(`Oficina do Uno (HTTP + WS Multiplayer) listening on http://${HOST}:${PORT}`);
  console.log(`  Local: http://127.0.0.1:${PORT}`);
  for (const ip of lanIps) {
    console.log(`  Wi-Fi/LAN: http://${ip}:${PORT}  (WS: ws://${ip}:${PORT}/ws)`);
  }
});
