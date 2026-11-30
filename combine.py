"""Build deterministic download/export inputs without guessing sign relationships."""

import argparse
import copy
import json
import os
from pathlib import Path
import sys
import tempfile

from media import media_note_ids
from validate import validate


def getID(url):
    return media_note_ids([url])[url]


def unique(values):
    return list(dict.fromkeys(values))


def extract_videos(dictionary):
    return sorted({url for video, sign in dictionary.items()
                   for url in [video, *sign.get("variants", [])] if url})


def atomic_write_text(path, text):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", newline="\n",
                                         dir=path.parent, delete=False) as stream:
            temporary = Path(stream.name)
            stream.write(text)
        os.replace(temporary, path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def build_dictionary(words, existing=None):
    """Group identical video URLs only; retain the original source records."""
    errors, _ = validate(words)
    if errors:
        raise ValueError("Invalid source data: " + "; ".join(errors[:5]))
    if existing is not None:
        if not isinstance(existing, dict):
            raise ValueError("Existing dictionary must map video URLs to sign objects.")
        errors, _ = validate({video: [entry] for video, entry in existing.items()})
        if errors:
            raise ValueError("Invalid existing dictionary: " + "; ".join(errors[:5]))
    dictionary = copy.deepcopy(existing or {})
    for word in sorted(words):
        for source in words[word]:
            video = source["video"]
            if not video:
                continue
            record = copy.deepcopy(source)
            record["word"] = word
            if video not in dictionary:
                dictionary[video] = copy.deepcopy(source)
                dictionary[video]["sources"] = []
            target = dictionary[video]
            # Older generated dictionaries have no sources; keep that record too.
            if "sources" not in target:
                target["sources"] = [{k: copy.deepcopy(v) for k, v in target.items()}]
            if record not in target["sources"]:
                target["sources"].append(record)
            target["keywords"] = sorted(set(target.get("keywords", []) + source["keywords"]))
            target["variants"] = sorted(set(target.get("variants", []) + source["variants"]) - {video})
            target["regions"] = sorted(set(target.get("regions", [target["region"]]) + [source["region"]]))
            for heading, entries in source["definition"].items():
                target["definition"][heading] = unique(target["definition"].get(heading, []) + entries)
    return dict(sorted(dictionary.items()))


def main(file, dictionary_file, urls_file, ids_file, *, merge=False, overwrite=False):
    paths = [Path(dictionary_file), Path(urls_file), Path(ids_file)]
    if len({path.resolve() for path in [Path(file), *paths]}) != 4:
        raise ValueError("Input and output paths must be distinct.")
    words = json.loads(Path(file).read_text(encoding="utf-8"))
    errors, warnings = validate(words)
    if errors:
        raise ValueError("Invalid source data: " + "; ".join(errors[:5]))
    for warning in warnings:
        print("Warning: " + warning, file=sys.stderr)
    existing = None
    if merge and paths[0].exists():
        existing = json.loads(paths[0].read_text(encoding="utf-8"))
    dictionary = build_dictionary(words, existing)
    urls = extract_videos(dictionary)
    ids = sorted(media_note_ids(urls).values())
    outputs = [json.dumps(dictionary, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
               "".join(url + "\n" for url in urls), "".join(value + "\n" for value in ids)]
    # Check every destination before changing any file. Identical reruns are safe.
    for path, text in zip(paths, outputs):
        if path.exists() and path.read_text(encoding="utf-8") != text and not (merge or overwrite):
            raise FileExistsError(f"{path} exists; use --overwrite to replace it or --merge to preserve existing dictionary entries.")
    for path, text in zip(paths, outputs):
        atomic_write_text(path, text)
    return dictionary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", nargs="?", default="auslan/signs.json")
    parser.add_argument("--output-dir", type=Path, default=Path("build"))
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--merge", action="store_true", help="Preserve dictionary entries already in the output directory.")
    mode.add_argument("--overwrite", action="store_true", help="Replace changed generated outputs.")
    args = parser.parse_args()
    try:
        result = main(args.input, args.output_dir / "dictionary.json", args.output_dir / "urls.txt",
                      args.output_dir / "ids.txt", merge=args.merge, overwrite=args.overwrite)
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(1, f"Error: {error}\n")
    print(f"Prepared {len(result)} videos in {args.output_dir}", file=sys.stderr)
