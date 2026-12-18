"""
End-to-end tests: the real web app in a real browser, checked against the PDF files it writes.

Runs against throwaway upload/output folders (never the project's output/). Uses the installed
Google Chrome by default; set PDF_E2E_BROWSER=chromium to use Playwright's own Chromium
(`playwright install chromium`). Skipped when Playwright or a browser isn't available.

    .venv/bin/python -m pytest tests/e2e -q
"""
import io
import os
import tempfile
import threading
import unittest

import fitz
from reportlab.pdfgen import canvas as rl_canvas

from pdf_duplicator import web

try:
    from playwright.sync_api import sync_playwright
except ImportError:  # pragma: no cover
    sync_playwright = None


def make_pdf(path, pages=3, label="Page", rotation=0, password=None):
    buf = io.BytesIO()
    can = rl_canvas.Canvas(buf, pagesize=(612, 792))
    for n in range(1, pages + 1):
        can.setFont("Helvetica", 24)
        can.drawString(72, 700, f"{label} {n}")
        can.showPage()
    can.save()
    doc = fitz.open(stream=buf.getvalue(), filetype="pdf")
    for page in doc:
        page.set_rotation(rotation)
    if password:
        doc.save(path, encryption=fitz.PDF_ENCRYPT_AES_256, user_pw=password, owner_pw=password)
    else:
        doc.save(path)
    doc.close()
    return path


