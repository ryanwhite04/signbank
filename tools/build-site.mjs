import { createHash } from 'node:crypto';
import { readFile, writeFile, copyFile, lstat, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'dist');
import { recordings } from '../recordings.mjs';
const assets = [
    'install.js', 'worker.js', 'hand.webmanifest', 'hand-180.png', 'hand-192.png', 'hand-512.png',
    'recordings.mjs', ...recordings.values(),
    'hand.svg', 'index.html', 'index.css', 'index.js', 'app.js', 'sign-utils.mjs',
    'modules.bundle.js', 'auslan/signs.json', '_headers',
];

async function publicFiles(directory, prefix = '') {
    const files = [];
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        const relative = prefix + entry.name;
        if (entry.isSymbolicLink()) throw new Error(`Publish directory contains a symlink: ${relative}`);
        if (entry.isDirectory()) files.push(...await publicFiles(path.join(directory, entry.name), relative + '/'));
        else files.push(relative);
    }
    return files;
}

await mkdir(output, { recursive: true });
if ((await lstat(output)).isSymbolicLink()) throw new Error('Publish directory must not be a symlink.');
for (const file of await publicFiles(output)) {
    if (!assets.includes(file)) throw new Error(`Unexpected file in publish directory: ${file}. Move it out before building.`);
}
for (const file of assets) {
    const source = path.join(root, file);
    if (!(await lstat(source)).isFile()) throw new Error(`Expected a regular source file: ${file}`);
    const destination = path.join(output, file);
    await mkdir(path.dirname(destination), { recursive: true });
    await copyFile(source, destination);
}
const revision = createHash('sha256');
for (const file of assets.filter(file => !file.startsWith('clips/'))) {
    revision.update(await readFile(path.join(output, file)));
}
const worker = path.join(output, 'worker.js');
await writeFile(worker, (await readFile(worker, 'utf8')).replace('REVISION', revision.digest('hex')));
console.log(`Built ${assets.length} public files in dist/. Personal inputs, exports and unlisted videos are excluded.`);
