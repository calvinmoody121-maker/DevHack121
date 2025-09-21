const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');
const cors = require('cors');
const dbModule = require('./db');

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = dbModule.init();

// rate limiter: prefer Redis-backed limiter if REDIS_URL is set, fallback to in-memory
let rl;
if (process.env.NODE_ENV === 'test') {
  // in tests use a no-op rate limiter to avoid timers / external clients
  rl = { consume: () => Promise.resolve() };
} else {
  const { RateLimiterRedis, RateLimiterMemory } = require('rate-limiter-flexible');
  if (process.env.REDIS_URL) {
    const IORedis = require('ioredis');
    const client = new IORedis(process.env.REDIS_URL);
    rl = new RateLimiterRedis({ storeClient: client, points: 100, duration: 10 });
  } else {
    rl = new RateLimiterMemory({ points: 100, duration: 10 });
  }
}

function rateLimit(req, res, next) {
  const key = req.ip || req.connection.remoteAddress || 'ip';
  rl.consume(key, 1)
    .then(() => next())
    .catch(() => res.status(429).json({ error: 'rate limit' }));
}

app.use(rateLimit);

function validId(id) { return typeof id === 'string' && id.length > 0 && id.length <= 64; }

// create a new user/profile
app.post('/api/users', (req, res) => {
  const { id, name, age, bio, avatar } = req.body;
  if (!validId(id) || !name) return res.status(400).json({ error: 'invalid payload' });
  try {
    db.prepare('INSERT INTO profiles (id,name,age,bio,avatar) VALUES (?,?,?,?,?)').run(id, name, age||0, bio||'', avatar||'');
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'could not create user', detail: err.message });
  }
});

app.get('/api/profiles', (req, res) => {
  const rows = db.prepare('SELECT id,name,age,bio,avatar FROM profiles').all();
  res.json(rows || []);
});

// items endpoint with pagination: /api/items?page=1&limit=50
app.get('/api/items', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page||'1'));
  const limit = Math.min(200, parseInt(req.query.limit||'50'));
  const offset = (page-1)*limit;
  const rows = db.prepare('SELECT id,title,brand,price,image,tags,material,category,storeUrl,description FROM items LIMIT ? OFFSET ?').all(limit, offset) || [];
  res.json({ page, limit, items: rows });
});

// Simple recommendations: rank items by tag overlap with hearted items by this user
const recCache = new Map(); // key: userId, value: {ts, data}
const REC_TTL = 1000 * 60 * 5; // 5 minutes

// in-memory buffer for view events to reduce DB write churn
const viewBuffer = [];
const VIEW_FLUSH_INTERVAL = 5000; // ms
const VIEW_BUFFER_MAX = 1000;
let redisClient = null;
const useRedisForViews = !!process.env.REDIS_URL && process.env.NODE_ENV !== 'test';
if (useRedisForViews) {
  const IORedis = require('ioredis');
  redisClient = new IORedis(process.env.REDIS_URL);
}

async function flushViewBuffer() {
  try {
    const toFlush = [];
    if (redisClient) {
      for (let i=0;i<VIEW_BUFFER_MAX;i++) {
        const v = await redisClient.rpop('views_queue');
        if (!v) break;
        try { toFlush.push(JSON.parse(v)); } catch(e){}
      }
    }
    if (viewBuffer.length > 0) {
      toFlush.push(...viewBuffer.splice(0, viewBuffer.length));
    }
    if (toFlush.length === 0) return;
    const insert = db.prepare('INSERT INTO actions (fromId,toId,action,ts,meta) VALUES (?,?,?,?,?)');
    const txn = db.transaction((rows)=>{ for(const r of rows) insert.run(r.fromId, r.toId, 'view', r.ts, JSON.stringify({ durationMs: r.durationMs })) });
    try { txn(toFlush); } catch(e){ console.error('flushViewBuffer error', e); }
  } catch (e) { console.error('flushViewBuffer outer error', e); }
}
let viewFlushIntervalId = null;
let serverInstance = null;

