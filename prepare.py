"""Create per-letter browser data from the full tracked Auslan source."""

import argparse
import json
from pathlib import Path
import string

from combine import atomic_write_text
from validate import validate


def load(file):
    return json.loads(Path(file).read_text(encoding="utf-8"))


def share(file, letters=string.ascii_lowercase):
    data = load(file)
    return {letter: {word: signs for word, signs in sorted(data.items())
                     if word.casefold().startswith(letter)} for letter in letters}


def count(file):
    return sum(len(signs) for signs in load(file).values())


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", nargs="?", default="auslan/signs.json", type=Path)
    parser.add_argument("--output-dir", type=Path, default=Path("build/auslan"))
    parser.add_argument("--overwrite", action="store_true")
    args = parser.parse_args(argv)
    try:
        data = load(args.input)
        errors, warnings = validate(data)
        if errors:
            raise ValueError("; ".join(errors[:5]))
        outputs = {args.output_dir / f"{letter}.json": json.dumps(words, ensure_ascii=False, indent=2) + "\n"
                   for letter, words in share(args.input).items()}
        if args.input.resolve() in {path.resolve() for path in outputs}:
            raise ValueError("Output must not overwrite the input file.")
        for path, text in outputs.items():
            if path.exists() and path.read_text(encoding="utf-8") != text and not args.overwrite:
                raise FileExistsError(f"{path} exists; use --overwrite to replace it.")
        for path, text in outputs.items():
            atomic_write_text(path, text)
    except (OSError, ValueError, TypeError) as error:
        parser.exit(1, f"Error: {error}\n")
    print(f"Prepared {len(outputs)} letter files in {args.output_dir}; {len(warnings)} source warnings")


if __name__ == "__main__":
    main()
