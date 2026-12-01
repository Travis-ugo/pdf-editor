import base64
import io
import json
import unittest
from unittest import mock

import fitz
from PIL import Image, ImageDraw, ImageFilter

from pdf_duplicator import signature_ai, web


def fake_photo(size=(800, 500)):
    """A 'phone photo': off-white paper with a shadow gradient, printed label, a signing line, blue ink."""
    w, h = size
    img = Image.new("RGB", size)
    px = img.load()
    for x in range(w):
        shade = int(235 - 50 * x / w)  # uneven lighting, darker on the right
        for y in range(h):
            px[x, y] = (shade, shade - 3, shade - 10)
    d = ImageDraw.Draw(img)
    d.text((40, 40), "Signature:", fill=(40, 40, 40))
    d.line([(150, 360), (650, 360)], fill=(60, 60, 60), width=2)  # printed signing line
    d.line([(200, 340), (260, 250), (300, 340), (360, 260), (420, 330), (560, 280)], fill=(20, 40, 150), width=6)
    return img.filter(ImageFilter.GaussianBlur(0.8))


def png_bytes(img):
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def decode(data_url):
    return Image.open(io.BytesIO(base64.b64decode(data_url.split(",", 1)[1])))


class CutOutTests(unittest.TestCase):
    def test_paper_becomes_transparent_and_ink_is_kept(self):
        out = signature_ai.cut_out_signature(fake_photo(), box=(0.24, 0.48, 0.72, 0.70))
        self.assertEqual(out.mode, "RGBA")
        alpha = out.getchannel("A")
        # Trimmed to the strokes (much smaller than the 800x500 photo) ...
        self.assertLess(out.width, 450)
        # ... with mostly transparent paper and some solid ink.
        values = list(alpha.getdata())
        self.assertGreater(sum(v == 0 for v in values) / len(values), 0.5)
        self.assertGreater(sum(v == 255 for v in values), 200)
        # Ink keeps its blue tint.
        r, g, b, _ = out.getpixel(next((x, y) for y in range(out.height) for x in range(out.width)
                                       if alpha.getpixel((x, y)) == 255))
        self.assertGreater(b, r)

    def test_shadowed_paper_is_not_ink(self):
        # Blank paper with a strong lighting gradient: nothing should survive.
        img = Image.new("L", (400, 200))
        img.putdata([int(240 - 90 * (i % 400) / 400) for i in range(400 * 200)])
        with self.assertRaises(signature_ai.SignatureAIError):
            signature_ai.cut_out_signature(img.convert("RGB"))

    def test_printed_signing_line_is_removed(self):
        img = Image.new("RGB", (600, 200), "white")
        ImageDraw.Draw(img).line([(0, 150), (600, 150)], fill="black", width=2)
        ImageDraw.Draw(img).line([(100, 140), (200, 40), (300, 140)], fill="black", width=5)
        out = signature_ai.cut_out_signature(img)
        # Trimmed to the strokes, not the full-width line.
        self.assertLess(out.width, 260)

    def test_pdf_page_is_rendered(self):
        doc = fitz.open()
        doc.new_page()
        p2 = doc.new_page()
        p2.draw_line((100, 400), (300, 300), color=(0, 0, 0), width=4)
        data = doc.tobytes()
        img = signature_ai.load_image(data, "signed.pdf", page=2)
        self.assertEqual(img.mode, "RGB")
        self.assertGreater(img.width, 1000)


class LocateTests(unittest.TestCase):
    def fake_response(self, text, stop_reason="end_turn"):
        block = mock.Mock(type="text", text=text)
        return mock.Mock(content=[block], stop_reason=stop_reason)

    def locate(self, response):
        client = mock.Mock()
        client.beta.messages.create.return_value = response
        with mock.patch("anthropic.Anthropic", return_value=client):
            result = signature_ai.locate_signature(fake_photo())
        return result, client.beta.messages.create.call_args.kwargs

    def test_box_is_parsed_and_normalised(self):
        box, kwargs = self.locate(self.fake_response(
            json.dumps({"found": True, "box": {"left": 0.7, "top": 0.5, "right": 0.25, "bottom": 1.4}})))
        self.assertEqual(box, (0.25, 0.5, 0.7, 1.0))  # swapped edges sorted, clamped to the image
        self.assertEqual(kwargs["model"], signature_ai.MODEL)
        self.assertEqual(kwargs["output_config"]["format"]["type"], "json_schema")
        self.assertEqual(kwargs["messages"][0]["content"][0]["type"], "image")

    def test_not_found(self):
        with self.assertRaisesRegex(signature_ai.SignatureAIError, "No handwritten signature"):
            self.locate(self.fake_response(json.dumps({"found": False, "box": None})))

    def test_refusal(self):
        with self.assertRaisesRegex(signature_ai.SignatureAIError, "declined"):
            self.locate(self.fake_response("", stop_reason="refusal"))