app.start = (port) => {
  // start flushing interval
  if (!viewFlushIntervalId) viewFlushIntervalId = setInterval(flushViewBuffer, VIEW_FLUSH_INTERVAL);
  // start express server if requested; return a Promise that resolves when listening
  if (typeof port !== 'undefined') {
    return new Promise((resolve, reject) => {
      serverInstance = app.listen(port, () => {
        const addr = serverInstance.address();
        const used = addr && addr.port ? addr.port : port;
        if (process.env.NODE_ENV !== 'test') console.log(`Server listening on port ${used}`);
        resolve(serverInstance);
      });
      serverInstance.on('error', reject);
    });
  }
  return Promise.resolve(serverInstance);
};

app.stop = async () => {
  // stop the periodic flush
  try {
    if (viewFlushIntervalId) { clearInterval(viewFlushIntervalId); viewFlushIntervalId = null; }
  } catch (e) {}

  // flush any pending views to DB
  try { await flushViewBuffer(); } catch (e) { console.error('error flushing view buffer during stop', e); }

  // close HTTP server if running and wait for it to fully close
  try {
    if (serverInstance) {
      await new Promise((resolve, reject) => {
        serverInstance.close((err) => {
          serverInstance = null;
          if (err) return reject(err);
          resolve();
        });
      });
    }
  } catch (e) { console.error('error closing server', e); }

  // close redis client if present
  try {
    if (redisClient && typeof redisClient.quit === 'function') {
      await redisClient.quit().catch(()=>{});
      redisClient = null;
    }
  } catch (e) { console.error('error quitting redis client', e); }

  // close DB
  try { db.close(); } catch (e) { console.error('error closing db', e); }
};

// backward-compatible teardown
app._teardown = async () => { try { await app.stop(); } catch(e){} };

// test helper: allow tests to trigger an immediate flush of buffered views
app._flushViews = async () => { try { await flushViewBuffer(); } catch(e){ console.error('test flush error', e); } };

app.get('/api/recommendations/:id', (req, res) => {
  const userId = req.params.id;
  const now = Date.now();
  const cached = recCache.get(userId);
  if (cached && now - cached.ts < REC_TTL) return res.json(cached.data);

  // get hearted item ids
  const hearts = db.prepare('SELECT toId FROM actions WHERE fromId=? AND action=?').all(userId, 'heart') || [];
  const heartIds = hearts.map(h => h.toId);

  // already acted items (liked/disliked/hearted) - exclude
  const actedRows = db.prepare('SELECT toId FROM actions WHERE fromId=?').all(userId) || [];
  const actedSet = new Set(actedRows.map(r=>r.toId));

  let items = [];
    if (heartIds.length === 0) {
    items = db.prepare('SELECT id,title,brand,price,image,tags,material,category,storeUrl,description FROM items LIMIT 200').all();
  } else {
    // compute document frequency (DF) for tags across all items
    const allItems = db.prepare('SELECT id,tags FROM items').all() || [];
    const df = {};
    let docsWithTag = 0;
    for (const it of allItems) {
      if (!it.tags) continue;
      const seen = new Set();
      for (const t of it.tags.split(',')) { const tt = t.trim(); if (!seen.has(tt)) { df[tt] = (df[tt]||0)+1; seen.add(tt); docsWithTag++; } }
    }

    // compute TF for user's hearted items (term frequency of tags)
    const stmt = db.prepare(`SELECT tags FROM items WHERE id IN (${heartIds.map(()=>'?').join(',')})`);
    const tagRows = stmt.all(...heartIds);
    const tf = {};
    for (const r of tagRows) {
      if (!r || !r.tags) continue;
      for (const t of r.tags.split(',')) { tf[t.trim()] = (tf[t.trim()]||0)+1 }
    }

    // also consider user's long views: actions with action='view' and meta contains duration
    const viewRows = db.prepare("SELECT toId, meta FROM actions WHERE fromId=? AND action='view'").all(userId) || [];
    for (const vr of viewRows) {
      try {
        const meta = vr.meta ? JSON.parse(vr.meta) : null;
        const duration = meta && meta.durationMs ? Math.max(0, Number(meta.durationMs)) : 0;
        if (duration > 500) { // consider views >0.5s but weight smoothly
          const item = db.prepare('SELECT tags FROM items WHERE id=?').get(vr.toId);
          if (item && item.tags) {
            // smoother weight: sqrt(durationMs) scaled down
            const weightBoost = Math.sqrt(duration) / 1000.0; // e.g., 2000ms -> ~1.41
            for (const t of item.tags.split(',')) { tf[t.trim()] = (tf[t.trim()]||0) + weightBoost; }
          }
        }
      } catch(e){}
    }

    // compute TF-IDF weight for each tag for the user
    const weights = {};
    const N = Math.max(1, allItems.length);
    for (const [tag, count] of Object.entries(tf)) {
      const idf = Math.log(1 + (N / (1 + (df[tag]||0))));
      weights[tag] = count * idf;
    }

    // score items by overlap with weights
  const full = db.prepare('SELECT id,title,brand,price,image,tags,material,category,storeUrl,description FROM items').all() || [];
    const scored = full.map(it => {
      let score = 0;
      if (it.tags) {
        for (const t of it.tags.split(',')) { score += (weights[t.trim()]||0); }
      }
      return { item: it, score };
    });
    scored.sort((a,b)=>b.score - a.score);
    items = scored.map(s=>s.item).slice(0,500);
  }

  // filter out acted items and return top 100
  const filtered = items.filter(it => !actedSet.has(it.id)).slice(0,100);
  recCache.set(userId, { ts: now, data: filtered });
  res.json(filtered);
});

