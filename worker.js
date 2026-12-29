// The production build fingerprints the dictionary and app together.
const shell = 'hand-shell-REVISION';
const clips = 'hand-recordings-v1';
const files = [
    'index.html', 'index.css', 'app.js', 'index.js', 'install.js', 'sign-utils.mjs',
    'modules.bundle.js', 'recordings.mjs', 'auslan/signs.json', 'hand.webmanifest',
    'hand.svg', 'hand-180.png', 'hand-192.png', 'hand-512.png'
].map(file => new URL(file, self.registration.scope).href);

self.addEventListener('install', event => event.waitUntil((async () => {
    const cache = await caches.open(shell);
    await cache.addAll(files.map(url => new Request(url, {cache: 'reload'})));
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
    for (const name of await caches.keys()) {
        if (name.startsWith('hand-shell-') && name !== shell) await caches.delete(name);
    }
    await self.clients.claim();
})()));

async function recording(request) {
    // Cache a complete MP4, then serve the byte ranges native players request.
    const cache = await caches.open(clips);
    let response = await cache.match(request.url);
    if (!response) {
        response = await fetch(request.url);
        if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('video/mp4')) return response;
        try { await cache.put(request.url, response.clone()); } catch { /* Storage may be full. */ }
    }
    const range = request.headers.get('range');
    if (!range) return response;
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) return response;
    const blob = await response.blob();
    const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1;
    if (start > end) return new Response(null, {status: 416, headers: {'Content-Range': 'bytes */' + blob.size}});
    return new Response(blob.slice(start, end + 1), {status: 206, headers: {
        'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes',
        'Content-Length': String(end - start + 1),
        'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size
    }});
}

self.addEventListener('fetch', event => {
    const request = event.request;
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== self.location.origin) return;
    if (/^\/clips\/\d+(?:_\d+)?\.mp4$/.test(url.pathname) && !url.search) {
        event.respondWith(recording(request).catch(() => fetch(request)));
        return;
    }
    if (url.pathname === '/') url.pathname = '/index.html';
    url.search = '';
    if (files.includes(url.href)) event.respondWith(caches.open(shell)
        .then(cache => cache.match(url.href)).then(hit => hit || fetch(request)));
});
