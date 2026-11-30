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
