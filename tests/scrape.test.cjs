const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../scrape.js'), 'utf8');
const context = { module: { exports: {} }, URL, console, setTimeout, Date };
vm.runInNewContext(source, context);
const { createScraper } = context.module.exports;
const BASE = 'https://www.auslan.org.au';

function fixture({ failWord = false, missingVideo = false, missingSecondVideo = false,
                   sourceValue = '/dictionary/video/123.mp4' } = {}) {
    let clock = 0;
    const starts = [];
    const saved = new Map();
    const word = 'apple';
    const firstURL = `${BASE}/dictionary/words/apple-1.html`;
    const pages = {
        search: {
            querySelectorAll: selector => selector.includes('/dictionary/words/')
                ? [{ textContent: word, getAttribute: () => '/dictionary/words/apple-1.html' }] : [],
        },
        sign: {
            querySelector: selector => {
                if (selector === '#signvideo source') return missingVideo ? null : { getAttribute: () => sourceValue };
                if (selector === '#keywords') return { textContent: 'Keywords: apple, fruit' };
                return null;
            },
            querySelectorAll: selector => selector.includes('button') ? [{}, {}] : [],
        },
    };
    const scraper = createScraper({
        fetchImpl: async url => {
            starts.push({ url, at: clock });
            if (url === firstURL && failWord) return { ok: false, status: 404 };
            return { ok: true, text: async () => url.includes('/search/') ? 'search'
                : missingSecondVideo && url.endsWith('-2.html') ? 'sign2' : 'sign' };
        },
        parseHTML: key => key === 'sign2' ? {
            ...pages.sign,
            querySelector: selector => selector === '#signvideo source' ? null : pages.sign.querySelector(selector),
        } : pages[key],
        now: () => clock,
        wait: async ms => { clock += ms; },
        storage: {
            get: async key => saved.get(key),
            set: async (key, value) => saved.set(key, value),
            clear: async () => saved.clear(),
        },
        log: () => {},
    });
    return { scraper, starts, saved, firstURL };
}

test('discovers an object of words and fetches all signs sequentially with throttling', async () => {
    const { scraper, starts } = fixture();
    const { signs, failures } = await scraper.run({ letters: 'A' });
    assert.equal(signs.apple.length, 2);
    assert.equal(signs.apple[0].video, `${BASE}/dictionary/video/123.mp4`);
    assert.equal(signs.apple[0].region, 'Australia Wide');
    assert.deepEqual(Object.keys(failures), []);
    assert.equal(starts.length, 3);
    assert.ok(starts[1].url.endsWith('apple-1.html'));
    assert.ok(starts[2].url.endsWith('apple-2.html'));
    for (let i = 1; i < starts.length; i++) assert.ok(starts[i].at - starts[i - 1].at >= 1000);
});

test('resume reuses checkpoints without refetching completed words', async () => {
    const { scraper, starts } = fixture();
    await scraper.run({ letters: 'A' });
    const count = starts.length;
    const { signs } = await scraper.run({ letters: 'A' });
    assert.equal(starts.length, count);
    assert.equal(signs.apple.length, 2);
});

test('records missing words without caching corrupt signs', async () => {
    const { scraper, saved } = fixture({ failWord: true });
    const { signs, failures } = await scraper.run({ letters: 'A' });
    assert.equal(Object.keys(signs).length, 0);
    assert.ok(failures.apple);
    assert.equal(saved.has('sign:apple'), false);
});

test('a missing second video preserves both metadata and its playable sibling', async () => {
    const { scraper, saved } = fixture({ missingSecondVideo: true });
    const { signs, failures } = await scraper.run({ letters: 'A' });
    assert.equal(signs.apple.length, 2);
    assert.equal(signs.apple[0].video, `${BASE}/dictionary/video/123.mp4`);
    assert.equal(signs.apple[1].video, '');
    assert.equal(signs.apple[1].keywords[0], 'apple');
    assert.equal(Object.keys(failures).length, 0);
    assert.equal(saved.get('sign:apple').length, 2);
});

test('empty and missing source attributes never resolve to /null or the word page', async () => {
    for (const options of [{ missingVideo: true }, { sourceValue: '' }, { sourceValue: null }]) {
        const { scraper } = fixture(options);
        const { signs } = await scraper.run({ letters: 'A' });
        assert.ok(signs.apple.every(sign => sign.video === ''));
    }
});

test('retries transient HTTP errors but stops after the configured limit', async () => {
    let attempts = 0;
    let clock = 0;
    const scraper = createScraper({
        fetchImpl: async () => { attempts++; return { ok: false, status: 503 }; },
        wait: async ms => { clock += ms; }, now: () => clock,
        retries: 2,
    });
    await assert.rejects(scraper.requestPage(`${BASE}/broken`), /HTTP 503/);
    assert.equal(attempts, 3);
});

test('aborting stops the run and retains completed word checkpoints', async () => {
    const { scraper, saved } = fixture();
    await scraper.run({ letters: 'A' });
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(scraper.run({ letters: 'A', signal: controller.signal }), /abort/i);
    assert.equal(saved.get('sign:apple').length, 2);
});

test('legacy scraper stays identical to the canonical browser snippet', () => {
    assert.equal(fs.readFileSync(path.join(__dirname, '../auslan/scrape.js'), 'utf8'), source);
});
