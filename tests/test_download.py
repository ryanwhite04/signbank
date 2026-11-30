import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import requests

from download import downloadfile, scrape
from media import media_filenames


class Response:
    def __init__(self, chunks, length=None, status=200):
        self.chunks = chunks
        self.headers = {} if length is None else {"Content-Length": str(length)}
        self.status_code = status

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError("HTTP error", response=self)

    def iter_content(self, chunk_size):
        for chunk in self.chunks:
            if isinstance(chunk, Exception):
                raise chunk
            yield chunk


class DownloadTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.path = Path(self.folder.name) / "nested" / "123.mp4"
        self.sleep = patch("download.time.sleep").start()
        self.addCleanup(patch.stopall)

    def test_success_creates_folder_and_replaces_only_after_complete(self):
        with patch("download.requests.get", return_value=Response([b"ab", b"cd"], 4)):
            self.assertTrue(downloadfile(self.path, "https://example.test/123.mp4"))
        self.assertEqual(self.path.read_bytes(), b"abcd")
        self.assertEqual(list(self.path.parent.glob("*.part")), [])

    def test_interrupted_overwrite_preserves_old_file_and_cleans_partial(self):
        self.path.parent.mkdir()
        self.path.write_bytes(b"original")
        with patch("download.requests.get", return_value=Response([b"half", requests.ConnectionError("lost")])):
            with self.assertRaises(requests.ConnectionError):
                downloadfile(self.path, "https://example.test/123.mp4", overwrite=True, retries=0)
        self.assertEqual(self.path.read_bytes(), b"original")
        self.assertEqual(list(self.path.parent.glob("*.part")), [])

    def test_incomplete_content_retries_before_publishing(self):
        responses = [Response([b"ab"], 4), Response([b"abcd"], 4)]
        with patch("download.requests.get", side_effect=responses) as get:
            downloadfile(self.path, "https://example.test/123.mp4", retries=1)
        self.assertEqual(get.call_count, 2)
        self.assertEqual(self.path.read_bytes(), b"abcd")
        self.assertEqual(list(self.path.parent.glob("*.part")), [])

    def test_zero_byte_file_is_recovered_and_nonempty_file_is_skipped(self):
        self.path.parent.mkdir()
        self.path.touch()
        with patch("download.requests.get", return_value=Response([b"valid"], 5)) as get:
            self.assertTrue(downloadfile(self.path, "https://example.test/123.mp4"))
            self.assertFalse(downloadfile(self.path, "https://example.test/123.mp4"))
            self.assertEqual(get.call_count, 1)

    def test_permanent_http_error_is_not_retried(self):
        with patch("download.requests.get", return_value=Response([], status=404)) as get:
            with self.assertRaises(requests.HTTPError):
                downloadfile(self.path, "https://example.test/123.mp4")
            self.assertEqual(get.call_count, 1)
        self.assertFalse(self.path.exists())

    def test_url_list_deduplicates_and_ignores_query_in_filename(self):
        with patch("download.downloadfile") as download:
            scrape(self.folder.name, ["", " https://example.test/123.mp4?token=abc ", "https://example.test/123.mp4?token=abc"])
        download.assert_called_once_with(Path(self.folder.name) / "123.mp4", "https://example.test/123.mp4?token=abc")

    def test_distinct_urls_with_same_basename_get_distinct_matching_export_names(self):
        urls = ["https://example.test/main/123.mp4", "https://example.test/alternate/123.mp4"]
        mapping = media_filenames(urls)
        with patch("download.downloadfile") as download:
            scrape(self.folder.name, urls)
        self.assertEqual(download.call_count, 2)
        self.assertNotEqual(mapping[urls[0]], mapping[urls[1]])
        self.assertEqual([call.args[0].name for call in download.call_args_list], [mapping[url] for url in urls])

    def test_invalid_url_is_rejected_before_any_download(self):
        with patch("download.downloadfile") as download:
            with self.assertRaises(ValueError):
                scrape(self.folder.name, ["https://example.test/123.mp4", "file:///etc/passwd"])
        download.assert_not_called()


if __name__ == "__main__":
    unittest.main()
