"""Export an Anki TSV, optionally ranked using user-supplied word frequencies."""

import argparse
import csv
from html import escape
import io
import json
import math
from pathlib import Path
import re
import sys

from combine import atomic_write_text, extract_videos
from media import media_filenames, media_note_ids


def load_frequencies(counts=None, overrides=None):
    """Counts are normalized to shares; overrides are already shares/scores."""
    def read(path):
        rows = {}
        if path is None:
            return rows
        for number, line in enumerate(Path(path).read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip() or line.startswith("#"):
                continue
            try:
                word, value = line.split("\t")
                value = float(value)
                if value < 0 or not math.isfinite(value):
                    raise ValueError("frequency must be finite and nonnegative")
            except ValueError as error:
                raise ValueError(f"{path}:{number}: expected word<TAB>nonnegative frequency") from error
            rows[word.casefold().strip()] = value
        return rows
    frequencies = read(counts)
    total = sum(frequencies.values())
    if total:
        frequencies = {word: value / total for word, value in frequencies.items()}
    frequencies.update(read(overrides))
    return frequencies


def getFrequency(keywords, frequencies=None):
    frequencies = frequencies or {}
    return sum(frequencies.get(word, 0) for word in {value.casefold().strip() for value in keywords})


def formatItem(item):
    item = re.sub(r"^\d+\.\s*", "", item.strip())
    return f"<li>{escape(item)}</li>"


def formatDescription(definition):
    return "".join(f"<h3>{escape(heading)}</h3><ul>"
                   + "".join(formatItem(item) for item in entries if item.strip()) + "</ul>"
                   for heading, entries in definition.items() if any(item.strip() for item in entries))


def formatVideo(url, link=None, filenames=None):
    # Use the exact downloaded extension; don't invent a nonexistent .ogv fallback.
    from urllib.parse import unquote, urlsplit
    filename = filenames[url] if filenames is not None else Path(unquote(urlsplit(url).path)).name
    return f'<video controls playsinline loop muted src="{escape(filename, quote=True)}"></video>'


def build_notes(dictionary, frequencies=None):
    notes = []
    urls = extract_videos(dictionary)
    filenames = media_filenames(urls)
    note_ids = media_note_ids(urls)
    for video, data in dictionary.items():
        if not video:
            continue
        urls = list(dict.fromkeys([video, *data.get("variants", [])]))
        notes.append({
            "name": note_ids[video],
            "link": escape(data["url"], quote=True),
            "variants": "".join(formatVideo(url, filenames=filenames) for url in urls if url),
            "description": formatDescription(data["definition"]),
            "keywords": escape(", ".join(data["keywords"])),
            "region": escape(", ".join(data.get("regions", [data["region"]]))),
            "frequency": getFrequency(data["keywords"], frequencies),
        })
    notes.sort(key=lambda note: (-note["frequency"], note["name"]))
    for note in notes:
        note["frequency"] = f"{note['frequency']:.8f}"
    return notes


def asTSV(notes):
    output = io.StringIO(newline="")
    output.write("#separator:tab\n#html:true\n#tags:V1\n"
                 "#columns:Name\tLink\tVariants\tKeywords\tDefinition\tRegion\tFrequency\n"
                 "#deck:Auslan\n#notetype:Auslan\n")
    writer = csv.writer(output, delimiter="\t", lineterminator="\n")
    for note in notes:
        # HTML preserves intentional line breaks, with one physical line per note.
        writer.writerow([str(note[field]).replace("\r\n", "\n").replace("\r", "\n")
                         .replace("\n", "<br>").replace("\t", "&#9;")
                         for field in ("name", "link", "variants", "keywords", "description", "region", "frequency")])
    return output.getvalue()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", nargs="?", default="build/dictionary.json", type=Path)
    parser.add_argument("--output", type=Path, help="Write a file instead of standard output.")
    parser.add_argument("--frequency", type=Path, help="Optional word<TAB>count file; counts are normalized.")
    parser.add_argument("--frequency-overrides", type=Path, help="Optional word<TAB>score overrides.")
    parser.add_argument("--overwrite", action="store_true", help="Replace a changed output file.")
    args = parser.parse_args(argv)
    try:
        frequencies = load_frequencies(args.frequency, args.frequency_overrides)
        dictionary = json.loads(args.input.read_text(encoding="utf-8"))
        text = asTSV(build_notes(dictionary, frequencies))
        if args.output:
            inputs = [args.input, args.frequency, args.frequency_overrides]
            if args.output.resolve() in {path.resolve() for path in inputs if path is not None}:
                raise ValueError("Output must not overwrite an input file.")
            if args.output.exists() and args.output.read_text(encoding="utf-8") != text and not args.overwrite:
                raise FileExistsError(f"{args.output} exists; use --overwrite to replace it.")
            atomic_write_text(args.output, text)
        else:
            sys.stdout.write(text)
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(1, f"Error: {error}\n")


if __name__ == "__main__":
    main()
