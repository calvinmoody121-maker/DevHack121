const { test, expect } = require('@playwright/test');

test('heart item and see it in favorites and recommendations', async ({ page }) => {
  // try navigating; if we land on about:blank, retry a few times
  for (let i=0;i<5;i++){
    await page.goto('http://localhost:3000/');
    await page.waitForLoadState('domcontentloaded');
    const url = page.url();
    if (!url.startsWith('about:blank')) break;
    console.log('Navigation landed on about:blank, retrying...');
    await page.waitForTimeout(500);
  }
  await page.waitForLoadState('networkidle');
  // ensure user select exists
  await expect(page.locator('#userSelect')).toHaveCount(1);
  // pick first user
  const me = await page.$eval('#userSelect', s => s.value);

  // wait for item to appear
  await page.waitForSelector('#avatar');
  // heart the current item via heart button
  await page.click('#heart');

  // open matches tab and click Favorites
  await page.click('#tabMatches');
  await page.click('text=Favorites');
  // wait for favorites to load
  await page.waitForSelector('#matchesList button');
  const favText = await page.innerText('#matchesList');
  expect(favText.length).toBeGreaterThan(0);

  // click Recommendations and ensure items show
  await page.click('text=Recommendations');
  await page.waitForTimeout(500);
  const recs = await page.$$eval('#matchesList button', btns => btns.map(b=>b.textContent));
  expect(recs.length).toBeGreaterThan(0);
});