app.post('/api/actions', (req, res) => {
  const { fromId, toId, action } = req.body; // action: like|pass
  if (!fromId || !toId || !action) return res.status(400).json({ error: 'missing fields' });
  // validate action
  const allowed = ['like', 'dislike', 'heart'];
  if (!allowed.includes(action)) return res.status(400).json({ error: 'invalid action' });

  const insert = db.prepare('INSERT INTO actions (fromId,toId,action,ts) VALUES (?,?,?,?)');
  insert.run(fromId, toId, action, Date.now());
  // invalidate recommendations cache for this user
  try { recCache.delete(fromId); } catch(e){}

  // detect match
  const fromLiked = db.prepare("SELECT 1 FROM actions WHERE fromId=? AND toId=? AND action='like' LIMIT 1").get(fromId, toId);
  const toLiked = db.prepare("SELECT 1 FROM actions WHERE fromId=? AND toId=? AND action='like' LIMIT 1").get(toId, fromId);
  let isMatch = false;
  if (fromLiked && toLiked) {
    // ensure match record
    const exists = db.prepare('SELECT 1 FROM matches WHERE (a=? AND b=?) OR (a=? AND b=?) LIMIT 1').get(fromId, toId, toId, fromId);
    if (!exists) {
      db.prepare('INSERT INTO matches (a,b,ts) VALUES (?,?,?)').run(fromId, toId, Date.now());
      isMatch = true;
    }
  }

  res.json({ ok: true, match: isMatch });
});

// record a view event with optional duration metadata
app.post('/api/view', (req, res) => {
  const { fromId, toId, durationMs } = req.body;
  if (!fromId || !toId) return res.status(400).json({ error: 'missing fields' });
  // buffer the view event to reduce immediate DB writes
  try { enqueueView({ fromId, toId, durationMs: durationMs || 0, ts: Date.now() }); } catch(e) { viewBuffer.push({ fromId, toId, durationMs: durationMs || 0, ts: Date.now() }); }
  try { recCache.delete(fromId); } catch(e){}
  res.json({ ok: true });
});

function enqueueView(evt) {
  if (redisClient) {
    try { redisClient.lpush('views_queue', JSON.stringify(evt)); } catch(e) { /* ignore */ }
    return;
  }
  if (viewBuffer.length >= VIEW_BUFFER_MAX) viewBuffer.shift();
  viewBuffer.push(evt);
}

