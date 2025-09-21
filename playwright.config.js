/** @type {import('@playwright/test').PlaywrightTestConfig} */
module.exports = {
  timeout: 30_000,
  use: {
    headless: true,
    viewport: { width: 1280, height: 800 },
    actionTimeout: 5000,
    ignoreHTTPSErrors: true,
  },
  testDir: 'e2e',
  webServer: {
  command: 'node server.js',
  port: 3000,
  // When debugging locally it's convenient to attach to an already-running
  // server instead of making Playwright start it. Set to true for headed
  // runs or when you run your own `npm start` separately.
  reuseExistingServer: true,
  timeout: 20000,
  }
};