class EditorE2E(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if sync_playwright is None:
            raise unittest.SkipTest("playwright is not installed (pip install -r requirements-dev.txt)")
        cls.tmp = tempfile.TemporaryDirectory()
        cls.upload_dir = os.path.join(cls.tmp.name, "uploads")
        cls.output_dir = os.path.join(cls.tmp.name, "output")
        cls.fixtures = os.path.join(cls.tmp.name, "fixtures")
        for d in (cls.upload_dir, cls.output_dir, cls.fixtures):
            os.makedirs(d)
        cls._saved = (web.UPLOAD_TEMP_DIR, web.OUTPUT_DIR)
        web.UPLOAD_TEMP_DIR, web.OUTPUT_DIR = cls.upload_dir, cls.output_dir

        from werkzeug.serving import make_server
        cls.server = make_server("127.0.0.1", 0, web.app, threaded=True)
        cls.base_url = f"http://127.0.0.1:{cls.server.server_port}/"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

        cls.pw = sync_playwright().start()
        browser = os.environ.get("PDF_E2E_BROWSER", "chrome")
        try:
            if browser == "chrome":
                cls.browser = cls.pw.chromium.launch(channel="chrome")
            else:
                cls.browser = cls.pw.chromium.launch()
        except Exception as e:  # pragma: no cover
            cls._teardown_server()
            raise unittest.SkipTest(f"no browser for e2e tests ({browser}): {e}")

        cls.sample = make_pdf(os.path.join(cls.fixtures, "sample.pdf"), pages=3)

    @classmethod
    def _teardown_server(cls):
        cls.server.shutdown()
        web.UPLOAD_TEMP_DIR, web.OUTPUT_DIR = cls._saved
        cls.pw.stop()
        cls.tmp.cleanup()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls._teardown_server()

    def setUp(self):
        self.context = self.browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("console", lambda m: m.type == "error" and self.errors.append(m.text))
        self.page.goto(self.base_url)
        self.page.wait_for_function("window.appStore !== undefined")

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], "browser reported errors")

    # --- helpers -----------------------------------------------------------------------------

    def open_pdf(self, path, password=None):
        self.page.set_input_files("#pdfFileInput", path)
        if password:
            self.page.wait_for_selector("#passwordSection:not(.hidden)")
            self.page.fill("#pdfPasswordInput", password)
            self.page.press("#pdfPasswordInput", "Enter")
            self.page.dispatch_event("#pdfPasswordInput", "change")
        self.page.wait_for_function("window.appStore.state.document.fileId && document.getElementById('pdfPageImg').complete && document.getElementById('pdfPageImg').naturalWidth > 0")
        self.page.wait_for_selector("#pdfCanvasContainer:not(.hidden)")
        # The launch screen fades out over the page; raw mouse input (drags) doesn't wait for it.
        self.page.wait_for_selector("#appLoader", state="detached")

    def items(self):
        return self.page.evaluate("window.appStore.state.signature.activeSignaturesOnDoc.map(s => ({...s, dataUrl: undefined}))")

    def page_point(self, x, y):
        """Screen position of a point given in PDF points from the page's top-left."""
        box = self.page.locator("#pdfPageImg").bounding_box()
        dims = self.page.evaluate("(() => { const d = window.appStore.state.document; return d.pageDimensions[d.currentPage - 1]; })()")
        scale = box["width"] / dims["width"]
        return box["x"] + x * scale, box["y"] + y * scale

    def save(self, filename):
        before = set(os.listdir(self.output_dir))
        self.page.fill("#customOutputFilenameInput", filename)
        with self.page.expect_download():
            self.page.click("#processActionBtn")
        self.page.wait_for_selector("#saveResultCard:not(.hidden)")
        new = set(os.listdir(self.output_dir)) - before
        self.assertEqual(len(new), 1, f"expected one new output file, got {new}")
        return os.path.join(self.output_dir, new.pop())

    def add_text(self, text):
        self.page.click("#addTextBtn")
        self.page.keyboard.press("Meta+A")
        self.page.keyboard.type(text)

    # --- tests -------------------------------------------------------------------------------

    def test_app_loads_with_empty_state(self):
        self.assertTrue(self.page.is_visible("#emptyStageNotice"))
        self.assertTrue(self.page.is_disabled("#processActionBtn"))

    def test_open_pdf_lists_pages_and_navigates(self):
        self.open_pdf(self.sample)
        self.assertEqual(self.page.inner_text("#docName"), "sample.pdf")
        self.assertEqual(self.page.locator(".thumb-card").count(), 3)
        self.page.click("#nextPageBtn")
        self.assertEqual(self.page.inner_text("#currentPageNum"), "2")
        self.page.locator(".thumb-card").nth(2).click()
        self.assertEqual(self.page.inner_text("#currentPageNum"), "3")
        self.assertTrue(self.page.is_disabled("#nextPageBtn"))

    def test_text_box_typed_and_saved_into_the_pdf(self):
        self.open_pdf(self.sample)
        self.add_text("Hello world")
        self.assertEqual(self.page.eval_on_selector(".text-overlay-svg", "e => e.textContent"), "Hello world")
        out = self.save("e2e-text")
        doc = fitz.open(out)
        self.assertIn("Hello world", doc[0].get_text())
        self.assertNotIn("Hello world", doc[1].get_text())
        doc.close()

    def test_clicking_empty_canvas_closes_text_editor(self):
        # Regression: the editor used to stay open and focused after deselecting, silently
        # swallowing whatever was typed next.
        self.open_pdf(self.sample)
        self.add_text("Keep")
        self.page.mouse.click(*self.page_point(500, 760))
        self.assertTrue(self.page.locator("#textEditor").is_hidden())
        self.assertNotEqual(self.page.evaluate("document.activeElement.id"), "textContentInput")
        self.page.keyboard.type("XYZ")
        self.assertEqual([i["text"] for i in self.items()], ["Keep"])

    def test_text_style_controls(self):
        self.open_pdf(self.sample)
        self.add_text("Styled")
        self.page.click("#textBoldBtn")
        self.page.fill("#textSizeInput", "30")
        self.page.dispatch_event("#textSizeInput", "change")
        self.page.click('.text-color-btn[data-color="#cc0000"]')
        item = self.items()[0]
        self.assertTrue(item["bold"])
        self.assertEqual(item["fontSize"], 30)
        self.assertEqual(item["color"], "#cc0000")
        out = self.save("e2e-styled")
        spans = [s for b in fitz.open(out)[0].get_text("dict")["blocks"] for l in b.get("lines", []) for s in l["spans"] if s["text"] == "Styled"]
        self.assertEqual(len(spans), 1)
        self.assertAlmostEqual(spans[0]["size"], 30, delta=0.5)
        self.assertIn("Bold", spans[0]["font"])
        self.assertEqual(spans[0]["color"], 0xCC0000)

    def test_pen_draws_vector_ink(self):
        self.open_pdf(self.sample)
        self.page.click("#toolPenBtn")
        x0, y0 = self.page_point(100, 300)
        x1, y1 = self.page_point(250, 340)
        self.page.mouse.move(x0, y0)
        self.page.mouse.down()
        for i in range(1, 21):
            self.page.mouse.move(x0 + (x1 - x0) * i / 20, y0 + (y1 - y0) * i / 20)
        self.page.mouse.up()
        items = self.items()
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["type"], "ink")
        out = self.save("e2e-pen")
        page = fitz.open(out)[0]
        drawings = page.get_drawings()
        self.assertEqual(len(drawings), 1)
        r = drawings[0]["rect"]
        self.assertAlmostEqual(r.x0, 100, delta=5)
        self.assertAlmostEqual(r.x1, 250, delta=5)
        self.assertEqual(page.get_images(), [])

    def test_check_mark_and_cross(self):
        self.open_pdf(self.sample)
        self.page.click("#toolMarkBtn")
        self.page.mouse.click(*self.page_point(78, 640))
        self.page.keyboard.press("x")
        self.page.mouse.click(*self.page_point(78, 600))
        shapes = sorted(i.get("shape") for i in self.items())
        self.assertEqual(shapes, ["check", "cross"])
        out = self.save("e2e-marks")
        self.assertEqual(len(fitz.open(out)[0].get_drawings()), 2)

    def make_tinted_pdf(self):
        """One page with a cream background (#fff0c8) and black text: the eraser should match the cream."""
        path = os.path.join(self.fixtures, "tinted.pdf")
        can = rl_canvas.Canvas(path, pagesize=(612, 792))
        can.setFillColorRGB(1, 240 / 255, 200 / 255)
        can.rect(0, 0, 612, 792, stroke=0, fill=1)
        can.setFillColorRGB(0, 0, 0)
        can.setFont("Helvetica", 24)
        can.drawString(72, 700, "Erase this line")
        can.save()
        return path

    def erase(self, x0, y, x1):
        sx, sy = self.page_point(x0, y)
        ex, _ = self.page_point(x1, y)
        self.page.mouse.move(sx, sy)
        self.page.mouse.down()
        for i in range(1, 16):
            self.page.mouse.move(sx + (ex - sx) * i / 15, sy)
        self.page.mouse.up()

    @staticmethod
    def near(hex_color, rgb, tol=6):
        h = hex_color.lstrip("#")
        return all(abs(int(h[i * 2:i * 2 + 2], 16) - c) <= tol for i, c in enumerate(rgb))

    def test_eraser_picks_page_color_and_paints_over(self):
        self.open_pdf(self.make_tinted_pdf())
        self.page.keyboard.press("e")
        self.assertTrue(self.page.is_visible("#eraserEditor"))
        self.assertEqual(self.page.inner_text("#eraserColorHex"), "#FFFFFF")
        # Pick the cream from an empty part of the page
        self.page.click("#eraserPickBtn")
        self.assertIn("pick", self.page.inner_text("#inkBannerText").lower())
        self.page.mouse.move(*self.page_point(400, 400))
        self.assertTrue(self.page.is_visible("#colorPickLoupe"))
        self.page.mouse.click(*self.page_point(400, 400))
        picked = self.page.inner_text("#eraserColorHex")
        self.assertTrue(self.near(picked, (255, 240, 200)), picked)
        self.assertTrue(self.page.locator("#colorPickLoupe").is_hidden())
        # Still erasing: paint over the line of text
        self.erase(70, 88, 260)
        items = self.items()
        self.assertEqual(len(items), 1)
        self.assertTrue(items[0]["eraser"])
        self.assertTrue(self.near(items[0]["color"], (255, 240, 200)))
        self.assertEqual(items[0]["lineWidth"], 12)
        # The picked color is offered again next time
        self.assertGreaterEqual(self.page.locator(".eraser-preset").count(), 2)

        out = self.save("e2e-eraser")
        page = fitz.open(out)[0]
        strokes = [d for d in page.get_drawings() if d.get("color") and d.get("width")]
        self.assertEqual(len(strokes), 1)
        self.assertAlmostEqual(strokes[0]["width"], 12, delta=0.5)
        self.assertTrue(all(abs(a - b / 255) < 0.03 for a, b in zip(strokes[0]["color"], (255, 240, 200))))
        # Painted over: the text is no longer visible where it was
        pix = page.get_pixmap(clip=fitz.Rect(74, 84, 250, 92))  # the band the 12pt stroke covers
        dark = sum(1 for i in range(0, len(pix.samples), pix.n) if pix.samples[i] < 120)
        self.assertEqual(dark, 0)

    def test_eraser_alt_click_and_auto_match(self):
        self.open_pdf(self.make_tinted_pdf())
        self.page.click("#toolEraserBtn")
        # Alt/Option-click picks without entering Pick mode
        x, y = self.page_point(300, 500)
        self.page.keyboard.down("Alt")
        self.page.mouse.click(x, y)
        self.page.keyboard.up("Alt")
        self.assertTrue(self.near(self.page.inner_text("#eraserColorHex"), (255, 240, 200)))
        self.assertEqual(self.items(), [])  # picking didn't draw
        # Back to white, then let each stroke match the page by itself
        self.page.click('.eraser-preset[data-color="#ffffff"]')
        self.assertEqual(self.page.inner_text("#eraserColorHex"), "#FFFFFF")
        self.page.check("#eraserAutoToggle")
        self.assertEqual(self.page.inner_text("#eraserColorHex"), "Matches the page")
        self.erase(300, 300, 400)
        self.assertTrue(self.near(self.items()[0]["color"], (255, 240, 200)))
        # Selecting an eraser stroke shows its own panel, not the pen's
        self.page.keyboard.press("Escape")
        self.page.locator(".signature-overlay").first.click()
        self.assertTrue(self.page.is_visible("#eraserEditor"))
        self.assertTrue(self.page.locator("#inkEditor").is_hidden())
        self.page.click("#eraserPickBtn")
        self.page.mouse.click(*self.page_point(300, 500))
        self.page.click('.eraser-preset[data-color="#ffffff"]')
        self.assertEqual(self.items()[0]["color"], "#ffffff")

    def drag_on_page(self, x0, y0, x1, y1):
        sx, sy = self.page_point(x0, y0)
        ex, ey = self.page_point(x1, y1)
        self.page.mouse.move(sx, sy)
        self.page.mouse.down()
        for i in range(1, 11):
            self.page.mouse.move(sx + (ex - sx) * i / 10, sy + (ey - sy) * i / 10)
        self.page.mouse.up()

    def test_redact_removes_text_from_the_saved_file(self):
        self.open_pdf(self.make_tinted_pdf())
        self.page.keyboard.press("r")
        self.assertTrue(self.page.is_visible("#redactEditor"))
        # "Erase this line" is at y ~ 75..97 from the top; drag over all of it
        self.drag_on_page(68, 70, 260, 100)
        items = self.items()
        self.assertEqual(len(items), 1)
        r = items[0]
        self.assertEqual(r["type"], "redact")
        self.assertEqual((r["x"], r["y"], r["width"], r["height"]), (68, 70, 192, 30))
        self.assertEqual(r["color"], "#000000")
        self.assertIn("1 area will be removed", self.page.inner_text("#redactCount"))
        # Redaction boxes can't be rotated
        self.page.click("#sigRot90Btn")
        self.assertEqual(self.items()[0]["rotation"], 0)

        out = self.save("e2e-redact")
        self.assertEqual(self.page.inner_text("#saveResultTitle"), "Redacted PDF saved")
        doc = fitz.open(out)
        self.assertNotIn("Erase", doc[0].get_text())
        pix = doc[0].get_pixmap(clip=fitz.Rect(100, 80, 101, 81))
        self.assertEqual(tuple(pix.samples[:3]), (0, 0, 0))
        doc.close()

    def test_redact_fill_picked_from_page_and_tap_box(self):
        self.open_pdf(self.make_tinted_pdf())
        self.page.click("#toolRedactBtn")
        self.page.click("#redactPickBtn")
        self.page.mouse.click(*self.page_point(400, 400))
        self.assertTrue(self.near(self.page.inner_text("#redactColorHex"), (255, 240, 200)))
        self.assertEqual(self.items(), [])  # picking didn't make a box
        # A tap (no drag) drops a default-size box centered on it
        self.page.mouse.click(*self.page_point(160, 86))
        r = self.items()[0]
        self.assertEqual((r["width"], r["height"]), (120, 20))
        self.assertAlmostEqual(r["x"] + 60, 160, delta=1)
        self.assertTrue(self.near(r["color"], (255, 240, 200)))
        # Free resize: drag the bottom-right corner down only -> taller, same width
        self.page.keyboard.press("Escape")
        self.page.locator(".redact-overlay").first.click()
        h = self.page.locator(".redact-overlay.active-selected .handle-se").bounding_box()
        self.page.mouse.move(h["x"] + 6, h["y"] + 6)
        self.page.mouse.down()
        self.page.mouse.move(h["x"] + 6, h["y"] + 40, steps=5)
        self.page.mouse.up()
        r2 = self.items()[0]
        self.assertAlmostEqual(r2["width"], 120, delta=1)
        self.assertGreater(r2["height"], 30)
        # White fill from the presets, applied to the selected box
        self.page.click('.redact-presets .eraser-preset[data-color="#ffffff"]')
        self.assertEqual(self.items()[0]["color"], "#ffffff")
        out = self.save("e2e-redact-fill")
        self.assertNotIn("Erase", fitz.open(out)[0].get_text())

    def test_saved_card(self):
        self.open_pdf(self.sample)
        self.add_text("Card")
        self.save("e2e-card")
        self.assertEqual(self.page.inner_text("#saveResultTitle"), "Signed PDF saved")
        self.assertEqual(self.page.inner_text("#saveResultName"), "e2e-card.pdf")
        self.assertRegex(self.page.inner_text("#saveResultSize"), r"\d+ (B|KB|MB)")
        self.assertTrue(self.page.get_attribute("#saveResultOpen", "href").startswith("blob:"))
        self.assertEqual(self.page.get_attribute("#saveResultDownload", "download"), "e2e-card.pdf")
        self.assertTrue(self.page.locator("#statusAlert").is_hidden())
        with self.page.expect_download() as dl:
            self.page.click("#saveResultDownload")
        self.assertEqual(dl.value.suggested_filename, "e2e-card.pdf")
        self.page.click("#saveResultClose")
        self.page.wait_for_selector("#saveResultCard.hidden", state="attached")

    def test_copy_check_mark_and_paste_on_another_page(self):
        self.open_pdf(self.sample)
        self.assertTrue(self.page.locator("#toolPasteBtn").is_hidden())
        self.page.click("#toolMarkBtn")
        self.page.mouse.click(*self.page_point(78, 640))
        self.page.keyboard.press("Escape")
        self.page.keyboard.press("Meta+C")
        self.assertTrue(self.page.locator("#toolPasteBtn").is_visible())
        self.page.click("#nextPageBtn")
        self.page.keyboard.press("Meta+V")
        items = self.items()
        self.assertEqual([(i["page"], i.get("shape")) for i in items], [(1, "check"), (2, "check")])
        # Another page: lands exactly where the original is
        self.assertEqual((items[1]["x"], items[1]["y"]), (round(items[0]["x"]), round(items[0]["y"])))
        self.assertIsNot(items[0]["strokes"], items[1]["strokes"])
        out = self.save("e2e-paste-mark")
        doc = fitz.open(out)
        self.assertEqual(len(doc[0].get_drawings()), 1)
        self.assertEqual(len(doc[1].get_drawings()), 1)
        self.assertEqual(len(doc[2].get_drawings()), 0)
        doc.close()

    def test_copy_paste_and_cut_text(self):
        self.open_pdf(self.sample)
        self.add_text("Copied")
        self.page.mouse.click(*self.page_point(500, 760))  # deselect, leave the text field
        self.page.locator(".signature-overlay").first.click()
        self.page.keyboard.press("Meta+C")
        self.page.keyboard.press("Meta+V")
        self.page.keyboard.press("Meta+V")
        items = self.items()
        self.assertEqual([i["text"] for i in items], ["Copied"] * 3)
        # Same page: each paste is nudged so copies don't hide each other
        self.assertEqual(items[1]["x"] - items[0]["x"], 12)
        self.assertEqual(items[2]["x"] - items[0]["x"], 24)
        self.assertEqual(len({i["id"] for i in items}), 3)
        # The paste is selected; cut removes it and it can be pasted back
        self.page.keyboard.press("Meta+X")
        self.assertEqual(len(self.items()), 2)
        self.page.keyboard.press("Meta+V")
        self.assertEqual(len(self.items()), 3)
        # Undo removes a paste like any other placement
        self.page.keyboard.press("Meta+Z")
        self.assertEqual(len(self.items()), 2)
        out = self.save("e2e-paste-text")
        self.assertEqual(fitz.open(out)[0].get_text().count("Copied"), 2)

    def test_copy_from_menu_and_paste_here(self):
        self.open_pdf(self.sample)
        self.add_text("Menu")
        self.page.mouse.click(*self.page_point(500, 760))
        # Right-click on empty page offers nothing until something is copied
        self.page.mouse.click(*self.page_point(300, 500), button="right")
        self.assertEqual(self.page.locator(".item-context-menu").count(), 0)
        self.page.locator(".signature-overlay").first.click(button="right")
        self.page.click(".item-context-menu .ctx-item >> text=Copy")
        self.page.mouse.click(*self.page_point(300, 500), button="right")
        self.page.click(".item-context-menu .ctx-item >> text=Paste here")
        pasted = self.items()[-1]
        self.assertAlmostEqual(pasted["x"] + pasted["width"] / 2, 300, delta=2)
        self.assertAlmostEqual(pasted["y"] + pasted["height"] / 2, 500, delta=2)
        # Toolbar Paste button does the same as Cmd+V
        self.page.click("#toolPasteBtn")
        self.assertEqual(len(self.items()), 3)

    def test_draw_signature_and_place_it(self):
        self.open_pdf(self.sample)
        self.page.click("#toolNewSigBtn")
        self.page.wait_for_selector("#sigStudioModal:not(.hidden)")
        box = self.page.locator("#sigCanvas").bounding_box()
        self.page.mouse.move(box["x"] + 40, box["y"] + 150)
        self.page.mouse.down()
        for i in range(30):
            self.page.mouse.move(box["x"] + 40 + i * 12, box["y"] + 150 - (i % 5) * 15)
        self.page.mouse.up()
        self.page.click("#saveSigModalBtn")
        self.page.wait_for_selector("#sigStudioModal.hidden", state="attached")
        self.assertEqual(len(self.items()), 1)
        self.assertGreater(self.page.locator("#signatureTrayContainer img").count(), 0)
        out = self.save("e2e-signature")
        self.assertEqual(len(fitz.open(out)[0].get_images()), 1)

    def test_blank_signature_is_refused(self):
        self.open_pdf(self.sample)
        self.page.click("#toolNewSigBtn")
        self.page.click("#saveSigModalBtn")
        self.assertIn("Draw your signature", self.page.inner_text("#sigModalHint"))
        self.assertEqual(self.items(), [])

    def test_undo_redo_and_delete(self):
        self.open_pdf(self.sample)
        self.add_text("One")
        self.page.mouse.click(*self.page_point(500, 760))
        self.assertEqual([i["text"] for i in self.items()], ["One"])
        # First undo reverts the typing (one step per editing session), the second removes the box
        self.page.keyboard.press("Meta+Z")
        self.assertEqual([i["text"] for i in self.items()], ["Your text"])
        self.page.keyboard.press("Meta+Z")
        self.assertEqual(self.items(), [])
        self.page.keyboard.press("Meta+Shift+Z")
        self.page.keyboard.press("Meta+Shift+Z")
        self.assertEqual([i["text"] for i in self.items()], ["One"])
        # Select it on the stage and delete with the keyboard
        self.page.locator(".signature-overlay").first.click()
        self.page.keyboard.press("Backspace")
        self.assertEqual(len(self.items()), 0)

    def test_save_is_disabled_until_something_is_placed(self):
        self.open_pdf(self.sample)
        self.assertTrue(self.page.is_disabled("#processActionBtn"))
        self.add_text("Now")
        self.assertTrue(self.page.is_enabled("#processActionBtn"))
        self.page.keyboard.press("Escape")
        self.page.locator(".signature-overlay").first.click()
        self.page.keyboard.press("Backspace")
        self.assertTrue(self.page.is_disabled("#processActionBtn"))

    def test_long_document_loads_later_pages_on_demand(self):
        path = make_pdf(os.path.join(self.fixtures, "long.pdf"), pages=25)
        self.open_pdf(path)
        self.assertEqual(self.page.locator(".thumb-card").count(), 25)
        self.page.locator(".thumb-card").nth(24).scroll_into_view_if_needed()
        self.page.locator(".thumb-card").nth(24).click()
        self.assertEqual(self.page.inner_text("#currentPageNum"), "25")
        self.page.wait_for_function("document.getElementById('pdfPageImg').src.startsWith('data:image/')"
                                    " && window.appStore.state.document.pagePreviews[24]")
        self.page.wait_for_function("document.querySelectorAll('.thumb-card')[24].querySelector('img').src.startsWith('data:')")
        self.add_text("Last page")
        out = self.save("e2e-long")
        doc = fitz.open(out)
        self.assertEqual(len(doc), 25)
        self.assertIn("Last page", doc[24].get_text())
        self.assertNotIn("Last page", doc[0].get_text())

    def test_rotated_page_item_lands_where_it_was_placed(self):
        path = make_pdf(os.path.join(self.fixtures, "rotated.pdf"), pages=1, rotation=90)
        self.open_pdf(path)
        dims = self.page.evaluate("window.appStore.state.document.pageDimensions[0]")
        self.assertEqual((dims["width"], dims["height"]), (792, 612))
        self.add_text("Rotated")
        item = self.items()[0]
        out = self.save("e2e-rotated")
        page = fitz.open(out)[0]
        word = [w for w in page.get_text("words") if w[4] == "Rotated"][0]
        x0, y0, x1, y1 = fitz.Rect(word[:4]) * page.rotation_matrix
        self.assertAlmostEqual(min(x0, x1), item["x"], delta=3)
        self.assertGreater(abs(x1 - x0), abs(y1 - y0))

    def test_encrypted_pdf_asks_for_password(self):
        path = make_pdf(os.path.join(self.fixtures, "locked.pdf"), pages=2, password="open-sesame")
        self.page.set_input_files("#pdfFileInput", path)
        self.page.wait_for_selector("#passwordSection:not(.hidden)")
        self.page.fill("#pdfPasswordInput", "open-sesame")
        self.page.dispatch_event("#pdfPasswordInput", "change")
        self.page.wait_for_selector("#pdfCanvasContainer:not(.hidden)")
        self.assertEqual(self.page.locator(".thumb-card").count(), 2)
        self.add_text("Unlocked")
        out = self.save("e2e-locked")
        self.assertIn("Unlocked", fitz.open(out)[0].get_text())
        # The 401 for the first, password-less attempt is expected
        self.errors = [e for e in self.errors if "401" not in e]

    def test_text_file_opens_signs_and_downloads_as_pdf(self):
        path = os.path.join(self.fixtures, "terms.txt")
        with open(path, "w") as f:
            f.write("Terms of service\n\nBy signing you agree.")
        self.open_pdf(path)
        self.assertEqual(self.page.inner_text("#docName"), "terms.txt")
        self.assertIn("from TXT", self.page.inner_text("#docMeta"))
        self.add_text("Agreed")
        # No custom name: the download is named after the document, with a .pdf extension
        before = set(os.listdir(self.output_dir))
        with self.page.expect_download() as dl:
            self.page.click("#processActionBtn")
        self.assertEqual(dl.value.suggested_filename, "sign_terms.pdf")
        self.page.wait_for_selector("#saveResultCard:not(.hidden)")
        new = set(os.listdir(self.output_dir)) - before
        self.assertEqual(len(new), 1)
        text = fitz.open(os.path.join(self.output_dir, new.pop()))[0].get_text()
        self.assertIn("Terms of service", text)
        self.assertIn("Agreed", text)

    def test_image_opens_as_a_page(self):
        from PIL import Image
        path = os.path.join(self.fixtures, "receipt.png")
        Image.new("RGB", (600, 900), (250, 250, 250)).save(path)
        self.open_pdf(path)
        dims = self.page.evaluate("window.appStore.state.document.pageDimensions[0]")
        self.assertAlmostEqual(dims["width"] / dims["height"], 600 / 900, places=2)
        self.assertIn("from PNG", self.page.inner_text("#docMeta"))

    def test_unsupported_file_shows_why(self):
        path = os.path.join(self.fixtures, "setup.exe")
        with open(path, "wb") as f:
            f.write(b"MZ")
        self.page.set_input_files("#pdfFileInput", path)
        self.page.wait_for_function("document.getElementById('statusAlert').textContent.includes('.exe')")
        self.assertTrue(self.page.is_visible("#emptyStageNotice"))
        self.errors = [e for e in self.errors if "415" not in e]

    def test_merge_accepts_other_formats(self):
        txt = os.path.join(self.fixtures, "cover.txt")
        with open(txt, "w") as f:
            f.write("Cover letter")
        pdf = make_pdf(os.path.join(self.fixtures, "body.pdf"), pages=1, label="Body")
        self.page.click('.rail-btn[data-mode="merge"]')
        self.page.set_input_files("#mergeFileInput", [txt, pdf])
        self.page.wait_for_function("window.appStore.state.merge.files.length === 2 && window.appStore.state.merge.files.every(f => f.fileId)")
        # Uploads finish in any order; put the cover letter first
        names = self.page.evaluate("window.appStore.state.merge.files.map(f => f.filename)")
        out = self.save("e2e-mixed-merge")
        texts = [p.get_text().strip() for p in fitz.open(out)]
        self.assertEqual(len(texts), 2)
        self.assertEqual(texts[names.index("cover.txt")], "Cover letter")
        self.assertEqual(texts[names.index("body.pdf")], "Body 1")

    def test_duplicate_mode(self):
        self.open_pdf(self.sample)
        self.page.click('.rail-btn[data-mode="duplicate"]')
        self.page.fill("#dupPagesInput", "2")
        self.page.fill("#dupCountInput", "3")
        out = self.save("e2e-dup")
        self.assertEqual([p.get_text().strip() for p in fitz.open(out)], ["Page 2"] * 3)

    def test_remove_mode_thumbnails_and_field_stay_in_sync(self):
        self.open_pdf(self.sample)
        # The × toggles only exist in remove mode
        self.assertTrue(self.page.locator(".thumb-remove-btn").first.is_hidden())
        self.page.click('.rail-btn[data-mode="remove"]')
        self.assertTrue(self.page.is_disabled("#processActionBtn"))

        self.page.locator(".thumb-card").nth(1).locator(".thumb-remove-btn").click()
        self.assertEqual(self.page.input_value("#removePagesInput"), "2")
        self.assertEqual(self.page.inner_text("#currentPageNum"), "1")  # marking doesn't navigate
        self.assertIn("marked-remove", self.page.get_attribute(".thumb-card >> nth=1", "class"))
        self.assertIn("keeping 2 of 3", self.page.inner_text("#removeSummary"))

        # Delete marks the page on screen
        self.page.locator(".thumb-card").nth(2).click()
        self.page.keyboard.press("Delete")
        self.assertEqual(self.page.input_value("#removePagesInput"), "2-3")
        self.assertIn("marked-remove", self.page.get_attribute("#pdfCanvasContainer", "class"))

        # Typing replaces the marks; every page is refused before reaching the server
        self.page.fill("#removePagesInput", "1-3")
        self.assertTrue(self.page.is_disabled("#processActionBtn"))
        self.assertIn("Keep at least one", self.page.inner_text("#removeSummary"))
        self.page.fill("#removePagesInput", "9")
        self.assertTrue(self.page.is_disabled("#processActionBtn"))
        self.assertIn("pages 1–3", self.page.inner_text("#removeSummary"))

        self.page.fill("#removePagesInput", "3,1")
        self.assertEqual(self.page.locator(".thumb-card.marked-remove").count(), 2)
        out = self.save("e2e-remove")
        self.assertEqual([p.get_text().strip() for p in fitz.open(out)], ["Page 2"])

        # Marks only show in remove mode
        self.page.click('.rail-btn[data-mode="sign"]')
        self.assertEqual(self.page.locator(".thumb-card.marked-remove").count(), 0)

    def test_merge_mode(self):
        a = make_pdf(os.path.join(self.fixtures, "a.pdf"), pages=1, label="A")
        b = make_pdf(os.path.join(self.fixtures, "b.pdf"), pages=2, label="B")
        self.page.click('.rail-btn[data-mode="merge"]')
        self.page.set_input_files("#mergeFileInput", [a, b])
        self.page.wait_for_function("window.appStore.state.merge.files.length === 2 && window.appStore.state.merge.files.every(f => f.fileId)")
        out = self.save("e2e-merge")
        self.assertEqual([p.get_text().strip() for p in fitz.open(out)], ["A 1", "B 1", "B 2"])

    def test_leaving_merge_mode_restores_the_open_document(self):
        # Regression: merge mode took over the stage and other modes never gave it back, so the
        # open document vanished (empty merge queue) or signing drew over a merge file's page.
        self.open_pdf(self.sample)
        doc_src = self.page.get_attribute("#pdfPageImg", "src")
        self.page.click('.rail-btn[data-mode="merge"]')
        self.assertTrue(self.page.is_visible("#emptyStageNotice"))
        self.page.click('.rail-btn[data-mode="duplicate"]')
        self.assertTrue(self.page.is_visible("#pdfCanvasContainer"))
        self.assertTrue(self.page.is_hidden("#emptyStageNotice"))

        other = make_pdf(os.path.join(self.fixtures, "other.pdf"), pages=5, label="Other")
        self.page.click('.rail-btn[data-mode="merge"]')
        self.page.set_input_files("#mergeFileInput", other)
        self.page.wait_for_function("window.appStore.state.merge.files.length === 1")
        self.page.wait_for_function("document.getElementById('totalPagesNum').textContent === '5'")
        self.page.click('.rail-btn[data-mode="sign"]')
        self.page.wait_for_function(f"document.getElementById('pdfPageImg').src === {doc_src!r}")
        self.assertEqual(self.page.inner_text("#totalPagesNum"), "3")

    def test_clone_mode(self):
        self.open_pdf(self.sample)
        self.page.click('.rail-btn[data-mode="clone"]')
        out = self.save("e2e-clone")
        self.assertEqual(len(fitz.open(out)), 3)

    def test_theme_toggle_persists_across_reload(self):
        start = self.page.evaluate("document.body.className")
        self.page.click("#themeToggleBtn")
        toggled = self.page.evaluate("document.body.className")
        self.assertNotEqual(start, toggled)
        self.page.reload()
        self.page.wait_for_function("window.appStore !== undefined")
        self.assertEqual(self.page.evaluate("document.body.className"), toggled)

    def test_zoom_controls(self):
        self.open_pdf(self.sample)
        self.page.click("#zoomMenuBtn")
        self.page.click("#zoomInBtn")
        self.assertNotEqual(self.page.inner_text("#zoomVal"), "100%")
        self.page.click("#zoomMenuBtn")
        self.page.click("#zoomResetBtn")
        self.assertEqual(self.page.inner_text("#zoomVal"), "100%")

    def test_preview_modal_shows_every_page(self):
        self.open_pdf(self.sample)
        self.add_text("Preview me")
        self.page.click("#toolPreviewBtn")
        self.page.wait_for_selector("#previewPagesContainer:not(.hidden)")
        self.assertEqual(self.page.locator("#previewPagesContainer img").count(), 3)


if __name__ == "__main__":
    unittest.main()