// history: return all actions for a user (views, likes, hearts, etc.) with item details
app.get('/api/history/:id', (req, res) => {
  const id = req.params.id;
  const rows = db.prepare('SELECT id,toId,action,ts,meta FROM actions WHERE fromId=? ORDER BY ts DESC').all(id) || [];
  // parse meta JSON into objects and expose durationMs as number when present
  const parsed = rows.map(r => {
    let meta = null;
    try { meta = r.meta ? JSON.parse(r.meta) : null } catch(e) { meta = r.meta }
  const out = { id: r.id, toId: r.toId, action: r.action, ts: r.ts, meta };
  if (meta && typeof meta.durationMs !== 'undefined') out.durationMs = Number(meta.durationMs);
  return out;
  });
  const itemIds = [...new Set(parsed.map(r=>r.toId))].filter(Boolean);
  let items = [];
  if (itemIds.length) {
    const stmt = db.prepare(`SELECT id,title,brand,price,image,tags,material,category,storeUrl,description FROM items WHERE id IN (${itemIds.map(()=>'?').join(',')})`);
    items = stmt.all(...itemIds);
  }
  res.json({ actions: parsed, items });
});

// all items (gallery)
app.get('/api/all-items', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page||'1'));
  const limit = Math.min(500, parseInt(req.query.limit||'100'));
  const offset = (page-1)*limit;
  const rows = db.prepare('SELECT id,title,brand,price,image,tags,material,category,storeUrl,description FROM items LIMIT ? OFFSET ?').all(limit, offset) || [];
  res.json({ page, limit, items: rows });
});

// favorites: return profiles the user marked with 'heart'
app.get('/api/favorites/:id', (req, res) => {
  const id = req.params.id;
  const rows = db.prepare('SELECT toId FROM actions WHERE fromId=? AND action=?').all(id, 'heart') || [];
  const ids = rows.map(r => r.toId);
  if (ids.length === 0) return res.json([]);
  const stmt = db.prepare(`SELECT id,title,brand,price,image,tags,material,category,storeUrl,description FROM items WHERE id IN (${ids.map(()=>'?').join(',')})`);
  const items = stmt.all(...ids);
  res.json(items);
});

app.get('/api/matches/:id', (req, res) => {
  const id = req.params.id;
  const rows = db.prepare('SELECT a,b,ts FROM matches WHERE a=? OR b=?').all(id, id) || [];
  const mapped = rows.map(m => ({ with: m.a === id ? m.b : m.a, ts: m.ts }));
  res.json(mapped);
});

// return matched profiles details for a user
app.get('/api/matches-details/:id', (req, res) => {
  const id = req.params.id;
  const rows = db.prepare('SELECT a,b FROM matches WHERE a=? OR b=?').all(id, id) || [];
  const ids = rows.map(m => (m.a === id ? m.b : m.a));
  if (ids.length === 0) return res.json([]);
  const stmt = db.prepare(`SELECT id,name,age,bio,avatar FROM profiles WHERE id IN (${ids.map(()=>'?').join(',')})`);
  const profiles = stmt.all(...ids);
  res.json(profiles);
});

// messages
app.post('/api/messages', (req, res) => {
  const { fromId, toId, text } = req.body;
  if (!validId(fromId) || !validId(toId) || typeof text !== 'string' || text.length === 0) return res.status(400).json({ error: 'invalid payload' });
  db.prepare('INSERT INTO messages (fromId,toId,text,ts) VALUES (?,?,?,?)').run(fromId, toId, text, Date.now());
  res.json({ ok: true });
});

app.get('/api/messages/:a/:b', (req, res) => {
  const { a, b } = req.params;
  if (!validId(a) || !validId(b)) return res.status(400).json({ error: 'invalid ids' });
  const rows = db.prepare('SELECT fromId,toId,text,ts FROM messages WHERE (fromId=? AND toId=?) OR (fromId=? AND toId=?) ORDER BY ts ASC').all(a, b, b, a);
  res.json(rows);
});

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
}

module.exports = app;
