const app = require('../server');

let server;
const USER = 'rec-user-1';

beforeAll(async () => { server = await app.start(0); });
afterAll(async () => { try { await app.stop(); } catch(e){} });

test('hearting an item affects recommendations and excludes hearted items', async () => {
  const addr = server.address();
  const base = `http://127.0.0.1:${addr.port}`;

  // get initial recommendations
  const r1 = await fetch(`${base}/api/recommendations/${USER}`);
  expect(r1.status).toBe(200);
  const recs1 = await r1.json();
  expect(Array.isArray(recs1)).toBe(true);
  if (recs1.length === 0) return; // nothing to assert

  const firstId = recs1[0].id;

  // heart the top item
  const hr = await fetch(`${base}/api/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fromId: USER, toId: firstId, action: 'heart' }) });
  expect(hr.status).toBe(200);

  // get recommendations again
  const r2 = await fetch(`${base}/api/recommendations/${USER}`);
  expect(r2.status).toBe(200);
  const recs2 = await r2.json();
  // ensure the hearted id is not present
  const found = recs2.find(i => i.id === firstId);
  expect(found).toBeUndefined();
});
