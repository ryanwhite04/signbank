// Paste into the browser console on https://www.auslan.org.au/.
// Then: await signbankScraper.run({ letters: "AB" });
// Resume with the same command; export with signbankScraper.export().
// The legacy copy in auslan/scrape.js is kept identical.
(function (root) {
    "use strict";
    const BASE = "https://www.auslan.org.au";
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    function checkpointStore() {
        let connection;
        async function db() {
            if (!connection) connection = new Promise((resolve, reject) => {
                const request = root.indexedDB.open("signbank-scrape", 1);
                request.onupgradeneeded = () => request.result.createObjectStore("checkpoints");
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
            return connection;
        }
        async function operation(mode, action) {
            const database = await db();
            return new Promise((resolve, reject) => {
                const transaction = database.transaction("checkpoints", mode);
                const request = action(transaction.objectStore("checkpoints"));
                transaction.oncomplete = () => resolve(request.result);
                transaction.onerror = () => reject(transaction.error);
                transaction.onabort = () => reject(transaction.error || new Error("Checkpoint aborted"));
            });
        }
        return {
            get: key => operation("readonly", store => store.get(key)),
            set: (key, value) => operation("readwrite", store => store.put(value, key)),
            clear: () => operation("readwrite", store => store.clear()),
        };
    }

    function createScraper({
        fetchImpl = (...args) => root.fetch(...args),
        parseHTML = text => new root.DOMParser().parseFromString(text, "text/html"),
        wait = sleep, now = Date.now, storage = checkpointStore(),
        interval = 1000, retries = 2, log = message => console.log(message),
    } = {}) {
        if (interval < 1000) throw new Error("Use an interval of at least 1000 ms");
        let lastStarted = -Infinity;
        let running = false;
        async function requestPage(url, signal) {
            for (let attempt = 0; ; attempt++) {
                signal?.throwIfAborted();
                await wait(Math.max(0, lastStarted + interval - now()));
                signal?.throwIfAborted();
                lastStarted = now();
                try {
                    const response = await fetchImpl(url, { signal });
                    if (!response.ok) {
                        const error = new Error(`HTTP ${response.status}: ${url}`);
                        error.permanent = response.status < 500 && response.status !== 429;
                        throw error;
                    }
                    return { page: parseHTML(await response.text()), url };
                } catch (error) {
                    if (signal?.aborted || error.permanent || attempt >= retries) throw error;
                    await wait(interval * 2 ** attempt);
                }
            }
        }
        async function wordsForLetter(letter, signal) {
            const words = {};
            const pending = [`${BASE}/dictionary/search/?query=${encodeURIComponent(letter)}&page=1`];
            const visited = new Set();
            while (pending.length) {
                const url = pending.shift();
                if (visited.has(url)) continue;
                if (visited.size >= 1000) throw new Error(`Too many search pages for ${letter}`);
                visited.add(url);
                const { page } = await requestPage(url, signal);
                for (const link of page.querySelectorAll('a[href^="/dictionary/words/"]')) {
                    const word = link.textContent.trim();
                    if (word) words[word] = new URL(link.getAttribute("href"), BASE).href;
                }
                for (const link of page.querySelectorAll('a[href*="page="]')) {
                    const next = new URL(link.getAttribute("href"), url);
                    if (next.origin === BASE && next.pathname === "/dictionary/search/"
                        && next.searchParams.get("query") === letter && !visited.has(next.href)) {
                        pending.push(next.href);
                    }
                }
            }
            return words;
        }
        async function signsForWord(word, firstURL, signal) {
            const signs = [];
            let length = 1;
            for (let index = 1; index <= length; index++) {
                const url = index === 1 ? firstURL : firstURL.replace(/-\d+\.html$/, `-${index}.html`);
                const { page } = await requestPage(url, signal);
                length = Math.max(length, page.querySelectorAll('#signinfo .btn-group:last-child [type="button"]').length);
                if (length > 100) throw new Error(`Too many signs for ${word}`);
                const source = page.querySelector("#signvideo source");
                const panels = [...page.querySelectorAll(".definition-panel")];
                const keywordNode = page.querySelector("#keywords");
                if (!keywordNode && !panels.length && !page.querySelector("#signinfo")) {
                    throw new Error(`No sign metadata for ${word}: ${url}`);
                }
                function mediaURL(value) {
                    if (!value?.trim()) return "";
                    try {
                        const media = new URL(value, url);
                        return ["http:", "https:"].includes(media.protocol) ? media.href : "";
                    } catch { return ""; }
                }
                // Some real sign pages have metadata but no playable primary video.
                // Retain those records so a missing sign never discards its siblings.
                const video = mediaURL(source?.getAttribute("src"));
                const definition = {};
                for (const panel of panels) {
                    const title = panel.querySelector(".panel-title")?.textContent.trim();
                    if (title) definition[title] = [...panel.querySelectorAll(".definition-entry")]
                        .map(item => item.textContent.trim());
                }
                const keywords = keywordNode?.textContent
                    .replace(/^\s*Keywords:\s*/i, "").split(",").map(value => value.trim()).filter(Boolean) || [word];
                const region = page.querySelector("#states img:last-child")?.getAttribute("src");
                signs.push({
                    url, video,
                    variants: [...new Set([...page.querySelectorAll("source")]
                        .map(item => mediaURL(item.getAttribute("src"))))].filter(value => value && value !== video),
                    keywords, definition,
                    region: region ? new URL(region, url).href : "Australia Wide",
                });
            }
            return signs;
        }
        async function run({ letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ", resume = true, signal } = {}) {
            if (running) throw new Error("A scrape is already running");
            if (!/^[a-z]+$/i.test(letters)) throw new Error("letters must contain A-Z only");
            running = true;
            try {
                if (!resume) await storage.clear();
                const failures = {};
                const result = {};
                for (const letter of [...new Set(letters.toUpperCase())]) {
                    let words = await storage.get(`words:${letter}`);
                    if (!words) {
                        words = await wordsForLetter(letter, signal);
                        await storage.set(`words:${letter}`, words);
                    }
                    const entries = Object.entries(words);
                    for (let index = 0; index < entries.length; index++) {
                        signal?.throwIfAborted();
                        const [word, url] = entries[index];
                        const saved = await storage.get(`sign:${word}`);
                        if (saved) { result[word] = saved; continue; }
                        let signs;
                        try {
                            signs = await signsForWord(word, url, signal);
                        } catch (error) {
                            if (signal?.aborted) throw error;
                            failures[word] = error.message;
                            log(`Failed ${word}: ${error.message}`);
                            continue;
                        }
                        // Stop if checkpoint saving fails, rather than crawl without recovery.
                        await storage.set(`sign:${word}`, signs);
                        result[word] = signs;
                        log(`${letter}: ${index + 1}/${entries.length} ${word} (${signs.length} signs)`);
                    }
                }
                await storage.set("failures", failures);
                log(`Finished: ${Object.keys(result).length} words; ${Object.keys(failures).length} failures. Export with signbankScraper.export().`);
                return { signs: result, failures };
            } finally {
                running = false;
            }
        }
        async function exportSigns({ letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ", filename = "signs.json" } = {}) {
            if (!/^[a-z]+$/i.test(letters)) throw new Error("letters must contain A-Z only");
            const signs = {};
            for (const letter of [...new Set(letters.toUpperCase())]) {
                const words = await storage.get(`words:${letter}`) || {};
                for (const word of Object.keys(words)) {
                    const saved = await storage.get(`sign:${word}`);
                    if (saved) signs[word] = saved;
                }
            }
            const href = URL.createObjectURL(new Blob([JSON.stringify(signs, null, 2)], { type: "application/json" }));
            const link = root.document.createElement("a");
            link.href = href;
            link.download = filename;
            link.click();
            setTimeout(() => URL.revokeObjectURL(href), 1000);
            return signs;
        }
        return { run, export: exportSigns, requestPage };
    }
    if (typeof module !== "undefined" && module.exports) module.exports = { createScraper };
    else root.signbankScraper = createScraper();
})(globalThis);
