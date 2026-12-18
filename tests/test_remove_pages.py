import io
import os
import tempfile
import unittest

from click.testing import CliRunner
from pypdf import PdfReader, PdfWriter

from pdf_duplicator.cli import cli
from pdf_duplicator.core import remove_pages
from tests.test_web import WebTestCase, make_pdf, page_texts


class TestRemovePagesCore(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.out = os.path.join(self.tmp.name, "out.pdf")

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, data, name="in.pdf"):
        path = os.path.join(self.tmp.name, name)
        with open(path, "wb") as f:
            f.write(data)
        return path

    def test_removes_listed_pages_and_keeps_order(self):
        src = self.write(make_pdf(6))
        removed = remove_pages(src, self.out, "2, 4-5")
        self.assertEqual(removed, 3)
        self.assertEqual(page_texts(self.out), ["Page 1", "Page 3", "Page 6"])

    def test_repeated_and_overlapping_pages_count_once(self):
        src = self.write(make_pdf(5))
        self.assertEqual(remove_pages(src, self.out, "2,2,1-2"), 2)
        self.assertEqual(page_texts(self.out), ["Page 3", "Page 4", "Page 5"])

    def test_original_untouched(self):
        src = self.write(make_pdf(3))
        remove_pages(src, self.out, "1")
        self.assertEqual(page_texts(src), ["Page 1", "Page 2", "Page 3"])

    def test_keeps_bookmarks_to_remaining_pages(self):
        reader = PdfReader(io.BytesIO(make_pdf(3)))
        writer = PdfWriter(clone_from=reader)
        writer.add_outline_item("Third", 2)
        buf = io.BytesIO()
        writer.write(buf)
        src = self.write(buf.getvalue())

        remove_pages(src, self.out, "1")
        out = PdfReader(self.out)
        self.assertEqual(len(out.pages), 2)
        titles = [o.title for o in out.outline]
        self.assertIn("Third", titles)
        self.assertEqual(out.get_destination_page_number(out.outline[titles.index("Third")]), 1)

    def test_encrypted(self):
        src = self.write(make_pdf(3, password="pw"))
        with self.assertRaisesRegex(ValueError, "encrypted"):
            remove_pages(src, self.out, "1")
        with self.assertRaisesRegex(ValueError, "Incorrect password"):
            remove_pages(src, self.out, "1", password="nope")
        remove_pages(src, self.out, "1", password="pw")
        self.assertFalse(PdfReader(self.out).is_encrypted)
        self.assertEqual(page_texts(self.out), ["Page 2", "Page 3"])

    def test_refuses_empty_spec_and_every_page(self):
        src = self.write(make_pdf(3))
        for spec in (None, "", "  "):
            with self.assertRaisesRegex(ValueError, "at least one page"):
                remove_pages(src, self.out, spec)
        with self.assertRaisesRegex(ValueError, "every page"):
            remove_pages(src, self.out, "1-3")
        self.assertFalse(os.path.exists(self.out))

    def test_bad_ranges(self):
        src = self.write(make_pdf(3))
        for spec in ("0", "4", "2-9", "x"):
            with self.assertRaises(ValueError):
                remove_pages(src, self.out, spec)


class TestRemovePagesApi(WebTestCase):
    def test_remove_pages(self):
        fid = self.file_id(make_pdf(4))
        res = self.post_json("/api/remove-pages", {"file_id": fid, "pages_spec": "1,3", "custom_filename": "trimmed"})
        self.assertEqual(res.status_code, 200, res.get_json())
        body = res.get_json()
        self.assertEqual(body["removed"], 2)
        self.assertEqual(body["filename"], "trimmed.pdf")
        self.assertEqual(page_texts(self.output_file("trimmed.pdf")), ["Page 2", "Page 4"])

    def test_default_name(self):
        fid = self.file_id(make_pdf(2))
        res = self.post_json("/api/remove-pages", {"file_id": fid, "pages_spec": "2"})
        self.assertTrue(res.get_json()["filename"].startswith("pages_removed_"))

    def test_download_response(self):
        fid = self.file_id(make_pdf(3))
        res = self.client.post("/api/remove-pages", data={"file_id": fid, "pages_spec": "2"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.mimetype, "application/pdf")
        self.assertEqual(page_texts(res.data), ["Page 1", "Page 3"])

    def test_errors_are_400_and_leave_no_file(self):
        fid = self.file_id(make_pdf(2))
        for spec in ("", "1-2", "5"):
            res = self.post_json("/api/remove-pages", {"file_id": fid, "pages_spec": spec})
            self.assertEqual(res.status_code, 400, spec)
            self.assertIn("error", res.get_json())
        self.assertEqual(os.listdir(self.output_dir), [])

    def test_encrypted_with_password(self):
        fid = self.file_id(make_pdf(3, password="pw"), password="pw")
        res = self.post_json("/api/remove-pages", {"file_id": fid, "password": "pw", "pages_spec": "3"})
        self.assertEqual(res.status_code, 200, res.get_json())
        self.assertEqual(page_texts(self.output_file(res.get_json()["filename"])), ["Page 1", "Page 2"])


class TestRemovePagesCli(unittest.TestCase):
    def test_cli(self):
        with tempfile.TemporaryDirectory() as tmp:
            src, out = os.path.join(tmp, "in.pdf"), os.path.join(tmp, "out.pdf")
            with open(src, "wb") as f:
                f.write(make_pdf(3))
            result = CliRunner().invoke(cli, ["remove-pages", src, out, "--pages", "2"])
            self.assertEqual(result.exit_code, 0, result.output)
            self.assertIn("Removed 1 page.", result.output)
            self.assertEqual(page_texts(out), ["Page 1", "Page 3"])

            result = CliRunner().invoke(cli, ["remove-pages", src, out, "--pages", "1-3"])
            self.assertNotEqual(result.exit_code, 0)


if __name__ == "__main__":
    unittest.main()
