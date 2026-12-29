# Hand

A local browser for the saved Auslan Signbank dictionary, plus tools for preparing videos and Anki cards. Dictionary definitions, videos and region labels come from [Auslan Signbank](https://www.auslan.org.au/). The saved dataset is a snapshot, not a live feed.

## Install Hand

Open https://hand.ryanwhite.au/ and choose Install when offered. On iPhone or iPad, use Safari’s Share menu and choose Add to Home Screen. Allow the first online load to finish before going offline.

The app stores its dictionary and interface in this browser. Hand-hosted videos are cached when viewed after offline setup. Other Signbank videos require a connection. Browser storage can be cleared or evicted. Shan maintains its own cache.

To test installation, run `npm run build`, serve `dist/` at http://127.0.0.1:8793/ and run `node tests/install.cjs` with Playwright Chromium installed.

## Browse locally

From this directory, with Python 3.10+:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000. Use an HTTP server rather than opening `index.html` directly, because the app fetches JSON and uses JavaScript modules. The browser assets are already bundled in `modules.bundle.js`; browsing needs no npm installation or build step. New recordings require an internet connection.

Search ignores case and extra whitespace, matches words and English keywords, and puts exact word matches first. Results load 100 words at a time. Select a word to choose among its separate signs and source-provided recordings, read definitions, or open the original sign page. Region filters include entries labelled Australia wide. Other regional labels are matched as recorded; a state filter does not infer which Northern/Southern entries also apply. Definitions and notes help distinguish different meanings associated with the same English word.

## Set up the data tools

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
```

On Windows, activate with `.venv\Scripts\Activate.ps1`. Use `python` instead of `python3` in subsequent commands if appropriate. Only `download.py` requires the third-party Python dependency, `requests`; validation and exports use the standard library.

## Validate and prepare exports

```sh
python3 validate.py auslan/signs.json
python3 combine.py auslan/signs.json --output-dir build
python3 print.py build/dictionary.json --output build/cards.tsv
```

The tracked snapshot has 8,105 words and 11,816 sign entries. Validation currently reports zero errors and one missing-video warning (`music`, sign 2). Missing-video records remain available in the browser but are skipped when building video cards. Grouping identical primary video URLs produces 4,274 notes. These counts describe the checked-in snapshot and may change after a refresh.

`combine.py` groups records only when they share the exact primary video URL. It preserves original records under `sources`, unions their definitions/keywords/region labels, and keeps source-provided alternate recordings. Shared English keywords do not establish that two signs are variants.

All generated files go into ignored `build/` by default. The tools leave existing root-level files such as `dictionary.json`, `cards.tsv` and your frequency lists alone. Identical reruns are safe. A changed existing output requires `--overwrite`; `combine.py --merge` explicitly preserves entries from a previous dictionary in the chosen output directory. Prefer rebuilding from `auslan/signs.json` rather than merging an older dictionary produced by keyword-based grouping: merging does not undo previously guessed relationships. Input and output paths must be distinct.

### Optional frequency ranking

Exports work without a frequency list, sorting by note ID when scores tie. To rank using your local files:

```sh
python3 print.py build/dictionary.json --output build/cards.tsv --overwrite \
  --frequency count_1w.txt --frequency-overrides frequency_custom.txt
```

Frequency inputs are UTF-8 files with `word<TAB>number` on each line. `--frequency` accepts nonnegative counts, normalized to shares. `--frequency-overrides` accepts scores/shares that replace individual values. Keyword matching ignores case; each distinct keyword contributes once. These optional personal inputs are not bundled or committed by the setup commands.

### Videos and Anki

```sh
python3 download.py build/urls.txt videos
```

Use the complete generated URL list so the downloader and exporter calculate matching filenames. Downloads are sequential, with a one-second minimum interval, bounded retries, and atomic file replacement. Zero-byte files are retried. A failed overwrite preserves the previous file. Nonempty files left by older downloader versions are still skipped unless you use `--overwrite`; their contents are not retrospectively verified. Options include `--overwrite`, `--retries 2` and `--throttle 1`.

Copy the downloaded files into your Anki profile's `collection.media` directory. In Anki, create a note type named **Auslan** with these seven fields in order: **Name, Link, Variants, Keywords, Definition, Region, Frequency**. A simple front template is `{{Variants}}`; the back can show `{{FrontSide}}<hr>{{Keywords}}<br>{{Definition}}<br>{{Region}}`. Import `build/cards.tsv` as tab-separated text with HTML enabled and **Name** as the first field for matching existing notes. The file declares the deck and note type as Auslan and includes HTML video controls. Playback also depends on your Anki client and its media support.

**Existing-deck migration:** the saved dataset includes 11 groups of different URLs with colliding local filenames. The tools suffix ambiguous filenames with a deterministic URL hash. Thirteen primary note IDs intentionally change to distinguish these videos; reimporting into an existing deck can create additional notes for them. Back up an existing deck and review these entries before replacing previous imports. Unique legacy IDs, including those from `.mp4.bak` videos, are preserved. Download the new names again; old files cannot reliably identify which colliding URL they came from.

## Refresh the source dataset

The scraper is a browser-console tool. Open https://www.auslan.org.au/, paste the contents of `scrape.js` into the console, then explicitly start it:

```js
const result = await signbankScraper.run({ letters: 'AB' });
console.log(result.failures);
await signbankScraper.export({ letters: 'AB', filename: 'signs-ab.json' });
```

Use `letters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'` for a full scrape and full export. Requests run sequentially with at least one second between starts and bounded retries. Each completed word is saved to IndexedDB on the source site's origin. Running the same command resumes the saved word list and completed words, retrying failed words. To discard all saved checkpoints and start fresh, pass `resume: false`. An optional AbortController signal can stop a run; completed checkpoints remain available for export. HTTP/page failures are reported in `result.failures`; a missing primary video preserves metadata and playable sibling signs.

The exported JSON is a downloaded file, not an automatic replacement for the tracked source. Validate it first, inspect failures, and review its diff before replacing `auslan/signs.json`. An A/B-only export is a partial dataset and must not replace a full snapshot. Current live website markup has not been verified by the automated tests. The legacy `auslan/scrape.js` entry point is kept identical to the root script, with a test enforcing this.

The browser reads the full `auslan/signs.json`. For compatibility with older consumers, regenerate the per-letter files separately:

```sh
python3 prepare.py auslan/signs.json --output-dir build/auslan
```

Review those outputs before choosing to copy them into tracked `auslan/` files.

## Checks

Node.js 22+ and Python 3.10+:

```sh
npm test
python3 -m unittest discover -s tests -p 'test_*.py'
python3 validate.py
```

`npm test` uses Node's built-in test runner and needs no installed npm packages. Browser smoke tests additionally use the pinned Playwright development dependency:

```sh
npm ci
npx playwright install chromium
python3 -m http.server 8765 --bind 127.0.0.1
# In another terminal:
npm run test:browser
```

The smoke test covers the real saved data, sign/definition switching, paging, search, region filtering, missing videos, mobile width and failed-load retry. External video requests are blocked during this check. Set `SIGNBANK_URL` for a different local server; `CHROMIUM_PATH` optionally selects an existing Chromium binary.

Python tests use temporary directories and mocked HTTP responses. They cover safe reruns and merges, unrelated signs sharing keywords, filename collisions, Anki field escaping, frequency ranking, interrupted transfers, and preserving existing downloads. They do not crawl the live dictionary or download its video collection.

## Hosting

Production hostname: https://hand.ryanwhite.au/. Netlify project: `auslan-signbank` (`3f523fd4-3d1d-4b4f-8afd-12481b50690d`). The `main` branch of this repository is connected to Netlify; pushes run `npm run build` and publish only `dist/`, as configured in `netlify.toml`.

The build copies an explicit allowlist of public browser assets and `auslan/signs.json`. It excludes personal frequency inputs, generated Anki exports, scripts, tests, `.netlify` account metadata and the incomplete local video collection. The dictionary retains its original URLs. Hand serves the exact matches in recordings.mjs from clips/ and uses Signbank for the remaining recordings. Only verified clips belong in that list. `.netlify/` and `dist/` are ignored by Git. Build with `npm run build`; serve `dist/` to inspect exactly what will be deployed.

Squarespace DNS points both `hand` and `auslan` at `auslan-signbank.netlify.app`. Keep both names on the Netlify certificate. The old Auslan hostname redirects permanently to Hand with the path and query intact. Saved signs are local to each browser origin. Public dictionary JSON permits cross-origin reads; video CORS/cache behavior is determined by the media host. This dictionary deployment does not add an offline video cache or modify Shan.
