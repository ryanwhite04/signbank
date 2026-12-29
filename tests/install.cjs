const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.SIGNBANK_URL || 'http://127.0.0.1:8793/';
(async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({viewport: {width: 320, height: 680}});
        page.setDefaultTimeout(16000);
        await page.goto(base);
        await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
        const session = await page.context().newCDPSession(page);
        const {installabilityErrors} = await session.send('Page.getInstallabilityErrors');
        assert.deepEqual(installabilityErrors, []);
        assert.ok(await page.evaluate(() => {
            document.querySelector('#install').hidden = false;
            return document.documentElement.scrollWidth <= innerWidth;
        }));
        const play = async () => {
            await page.locator('#search').fill('mouse');
            await page.getByRole('button', {name: /^mouse \d+ signs?$/i}).click();
            await page.waitForFunction(() => document.querySelector('video').readyState >= 2);
            assert.match(await page.locator('video').getAttribute('src'), /13930_1.mp4$/);
        };
        await play();
        await page.context().setOffline(true);
        await page.reload();
        await play();
        assert.deepEqual(await page.evaluate(async () => {
            const r = await fetch('/clips/13930_1.mp4', {headers: {Range: 'bytes=20-39'}});
            return [r.status, (await r.arrayBuffer()).byteLength];
        }), [206, 20]);
        console.log('Install checks, offline search, playback and byte ranges passed.');
    } finally {
        await browser.close();
    }
})().catch(error => {console.error(error); process.exitCode = 1;});
