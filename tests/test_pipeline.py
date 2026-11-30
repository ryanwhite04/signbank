import copy
import csv
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest

import combine
from media import media_filenames, media_note_ids
from validate import validate

spec = importlib.util.spec_from_file_location("anki_export", Path(__file__).parents[1] / "print.py")
export = importlib.util.module_from_spec(spec)
spec.loader.exec_module(export)


def sign(number="1", keywords=None, variants=None):
    return {"url": f"https://example.test/word/{number}",
            "video": f"https://example.test/video/{number}.mp4",
            "variants": variants or [], "keywords": keywords or ["shared"],
            "definition": {"Meaning": [f"Definition {number}"]}, "region": "Australia Wide"}


class PipelineTests(unittest.TestCase):
    def test_shared_keywords_do_not_create_variants(self):
        words = {"one": [sign("1")], "two": [sign("2")]}
        original = copy.deepcopy(words)
        result = combine.build_dictionary(words)
        self.assertEqual(len(result), 2)
        self.assertTrue(all(not value["variants"] for value in result.values()))
        self.assertEqual(words, original)

    def test_same_video_keeps_source_definitions_and_explicit_videos(self):
        a = sign("1", ["one"], ["https://example.test/extra.mp4"])
        b = sign("1", ["another"])
        b["definition"] = {"Meaning": ["A different meaning"]}
        result = combine.build_dictionary({"one": [a], "another": [b]})
        record = result[a["video"]]
        self.assertEqual(len(record["sources"]), 2)
        self.assertEqual(set(record["keywords"]), {"one", "another"})
        self.assertEqual(len(record["definition"]["Meaning"]), 2)
        self.assertEqual(record["variants"], a["variants"])
        self.assertEqual(combine.build_dictionary({"one": [a], "another": [b]}, result), result)

    def test_merge_preserves_existing_records_and_is_repeatable(self):
        with tempfile.TemporaryDirectory() as temporary:
            folder = Path(temporary)
            source = folder / "source.json"
            outputs = [folder / name for name in ("dictionary.json", "urls.txt", "ids.txt")]
            source.write_text(json.dumps({"one": [sign("1")]}))
            combine.main(source, *outputs)
            first = [path.read_bytes() for path in outputs]
            combine.main(source, *outputs)
            self.assertEqual(first, [path.read_bytes() for path in outputs])
            source.write_text(json.dumps({"two": [sign("2")]}))
            with self.assertRaises(FileExistsError):
                combine.main(source, *outputs)
            self.assertEqual(first, [path.read_bytes() for path in outputs])
            result = combine.main(source, *outputs, merge=True)
            self.assertEqual(len(result), 2)
            self.assertEqual(len(outputs[1].read_text().splitlines()), 2)

    def test_invalid_json_does_not_truncate_outputs(self):
        with tempfile.TemporaryDirectory() as temporary:
            folder = Path(temporary)
            source = folder / "broken.json"
            source.write_text("{")
            outputs = [folder / name for name in ("dictionary.json", "urls.txt", "ids.txt")]
            for path in outputs:
                path.write_text("keep me")
            with self.assertRaises(ValueError):
                combine.main(source, *outputs, overwrite=True)
            self.assertTrue(all(path.read_text() == "keep me" for path in outputs))

    def test_input_output_collision_is_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            source = Path(temporary) / "source.json"
            source.write_text(json.dumps({"one": [sign()]}))
            with self.assertRaises(ValueError):
                combine.main(source, source, Path(temporary) / "urls", Path(temporary) / "ids")

    def test_export_includes_primary_video_and_escapes_source_text(self):
        data = sign("1", ["<script>\tquoted\nkeyword"])
        data["definition"] = {"<heading>": ['12. <img src=x onerror="bad">\nsecond\tpart']}
        notes = export.build_notes({data["video"]: data})
        self.assertIn('src="1.mp4"', notes[0]["variants"])
        self.assertNotIn("<img", notes[0]["description"])
        self.assertIn("&lt;img", notes[0]["description"])
        self.assertNotIn("12.", notes[0]["description"])
        text = export.asTSV(notes)
        rows = list(csv.reader(io.StringIO("\n".join(text.splitlines()[6:])), delimiter="\t"))
        self.assertEqual(len(rows), 1)
        self.assertEqual(len(rows[0]), 7)
        self.assertIn("#html:true", text)

    def test_frequency_inputs_are_optional_and_sort_is_deterministic(self):
        a, b = sign("1", ["rare"]), sign("2", ["common"])
        dictionary = {b["video"]: b, a["video"]: a}
        self.assertEqual(export.load_frequencies(), {})
        self.assertEqual([n["name"] for n in export.build_notes(dictionary)], ["1", "2"])
        self.assertEqual([n["name"] for n in export.build_notes(dictionary, {"common": .8})], ["2", "1"])
        with tempfile.TemporaryDirectory() as temporary:
            folder = Path(temporary)
            counts, overrides = folder / "counts", folder / "overrides"
            counts.write_text("common\t3\nrare\t1\n")
            overrides.write_text("RARE\t0.9\n")
            self.assertEqual(export.load_frequencies(counts, overrides), {"common": .75, "rare": .9})

    def test_media_collisions_get_distinct_download_and_anki_names(self):
        a, b = sign("1"), sign("1")
        b["video"] = "https://example.test/other/1.mp4"
        urls = [a["video"], b["video"]]
        names = media_filenames(urls)
        self.assertEqual(len(set(names.values())), 2)
        self.assertEqual(names, media_filenames(reversed(urls)))
        self.assertEqual(media_filenames([urls[0]])[urls[0]], "1.mp4")
        notes = export.build_notes({a["video"]: a, b["video"]: b})
        self.assertEqual(len({note["name"] for note in notes}), 2)
        for note in notes:
            self.assertIn(f'src="{note["name"]}.mp4"', note["variants"])

    def test_backup_video_preserves_legacy_note_id(self):
        item = sign("12260")
        item["video"] += ".bak"
        notes = export.build_notes({item["video"]: item})
        self.assertEqual(notes[0]["name"], "12260")
        self.assertIn('src="12260.mp4.bak"', notes[0]["variants"])
        self.assertEqual(combine.getID(item["video"]), "12260")

    def test_distinct_extensions_cannot_share_note_id(self):
        a, b = sign("same"), sign("same")
        b["video"] = b["video"].replace(".mp4", ".ogv")
        urls = [a["video"], b["video"]]
        ids = media_note_ids(urls)
        self.assertEqual(len(set(ids.values())), 2)
        self.assertEqual(ids, media_note_ids(reversed(urls)))
        notes = export.build_notes({a["video"]: a, b["video"]: b})
        self.assertEqual({note["name"] for note in notes}, set(ids.values()))

    def test_validator_distinguishes_missing_video_from_invalid_shape(self):
        item = sign()
        item["video"] = ""
        errors, warnings = validate({"missing": [item]})
        self.assertFalse(errors)
        self.assertEqual(len(warnings), 1)
        self.assertEqual(combine.build_dictionary({"missing": [item]}), {})
        item["keywords"] = "not a list"
        self.assertTrue(validate({"bad": [item]})[0])
        self.assertTrue(validate([item])[0])
        item = sign()
        item["url"] = "https://[broken"
        self.assertTrue(validate({"bad URL": [item]})[0])


if __name__ == "__main__":
    unittest.main()
