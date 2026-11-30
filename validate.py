"""Validate an Auslan source JSON file without changing it."""

import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit


def is_web_url(value):
    if not isinstance(value, str):
        return False
    try:
        parsed = urlsplit(value)
        return parsed.scheme in {"https", "http"} and bool(parsed.hostname)
    except ValueError:
        return False


def validate(data):
    errors, warnings = [], []
    if not isinstance(data, dict):
        return ["Expected an object mapping words to sign lists."], warnings
    for word, signs in data.items():
        if not isinstance(word, str) or not word.strip():
            errors.append("Word keys must be nonempty strings.")
        if not isinstance(signs, list) or not signs:
            errors.append(f"{word!r}: expected a nonempty list of signs.")
            continue
        for index, sign in enumerate(signs, 1):
            label = f"{word!r}, sign {index}"
            if not isinstance(sign, dict):
                errors.append(f"{label}: expected a sign object.")
                continue
            if not is_web_url(sign.get("url")):
                errors.append(f"{label}: invalid source URL.")
            if sign.get("video") == "":
                warnings.append(f"{label}: no video; it will be omitted from video exports.")
            elif not is_web_url(sign.get("video")):
                errors.append(f"{label}: invalid video URL.")
            for field in ("variants", "keywords"):
                value = sign.get(field)
                if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
                    errors.append(f"{label}: {field} must be a list of strings.")
                elif field == "variants" and not all(is_web_url(item) for item in value):
                    errors.append(f"{label}: variants must contain valid video URLs.")
            definition = sign.get("definition")
            if not isinstance(definition, dict) or not all(
                isinstance(heading, str) and isinstance(entries, list)
                and all(isinstance(item, str) for item in entries)
                for heading, entries in definition.items()
            ):
                errors.append(f"{label}: definition must map headings to lists of strings.")
            if not isinstance(sign.get("region"), str):
                errors.append(f"{label}: region must be a string.")
    return errors, warnings


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", nargs="?", default="auslan/signs.json", type=Path)
    args = parser.parse_args()
    try:
        data = json.loads(args.input.read_text(encoding="utf-8"))
        errors, warnings = validate(data)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Error: {error}\n")
    for message in warnings:
        print("Warning: " + message)
    for message in errors:
        print("Error: " + message)
    print(f"{len(data) if isinstance(data, dict) else 0} words; {len(errors)} errors; {len(warnings)} warnings")
    raise SystemExit(bool(errors))
