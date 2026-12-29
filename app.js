import { regionLabel, videosForSign } from './sign-utils.mjs';

import { playbackURL } from './recordings.mjs';

const drawer = document.getElementById('drawer');
const title = document.getElementById('title');
const subtitle = document.getElementById('subtitle');
const video = document.getElementById('video');
const definitions = document.getElementById('definitions');
const signChoice = document.getElementById('sign-choice');
const videoChoice = document.getElementById('video-choice');
const videoStatus = document.getElementById('video-status');
const source = document.getElementById('source');
let currentSigns = [];
let opener = null;
let drawerReady = false;
let closeRequested = false;

function closeDetails() {
    closeRequested = true;
    // Material ignores close requests during its opening animation.
    if (drawerReady) drawer.open = false;
}

drawer.addEventListener('MDCDrawer:opened', () => {
    drawerReady = true;
    if (closeRequested) drawer.open = false;
    else signChoice.focus();
});
drawer.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
        event.preventDefault();
        closeDetails();
    }
});

function playVideo(url) {
    video.pause();
    if (url) {
        video.src = playbackURL(url);
        video.hidden = false;
        videoStatus.textContent = '';
    } else {
        video.removeAttribute('src');
        video.hidden = true;
        videoStatus.textContent = 'No video is available for this sign. You can still read its definition or visit the source.';
    }
    video.load();
    document.querySelector('#controls').hidden = !url;
    video.playbackRate = Number(speed.value);
}

function showSign(index) {
    const sign = currentSigns[index];
    if (!sign) return;
    save.textContent = saved.has(sign.url) ? 'Remove saved sign' : 'Save sign';
    notice.textContent = '';
    subtitle.textContent = regionLabel(sign.region);
    document.getElementById('keywords').textContent = (sign.keywords || []).join(', ');
    definitions.replaceChildren();
    for (const [heading, entries] of Object.entries(sign.definition || {})) {
        if (!entries.length) continue;
        const section = document.createElement('section');
        const h = document.createElement('h3');
        h.textContent = heading;
        const list = document.createElement('ul');
        for (const entry of entries) {
            const item = document.createElement('li');
            item.textContent = entry.replace(/^\d+\.\s*/, '');
            list.append(item);
        }
        section.append(h, list);
        definitions.append(section);
    }
    let safeSource = false;
    try { safeSource = ['https:', 'http:'].includes(new URL(sign.url).protocol); } catch {}
    source.hidden = !safeSource;
    if (safeSource) source.href = sign.url;
    else source.removeAttribute('href');
    const videos = videosForSign(sign);
    videoChoice.replaceChildren(...videos.map((url, i) => new Option(`Video ${i + 1}`, url)));
    document.getElementById('video-choice-label').hidden = videos.length < 2;
    playVideo(videos[0]);
}

function toggle(event) {
    const { word, signs } = event.detail;
    opener = event.target.shadowRoot?.activeElement || event.target;
    currentSigns = signs;
    title.textContent = word;
    signChoice.replaceChildren(...signs.map((sign, i) => new Option(
        `Sign ${i + 1} of ${signs.length} — ${regionLabel(sign.region)}`, String(i)
    )));
    signChoice.value = '0';
    showSign(0);
    drawerReady = false;
    closeRequested = false;
    drawer.open = true;
}

signChoice.addEventListener('change', () => showSign(Number(signChoice.value)));
videoChoice.addEventListener('change', () => playVideo(videoChoice.value));
video.addEventListener('error', () => {
    videoStatus.textContent = 'Recording unavailable. Try another video, or check again when Signbank is reachable.';
});
drawer.addEventListener('MDCDrawer:closed', () => { drawerReady = false; playVideo(); opener?.focus(); });
document.getElementById('close-details').addEventListener('click', closeDetails);
for (const bank of document.getElementsByTagName('sign-bank')) bank.addEventListener('toggle', toggle);
const bank = document.querySelector('sign-bank');
const byId = id => document.getElementById(id);
const search = byId('search');
const region = byId('region');
const speed = byId('speed');
const save = byId('save');
const notice = byId('notice');
const savedView = byId('saved');
let saved = new Set();
try {
    saved = new Set(JSON.parse(localStorage.getItem('hand.saved') || '[]'));
} catch {}
byId('count').textContent = saved.size;

speed.onchange = () => video.playbackRate = Number(speed.value);
byId('replay').onclick = () => {
    video.currentTime = 0;
    video.play().catch(() => videoStatus.textContent = 'Unable to play this recording. Try the source link below.');
};
save.onclick = () => {
    const id = currentSigns[Number(signChoice.value)].url;
    if (saved.has(id)) saved.delete(id);
    else saved.add(id);
    save.textContent = saved.has(id) ? 'Remove saved sign' : 'Save sign';
    byId('count').textContent = saved.size;
    if (bank.saved) bank.saved = new Set(saved);
    try {
        localStorage.setItem('hand.saved', JSON.stringify([...saved]));
        notice.textContent = saved.has(id) ? 'Saved in this browser.' : 'Removed from saved signs.';
    } catch { notice.textContent = 'Storage unavailable. Changes last until you reload.'; }
};

function browse(letter = '') {
    bank.letter = letter;
    bank.search = search.value;
    bank.region = region.value;
    byId('region-help').hidden = !region.value;
    for (const button of byId('alphabet').children) {
        button.setAttribute('aria-pressed', button.value === letter);
    }
    byId('heading').textContent = bank.saved ? 'Saved signs' : search.value.trim() ? 'Search results' :
        letter ? 'Words starting with ' + letter.toUpperCase() : 'All words';
}
for (const label of ['All', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']) {
    const button = document.createElement('button');
    button.textContent = label;
    button.value = label === 'All' ? '' : label.toLowerCase();
    button.onclick = () => { search.value = ''; browse(button.value); };
    byId('alphabet').append(button);
}
savedView.onclick = () => {
    bank.saved = bank.saved ? null : new Set(saved);
    savedView.setAttribute('aria-pressed', Boolean(bank.saved));
    search.value = '';
    region.value = '';
    byId('suggestions').hidden = Boolean(bank.saved);
    browse();
};
search.oninput = () => browse();
region.onchange = () => browse(bank.letter);
for (const button of document.querySelectorAll('#suggestions button')) {
    button.onclick = () => { search.value = button.textContent; browse(); search.focus(); };
}
bank.addEventListener('results', ({ detail }) => {
    byId('results').textContent = detail.loading ? 'Loading…' : detail.error ? 'Dictionary unavailable' :
        detail.count.toLocaleString('en-AU') + (detail.count === 1 ? ' word' : ' words');
});
browse();
