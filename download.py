"""Download a URL list safely; interrupted transfers never become final videos."""

import argparse
import os
from pathlib import Path
import tempfile
import time
from urllib.parse import unquote, urlsplit

import requests

from media import media_filenames


def downloadfile(name, url, overwrite=False, chunk_size=8192, timeout=30,
                 throttle=1.0, retries=2):
    """Return False for an existing nonempty file, or True after an atomic download.

    retries counts additional attempts. Existing files are preserved if an
    overwrite fails; zero-byte files are treated as incomplete and retried.
    """
    if retries < 0 or throttle < 0:
        raise ValueError("retries and throttle must be nonnegative")
    target = Path(name)
    if not overwrite and target.exists() and target.stat().st_size:
        print(f"{name} already exists, skipping download.")
        return False
    target.parent.mkdir(parents=True, exist_ok=True)

    for attempt in range(retries + 1):
        started = time.monotonic()
        temporary = None
        try:
            with requests.get(url, stream=True, timeout=timeout) as response:
                response.raise_for_status()
                expected = response.headers.get("Content-Length")
                # Wire lengths cannot be compared to transparently decoded content.
                expected = int(expected) if expected and not response.headers.get("Content-Encoding") else None
                with tempfile.NamedTemporaryFile(dir=target.parent, prefix=f".{target.name}.",
                                                 suffix=".part", delete=False) as output:
                    temporary = Path(output.name)
                    written = 0
                    for chunk in response.iter_content(chunk_size=chunk_size):
                        if chunk:
                            output.write(chunk)
                            written += len(chunk)
                    if written == 0 or (expected is not None and written != expected):
                        raise requests.RequestException(f"Incomplete download: {written} bytes; expected {expected}")
                    output.flush()
                    os.fsync(output.fileno())
                os.replace(temporary, target)
                return True
        except requests.RequestException as error:
            status = getattr(getattr(error, "response", None), "status_code", None)
            if attempt >= retries or (status is not None and 400 <= status < 500 and status != 429):
                raise
            time.sleep(max(throttle, 2 ** attempt))
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)
            time.sleep(max(0, throttle - (time.monotonic() - started)))


def scrape(base, urls, **options):
    """Download URL paths sequentially, ignoring blank lines and duplicate URLs."""
    urls = list(dict.fromkeys(raw.strip() for raw in urls if raw.strip()))
    filenames = media_filenames(urls)
    # Validate the complete list before starting any downloads.
    for url in urls:
        parts = urlsplit(url)
        name = Path(unquote(parts.path)).name
        if parts.scheme not in ("http", "https") or not parts.netloc or name in ("", ".", ".."):
            raise ValueError(f"Invalid download URL: {url}")
    for url in urls:
        downloadfile(Path(base) / filenames[url], url, **options)


def getID(url):
    return Path(urlsplit(url).path).stem


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("urls", type=Path, help="UTF-8 file with one video URL per line")
    parser.add_argument("folder", type=Path, help="destination folder (created if needed)")
    parser.add_argument("--overwrite", action="store_true")
    parser.add_argument("--retries", type=int, default=2, help="additional attempts (default: 2)")
    parser.add_argument("--throttle", type=float, default=1.0, help="minimum seconds per attempt (default: 1)")
    args = parser.parse_args()
    if args.retries < 0 or args.throttle < 0:
        parser.error("--retries and --throttle must be nonnegative")
    try:
        scrape(args.folder, args.urls.read_text(encoding="utf-8").splitlines(),
               overwrite=args.overwrite, retries=args.retries, throttle=args.throttle)
    except (OSError, ValueError, requests.RequestException) as error:
        parser.exit(1, f"Download failed: {error}\n")


if __name__ == "__main__":
    main()
