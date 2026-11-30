import { regionLabel, videosForSign } from './sign-utils.mjs';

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

function playVideo(url) {
    video.pause();
    if (url) {
        video.src = url;
        video.hidden = false;
        videoStatus.textContent = '';
    } else {
        video.removeAttribute('src');
        video.hidden = true;
        videoStatus.textContent = 'No video is available for this sign. You can still read its definition or visit the source.';
    }
    video.load();
}

function showSign(index) {
    const sign = currentSigns[index];
    if (!sign) return;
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

function toggle({ detail: { word, signs } }) {
    currentSigns = signs;
    title.textContent = word;
    signChoice.replaceChildren(...signs.map((sign, i) => new Option(
        `Sign ${i + 1} of ${signs.length} — ${regionLabel(sign.region)}`, String(i)
    )));
    signChoice.value = '0';
    showSign(0);
    drawer.open = true;
}

signChoice.addEventListener('change', () => showSign(Number(signChoice.value)));
videoChoice.addEventListener('change', () => playVideo(videoChoice.value));
video.addEventListener('error', () => {
    videoStatus.textContent = 'This video could not be loaded. Try another video or visit the source.';
});
drawer.addEventListener('closed', () => playVideo());
document.getElementById('close-details').addEventListener('click', () => { drawer.open = false; });
for (const bank of document.getElementsByTagName('sign-bank')) bank.addEventListener('toggle', toggle);
document.getElementById('search').addEventListener('input', e => {
    for (const bank of document.getElementsByTagName('sign-bank')) bank.search = e.target.value;
});
addEventListener('load', () => document.body.classList.remove('unresolved'));
