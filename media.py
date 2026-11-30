"""Use the same collision-safe local video names for downloads and Anki."""

from collections import defaultdict
from hashlib import sha256
from pathlib import PurePosixPath
import re
from urllib.parse import unquote, urlsplit


def media_filenames(urls):
    groups = defaultdict(list)
    names = {}
    for url in sorted(set(urls)):
        filename = PurePosixPath(unquote(urlsplit(url).path)).name
        filename = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", filename).rstrip(". ")
        if not filename or filename in {".", ".."}:
            raise ValueError(f"Video URL has no usable filename: {url}")
        names[url] = filename
        # Also avoid collisions on case-insensitive filesystems.
        groups[filename.casefold()].append(url)
    for values in groups.values():
        if len(values) > 1:
            for url in values:
                path = PurePosixPath(names[url])
                digest = sha256(url.encode("utf-8")).hexdigest()[:12]
                names[url] = f"{path.stem}-{digest}{path.suffix}"
    if len({name.casefold() for name in names.values()}) != len(names):
        raise ValueError("Generated media names still collide; resolve the source URLs before downloading.")
    return names


def media_note_ids(urls):
    """Preserve legacy first-dot IDs unless they identify multiple media URLs."""
    names = media_filenames(urls)
    groups = defaultdict(list)
    ids = {}
    for url, filename in names.items():
        note_id = filename.split(".", 1)[0]
        if not note_id:
            raise ValueError(f"Video filename has no usable note ID: {filename}")
        ids[url] = note_id
        groups[note_id.casefold()].append(url)
    for values in groups.values():
        if len(values) > 1:
            for url in values:
                digest = sha256(url.encode("utf-8")).hexdigest()[:12]
                ids[url] += f"-{digest}"
    if len({note_id.casefold() for note_id in ids.values()}) != len(ids):
        raise ValueError("Generated note IDs still collide; resolve the source URLs before exporting.")
    return ids
