import http from 'node:http';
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

// Lightweight CORS header for APK / WebView online status checks
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

app.use('/vendor/three', express.static(threeDir, { maxAge: '1d' }));
app.use(express.static(assetsDir, {
  setHeaders(res, filePath) {
    if (/\.glb$/i.test(filePath)) {
      res.setHeader('Content-Type', 'model/gltf-binary');
      res.setHeader('Cache-Control', 'public, max-age=86400');
    } else if (/\.(html|js|json|css)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-store, must-revalidate');
    }
  },
}));

// === Authoritative Multiplayer State (Shared Online World) ===
const players = new Map(); // id -> { ws, data, lastAttackAt, lastChatAt }
let nextPlayerNum = 1;
const MAX_PASSENGERS = 3;

function sanitizeText(str, maxLen) {
  return String(str || '')
    .replace(/[\r\n\t<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function finiteOr(v, fallback) {
  return (typeof v === 'number' && Number.isFinite(v)) ? v : fallback;
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    try { ws.send(JSON.stringify(payload)); } catch (_e) {}
  }
}

function broadcast(payload, excludeId = null) {
  const raw = JSON.stringify(payload);
  for (const [id, entry] of players.entries()) {
    if (id === excludeId) continue;
    if (entry.ws.readyState === 1) {
      try { entry.ws.send(raw); } catch (_e) {}
    }
  }
}

function serializeAllPlayers() {
  const out = [];
  for (const entry of players.values()) out.push(entry.data);
  return out;
}

function releasePassengersOf(driverId) {
  for (const entry of players.values()) {
    if (entry.data.rideDriverId === driverId) {
      entry.data.rideDriverId = null;
      entry.data.rideSeat = -1;
      broadcast({
        type: 'player:ride:state',
        playerId: entry.data.id,
        driverId: null,
        seat: -1,
      });
    }
  }
}

app.get('/api/online', (_req, res) => {
  res.json({
    online: players.size,
    room: 'mundo-principal',
  });
});

app.get('/', (_req, res) => {
  res.sendFile(path.join(assetsDir, 'index.html'));
});

app.use((req, res) => {
  if (req.path.startsWith('/vendor/')) return res.status(404).end();
  return res.sendFile(path.join(assetsDir, 'index.html'));
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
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
    data: initialData,
    alive: true,
    lastAttackAt: 0,
    lastChatAt: 0,
  };
  players.set(id, entry);

  // Initial sync to joining player
  sendJson(ws, {
    type: 'welcome',
    id,
    name: initialData.name,
    players: serializeAllPlayers(),
  });

  // Notify everyone else
  broadcast({ type: 'player:joined', player: initialData }, id);

  ws.on('pong', () => {
    entry.alive = true;
  });

  ws.on('message', (rawBuf) => {
    let msg;
    try {
      msg = JSON.parse(String(rawBuf));
    } catch (_e) {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;
    const d = entry.data;
    const now = Date.now();

    if (msg.type === 'player:update') {
      const wasDriving = d.driving;
      d.x = finiteOr(msg.x, d.x);
      d.y = finiteOr(msg.y, d.y);
      d.z = finiteOr(msg.z, d.z);
      d.yaw = finiteOr(msg.yaw, d.yaw);
      d.speed = finiteOr(msg.speed, 0);
      d.crouching = !!msg.crouching;
      d.airborne = !!msg.airborne;
      d.weapon = (msg.weapon === 'pistol' || msg.weapon === 'shotgun' || msg.weapon === 'smg') ? msg.weapon : null;
      d.dead = !!msg.dead;
      d.driving = !!msg.driving;
      d.vehicleKind = typeof msg.vehicleKind === 'string' ? msg.vehicleKind.slice(0, 16) : null;
      d.vehicleModel = typeof msg.vehicleModel === 'string' ? msg.vehicleModel.slice(0, 24) : null;
      if (typeof msg.vehicleColor === 'number' && Number.isFinite(msg.vehicleColor)) d.vehicleColor = msg.vehicleColor;
      d.vehX = finiteOr(msg.vehX, d.x);
      d.vehY = finiteOr(msg.vehY, d.y);
      d.vehZ = finiteOr(msg.vehZ, d.z);
      d.vehYaw = finiteOr(msg.vehYaw, d.yaw);
      d.vehSpeed = finiteOr(msg.vehSpeed, 0);
      if (msg.outfit && typeof msg.outfit === 'object') {
        d.outfit = {
          overall: finiteOr(msg.outfit.overall, d.outfit.overall),
          shirt: finiteOr(msg.outfit.shirt, d.outfit.shirt),
          cap: finiteOr(msg.outfit.cap, d.outfit.cap),
        };
      }
      if (wasDriving && !d.driving) {
        releasePassengersOf(id);
      }
      broadcast({ type: 'player:state', player: d }, id);
      return;
    }

    if (msg.type === 'player:rename') {
      const clean = sanitizeText(msg.name, 16);
      if (clean) {
        d.name = clean;
        broadcast({ type: 'player:renamed', id, name: clean });
      }
      return;
    }

    if (msg.type === 'player:respawn') {
      d.health = 100;
      d.dead = false;
      d.rideDriverId = null;
      d.rideSeat = -1;
      broadcast({ type: 'player:health', id, health: 100, dead: false });
      return;
    }

    // === Carona (Ride as Passenger inside another player's car!) ===
    if (msg.type === 'player:ride:request') {
      const driver = players.get(msg.driverId);
      if (!driver || driver.data.id === id || !driver.data.driving || driver.data.dead) return;
      if (driver.data.vehicleKind === 'bike') {
        sendJson(ws, { type: 'system:notice', text: 'Não cabe carona nessa bicicleta!' });
        return;
      }
      // Find first free seat (0 = front-right, 1 = rear-left, 2 = rear-right)
      const taken = new Set();
      for (const other of players.values()) {
        if (other.data.rideDriverId === driver.data.id) taken.add(other.data.rideSeat);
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
      broadcast({
        type: 'player:ride:state',
        playerId: id,
        driverId: driver.data.id,
        seat,
      });
      broadcast({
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
        broadcast({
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
      const target = players.get(msg.targetId);
      if (!target || target.data.id === id) return;
      const gId = target.data.groupId || d.groupId || `grp_${target.data.id}`;
      target.data.groupId = gId;
      d.groupId = gId;
      broadcast({ type: 'player:group:state', id: target.data.id, groupId: gId });
      broadcast({ type: 'player:group:state', id, groupId: gId });
      broadcast({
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
      broadcast({ type: 'player:group:state', id, groupId: null });
      return;
    }

    // === PvP Fighting (Punch, Push & Gunshots!) ===
    if (msg.type === 'player:punch' || msg.type === 'player:push') {
      if (now - entry.lastAttackAt < 220) return;
      entry.lastAttackAt = now;
      const isPush = msg.type === 'player:push';
      broadcast({
        type: 'player:action',
        id,
        action: isPush ? 'push' : 'punch',
      }, id);
      const target = players.get(msg.targetId);
      if (!target || target.data.id === id || target.data.dead) return;
      const dist = Math.hypot(target.data.x - d.x, target.data.z - d.z);
      if (dist > 3.6) return;
      const dmg = isPush ? 8 : 16;
      target.data.health = Math.max(0, (target.data.health ?? 100) - dmg);
      if (target.data.health <= 0) target.data.dead = true;
      broadcast({
        type: 'player:damage',
        targetId: target.data.id,
        attackerId: id,
        attackerName: d.name,
        damage: dmg,
        health: target.data.health,
        dead: target.data.dead,
        kind: isPush ? 'push' : 'punch',
        dx: target.data.x - d.x,
        dz: target.data.z - d.z,
      });
      return;
    }

    if (msg.type === 'player:shoot') {
      if (now - entry.lastAttackAt < 80) return;
      entry.lastAttackAt = now;
      const weapon = (msg.weapon === 'pistol' || msg.weapon === 'shotgun' || msg.weapon === 'smg') ? msg.weapon : 'pistol';
      const x0 = finiteOr(msg.x0, d.x);
      const y0 = finiteOr(msg.y0, d.y + 1.25);
      const z0 = finiteOr(msg.z0, d.z);
      const x1 = finiteOr(msg.x1, x0);
      const y1 = finiteOr(msg.y1, y0);
      const z1 = finiteOr(msg.z1, z0);
      broadcast({
        type: 'player:shot_fx',
        id,
        weapon,
        x0, y0, z0, x1, y1, z1,
      }, id);

      if (msg.targetId) {
        const target = players.get(msg.targetId);
        if (target && target.data.id !== id && !target.data.dead) {
          const dist = Math.hypot(target.data.x - x0, target.data.z - z0);
          if (dist < 42) {
            const baseDmg = weapon === 'shotgun' ? 32 : weapon === 'smg' ? 14 : 22;
            const dmg = target.data.driving && target.data.vehicleKind === 'car'
              ? Math.max(4, Math.round(baseDmg * 0.5))
              : baseDmg;
            target.data.health = Math.max(0, (target.data.health ?? 100) - dmg);
            if (target.data.health <= 0) target.data.dead = true;
            broadcast({
              type: 'player:damage',
              targetId: target.data.id,
              attackerId: id,
              attackerName: d.name,
              damage: dmg,
              health: target.data.health,
              dead: target.data.dead,
              kind: 'gun',
              weapon,
              dx: x1 - x0,
              dz: z1 - z0,
            });
          }
        }
      }
      return;
    }

    // === Short Multiplayer Chat / Quick Emotes ===
    if (msg.type === 'player:chat') {
      if (now - entry.lastChatAt < 450) return;
      entry.lastChatAt = now;
      const text = sanitizeText(msg.text, 64);
      if (!text) return;
      broadcast({
        type: 'player:chat',
        id,
        name: d.name,
        text,
        system: false,
      });
    }
  });

  ws.on('close', () => {
    releasePassengersOf(id);
    players.delete(id);
    broadcast({ type: 'player:left', id });
  });

  ws.on('error', () => {
    // Handled cleanly on close
  });
});

// Keep connections clean with 15s heartbeat
const heartbeat = setInterval(() => {
  for (const [id, entry] of players.entries()) {
    if (!entry.alive) {
      releasePassengersOf(id);
      players.delete(id);
      try { entry.ws.terminate(); } catch (_e) {}
      broadcast({ type: 'player:left', id });
      continue;
    }
    entry.alive = false;
    try { entry.ws.ping(); } catch (_e) {}
  }
}, 15000);

wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, HOST, () => {
  console.log(`Oficina do Uno (HTTP + WS Multiplayer) listening on http://${HOST}:${PORT}`);
});