class EndpointTests(unittest.TestCase):
    def setUp(self):
        self.client = web.app.test_client()

    def post(self, **form):
        form.setdefault("file", (io.BytesIO(png_bytes(fake_photo())), "photo.png"))
        return self.client.post("/api/extract-signature", data=form, content_type="multipart/form-data")

    def test_ai_box_is_used_and_returned(self):
        with mock.patch.dict("os.environ", {"ANTHROPIC_API_KEY": "test"}), \
             mock.patch.object(signature_ai, "locate_signature", return_value=(0.24, 0.48, 0.72, 0.70)) as loc:
            res = self.post()
        self.assertEqual(res.status_code, 200, res.get_json())
        body = res.get_json()
        self.assertTrue(body["ai_used"])
        self.assertEqual(body["box"], [0.24, 0.48, 0.72, 0.70])
        self.assertEqual(decode(body["data_url"]).mode, "RGBA")
        loc.assert_called_once()

    def test_passing_box_back_skips_claude(self):
        with mock.patch.object(signature_ai, "locate_signature") as loc:
            res = self.post(box=json.dumps([0.24, 0.48, 0.72, 0.70]), sensitivity="80")
        self.assertEqual(res.status_code, 200, res.get_json())
        self.assertFalse(res.get_json()["ai_used"])
        loc.assert_not_called()

    def test_without_api_key_falls_back_to_whole_image(self):
        with mock.patch.dict("os.environ", {}, clear=True), \
             mock.patch.object(signature_ai, "locate_signature") as loc:
            res = self.post()
        self.assertEqual(res.status_code, 200, res.get_json())
        body = res.get_json()
        self.assertFalse(body["ai_used"])
        self.assertIn("No Claude API key", body["note"])
        self.assertEqual(decode(body["data_url"]).mode, "RGBA")
        loc.assert_not_called()

    def test_no_signature_found(self):
        with mock.patch.dict("os.environ", {"ANTHROPIC_API_KEY": "test"}), \
             mock.patch.object(signature_ai, "locate_signature",
                               side_effect=signature_ai.SignatureAIError("No handwritten signature was found in this image.")):
            res = self.post()
        self.assertEqual(res.status_code, 422)

    def test_preview_returns_upright_image(self):
        # A photo stored sideways with an EXIF "rotate 90" tag comes back upright.
        img = fake_photo((300, 200))
        exif = Image.Exif()
        exif[0x0112] = 6
        buf = io.BytesIO()
        img.save(buf, "JPEG", exif=exif)
        res = self.post(file=(io.BytesIO(buf.getvalue()), "phone.jpg"), preview="1")
        self.assertEqual(res.status_code, 200, res.get_json())
        self.assertEqual(decode(res.get_json()["image"]).size, (200, 300))

    def test_user_crop_is_used_exactly(self):
        # Ink just outside the crop must not leak in (AI boxes are padded, user crops are not).
        img = Image.new("RGB", (1000, 400), "white")
        d = ImageDraw.Draw(img)
        d.line([(100, 300), (300, 100), (480, 300)], fill="black", width=6)   # inside the crop
        d.line([(520, 100), (900, 300)], fill="black", width=6)               # just outside it
        box = json.dumps([0.0, 0.0, 0.5, 1.0])
        res = self.post(file=(io.BytesIO(png_bytes(img)), "s.png"), box=box, exact_box="1")
        exact = decode(res.get_json()["data_url"])
        res = self.post(file=(io.BytesIO(png_bytes(img)), "s.png"), box=box)
        padded = decode(res.get_json()["data_url"])
        self.assertLess(exact.width, 400)
        self.assertGreater(padded.width, exact.width)

    def test_missing_file(self):
        res = self.client.post("/api/extract-signature", data={})
        self.assertEqual(res.status_code, 400)

    def test_bad_box(self):
        res = self.post(box="[1,2]")
        self.assertEqual(res.status_code, 400)


if __name__ == "__main__":
    unittest.main()
