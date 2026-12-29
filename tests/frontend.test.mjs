import test from 'node:test';
import assert from 'node:assert/strict';
import { regionLabel, videosForSign } from '../sign-utils.mjs';

test('human-readable region labels preserve unknown source regions', () => {
    assert.equal(regionLabel('AustraliaWide'), 'Australia wide');
    assert.equal(regionLabel('NSW'), 'New South Wales');
    assert.equal(regionLabel('https://example.org/WA_distribution.png'), 'Western Australia');
    assert.equal(regionLabel('New region'), 'New region');
    assert.equal(regionLabel(), 'Region not specified');
});

test('each sign keeps its own primary and source-provided alternate videos', () => {
    assert.deepEqual(videosForSign({ video: 'https://example.org/a.mp4', variants: [
        'https://example.org/a.mp4', 'https://example.org/b.mp4', '', 'javascript:alert(1)',
    ] }), ['https://example.org/a.mp4', 'https://example.org/b.mp4']);
    assert.deepEqual(videosForSign({ video: '', variants: [] }), []);
});

import { normalizeSearch, searchableEntries, filterEntries } from '../sign-utils.mjs';

const entries = searchableEntries({
    Hello: [{ keywords: ['hi'], region: 'AustraliaWide' }],
    'high five': [{ keywords: ['greeting'], region: 'NSW' }],
    Wave: [{ keywords: ['hello', 'good bye'], region: 'WA' }],
    'other sign': [{ keywords: ['hi'], region: 'QLD' }, { keywords: ['different meaning'], region: 'WA' }],
});

test('search normalizes case, whitespace and unicode; matches words and keywords', () => {
    assert.equal(normalizeSearch('  ＨＥＬＬＯ  '), 'hello');
    assert.deepEqual(filterEntries(entries, ' HELLO ').map(e => e.word), ['Hello', 'Wave']);
    assert.deepEqual(filterEntries(entries, 'GOOD   bye').map(e => e.word), ['Wave']);
    assert.equal(filterEntries(entries, 'unfindable').length, 0);
});

test('region filtering retains nationwide signs without inferring other regional labels', () => {
    assert.deepEqual(filterEntries(entries, '', 'NSW').map(e => e.word), ['Hello', 'high five']);
    assert.deepEqual(filterEntries(entries, 'hi', 'WA').map(e => e.word), ['Hello']);
    assert.equal(filterEntries(entries, '', 'WA').find(e => e.word === 'other sign').signs.length, 1);
});

test('freshly scraped map URLs and saved region codes behave identically', () => {
    assert.equal(regionLabel('https://www.auslan.org.au/static/img/maps/Auslan/AustraliaWide-traditional.1c3fd2ba0f52.png'), 'Australia wide');
    assert.equal(regionLabel('https://example.org/NSW-traditional.abc.png'), 'New South Wales');
    const refreshed = searchableEntries({ example: [{ keywords: [], region: 'https://example.org/NSW-traditional.abc.png' }] });
    assert.equal(filterEntries(refreshed, '', 'NSW').length, 1);
    assert.equal(filterEntries(refreshed, '', 'WA').length, 0);
});

import { playbackURL, recordings } from '../recordings.mjs';
test('Hand matches complete source URLs and never guesses by basename', () => {
    const source = 'https://media.auslan.org.au/mp4video/13/13930_1.mp4';
    assert.equal(playbackURL(source), 'clips/13930_1.mp4');
    const other = source.replace('/13/', '/99/');
    assert.equal(playbackURL(other), other);
    assert.equal(new Set(recordings.values()).size, recordings.size);
});
