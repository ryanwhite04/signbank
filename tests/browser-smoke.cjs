const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const baseURL = process.env.SIGNBANK_URL || 'http://127.0.0.1:8765';

(async () => {
    const browser = await chromium.launch({ headless: true,
        ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
    try {
        const page = await browser.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        // Exercise the local app without downloading external videos during tests.
        await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
        await page.goto(baseURL);
        await page.locator('#results').filter({ hasText: '8,105' }).waitFor();
        assert.equal(await page.getByRole('button', {name: /\d+ signs?$/}).count(), 100);
        await page.getByRole('button', {name: /Show more words/}).click();
        assert.equal(await page.getByRole('button', {name: /\d+ signs?$/}).count(), 200);
        await page.locator('#search').fill('  HELLO  ');
        await page.getByRole('button', { name: 'hello 5 signs', exact: true }).click();
        await page.locator('#sign-choice').waitFor({state: 'visible'});
        assert.equal(await page.locator('#sign-choice option').count(), 5);
        await page.selectOption('#sign-choice', '1');
        assert.match(await page.locator('#video').getAttribute('src'), /60660_1\.mp4$/);
        assert.match(await page.locator('#definitions').innerText(), /especially by men/);
        assert.match(await page.locator('#source').getAttribute('href'), /hello-2\.html$/);
        await page.getByRole('button', {name: 'Close details'}).click();
        await page.locator('#close-details').waitFor({state: 'hidden'});
        await page.locator('#sign-choice').waitFor({state: 'hidden'});
        await page.waitForFunction(() => !document.getElementById('video').hasAttribute('src'));
        await page.locator('#search').fill('zzzz-no-matches-zzzz');
        await page.getByText('No matching words. Try another spelling, keyword, or region.').waitFor();
        await page.locator('#search').fill('farewell');
        await page.getByRole('button', {name: 'hello 5 signs', exact: true}).waitFor();
        await page.selectOption('#region', 'WA');
        await page.getByRole('button', {name: 'hello 5 signs', exact: true}).waitFor();
        const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../auslan/signs.json'), 'utf8'));
        const [missingWord, missingSigns] = Object.entries(data).find(([, signs]) => signs.some(sign => !sign.video));
        await page.selectOption('#region', '');
        await page.locator('#search').fill(missingWord);
        await page.getByRole('button', {name: `${missingWord} ${missingSigns.length} ${missingSigns.length === 1 ? 'sign' : 'signs'}`, exact: true}).click();
        await page.selectOption('#sign-choice', String(missingSigns.findIndex(sign => !sign.video)));
        await page.locator('#video-status').filter({hasText: 'No video is available'}).waitFor();
        await page.getByRole('button', {name: 'Close details'}).click();
        await page.locator('#close-details').waitFor({state: 'hidden'});
        await page.waitForFunction(() => !document.getElementById('video').hasAttribute('src'));
        await page.waitForFunction(() => !document.querySelector('[slot="appContent"]').inert);
        await page.setViewportSize({width: 375, height: 812});
        await page.locator('#search').fill('hello');
        await page.getByRole('button', {name: 'hello 5 signs', exact: true}).click();
        await page.locator('#sign-choice').waitFor({state: 'visible'});
        const bounds = await page.locator('.drawer-content').boundingBox();
        assert.ok(bounds.width <= 375, `Drawer width ${bounds.width} exceeds mobile viewport`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(errors, []);
        await page.close();
        const retry = await browser.newPage();
        let failures = 1;
        await retry.route('**/auslan/signs.json', route => failures-- > 0 ? route.fulfill({status: 503, body: 'Unavailable'}) : route.continue());
        await retry.goto(baseURL);
        await retry.getByRole('button', {name: 'Try again'}).click();
        await retry.locator('#results').filter({hasText: '8,105'}).waitFor();
        console.log('Browser smoke passed: paging, normalized/keyword search, region filtering, all signs, definitions, missing videos, mobile layout and retry.');
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
