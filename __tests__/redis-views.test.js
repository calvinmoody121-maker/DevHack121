// Mock ioredis to simulate LPUSH/RPOP behavior for views_queue
jest.mock('ioredis');
const IORedis = require('ioredis');
const app = require('../server');
const dbModule = require('../db');

// simple in-memory list to simulate Redis list
let redisList = [];

beforeAll(async () => {
  // mock implementation
  IORedis.mockImplementation(() => {
    return {
      lpush: (key, val) => { redisList.unshift(val); return Promise.resolve(1); },
      rpop: (key) => { const v = redisList.pop(); return Promise.resolve(v || null); },
      quit: () => { redisList = []; return Promise.resolve(); }
    };
  });
  // start server
  await app.start(0);
});

afterAll(async () => {
  try { await app.stop(); } catch(e){}
});

test('enqueueView uses redis when REDIS_URL set', async () => {
  // simulate env
  process.env.REDIS_URL = 'redis://localhost:6379';
  // create a view via POST
  const server = await app.start();
  const addr = server.address();
  const port = addr.port;
  const base = `http://127.0.0.1:${port}`;

  const res = await fetch(`${base}/api/view`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fromId: 'u1', toId: 'i1', durationMs: 500 }) });
  expect(res.status).toBe(200);

  // force flush
  await app._flushViews();

  // ensure history shows the view
  const h = await fetch(`${base}/api/history/u1`);
  const data = await h.json();
  expect(Array.isArray(data.actions)).toBe(true);
  const found = data.actions.find(a => a.action === 'view' && a.toId === 'i1');
  expect(found).toBeDefined();
});
