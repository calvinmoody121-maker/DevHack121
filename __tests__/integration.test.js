const fetch = global.fetch;
const app = require('../server');

let server;

beforeAll(async () => {
  server = await app.start(0);
});

afterAll(async () => {
  try { await app.stop(); } catch(e){}
});

test('integration: GET /api/items', async () => {
  if (!server) throw new Error('server not started');
  const addr = server.address();
  if (!addr) throw new Error('server has no address');
  const port = addr.port;
  const res = await fetch(`http://127.0.0.1:${port}/api/items`);
  expect(res.status).toBe(200);
  const data = await res.json();
  expect(data).toHaveProperty('items');
});
