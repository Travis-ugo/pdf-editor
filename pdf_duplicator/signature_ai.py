"""
Take a signature out of a photo or scan: Claude finds where the handwritten signature is, then
Pillow turns the paper around it transparent and keeps only the ink.

Claude only does the *finding* (a bounding box). The cut-out itself is done locally, so changing
the sensitivity afterwards re-runs only the local step and costs nothing -- the client sends the
box back and we skip the API call.

Needs ANTHROPIC_API_KEY (or another credential the Anthropic SDK picks up). Without one, or with
use_ai=False, the whole image is treated as the signature area, which works fine for a photo
that is already just the signature.
"""
import base64
import io
import os
from typing import Optional

import fitz
from PIL import Image, ImageChops, ImageFilter, ImageOps

MODEL = os.environ.get("SIGNATURE_AI_MODEL", "claude-opus-5-5")
# What we send to Claude: long side capped so the upload stays small and the box maps back exactly.
_AI_MAX_SIDE = 1568
# Final PNG: big enough to stay crisp on a page, small enough for IndexedDB/library storage.
_OUT_MAX_SIDE = 1200

_PROMPT = """This image is a photo or scan that should contain a handwritten signature.
Find the single most prominent handwritten signature (if there are several, pick the largest one).

Give its bounding box as fractions of the image width and height (0 = left/top edge, 1 = right/bottom
edge). Box only the handwritten ink strokes: leave out printed text, labels such as "Signature:",
the printed signing line, stamps and dates. Keep the box tight but do not clip any stroke.

If there is no handwritten signature, set found to false."""


_BOX_SCHEMA = {
    "type": "object",
    "properties": {k: {"type": "number"} for k in ("left", "top", "right", "bottom")},
    "required": ["left", "top", "right", "bottom"],
    "additionalProperties": False,
}
_SCHEMA = {
    "type": "object",
    "properties": {"found": {"type": "boolean"}, "box": {"anyOf": [_BOX_SCHEMA, {"type": "null"}]}},
    "required": ["found", "box"],
    "additionalProperties": False,
}


class SignatureAIError(Exception):
    """A user-facing problem (no signature found, API not configured, refusal, ...)."""


def ai_available():
    """True when an Anthropic credential is configured in the environment."""
    return bool(os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"))


def load_image(data, filename="", page=1):
    """
    Opens image bytes (PNG/JPEG/HEIC-less formats Pillow reads) or a PDF (renders `page`, 1-based)
    as an upright RGB image.
    """
    is_pdf = data[:5] == b"%PDF-" or filename.lower().endswith(".pdf")
    if is_pdf:
        doc = fitz.open(stream=data, filetype="pdf")
        try:
            if doc.needs_pass:
                raise SignatureAIError("This PDF is password-protected. Unlock it first.")
            index = min(max(int(page) - 1, 0), doc.page_count - 1)
            pix = doc[index].get_pixmap(matrix=fitz.Matrix(3, 3), alpha=False)  # ~216 dpi
            img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        finally:
            doc.close()
        return img
    try:
        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img)  # phone photos are often stored sideways
    except Exception:
        raise SignatureAIError("Couldn't read that file. Use a PNG, JPEG or PDF.")
    if img.mode in ("RGBA", "LA", "P"):
        # Flatten transparency onto white so "transparent" doesn't read as black ink.
        img = img.convert("RGBA")
        white = Image.new("RGBA", img.size, (255, 255, 255, 255))
        img = Image.alpha_composite(white, img)
    return img.convert("RGB")


def locate_signature(img):
    """
    Asks Claude where the signature is. Returns (left, top, right, bottom) as 0..1 fractions.
    Raises SignatureAIError when nothing is found or the API can't be used.
    """
    try:
        import anthropic
        from pydantic import BaseModel, Field
    except ImportError:
        raise SignatureAIError("The 'anthropic' package isn't installed (pip install anthropic).")

    class Box(BaseModel):
        left: float = Field(description="Left edge, fraction of image width")
        top: float = Field(description="Top edge, fraction of image height")
        right: float = Field(description="Right edge, fraction of image width")
        bottom: float = Field(description="Bottom edge, fraction of image height")

    class SignatureLocation(BaseModel):
        found: bool
        box: Optional[Box] = None

    small = img.copy()
    small.thumbnail((_AI_MAX_SIDE, _AI_MAX_SIDE))
    buf = io.BytesIO()
    small.save(buf, "JPEG", quality=90)
    b64 = base64.standard_b64encode(buf.getvalue()).decode("ascii")

    client = anthropic.Anthropic()
    try:
        response = client.beta.messages.create(
            model=MODEL,
            max_tokens=4000,
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": _SCHEMA}},
            # If the model declines, retry on a fallback model inside the same call.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            messages=[{
                "role": "user",
                "content": [
                    {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": b64}},
                    {"type": "text", "text": _PROMPT},
                ],
            }],
        )
    except anthropic.AuthenticationError:
        raise SignatureAIError("Your Claude API key was rejected. Check ANTHROPIC_API_KEY.")
    except anthropic.PermissionDeniedError:
        raise SignatureAIError("Your Claude API key doesn't have access to this model.")
    except anthropic.RateLimitError:
        raise SignatureAIError("Claude is rate-limiting requests right now. Try again in a minute.")
    except anthropic.APIStatusError as e:
        raise SignatureAIError(f"Claude API error ({e.status_code}): {e.message}")
    except anthropic.APIConnectionError:
        raise SignatureAIError("Couldn't reach the Claude API. Check your internet connection.")

    if response.stop_reason == "refusal":
        raise SignatureAIError("Claude declined to process this image.")
    text = next((b.text for b in response.content if b.type == "text"), "")
    try:
        result = SignatureLocation.model_validate_json(text)
    except ValueError:
        raise SignatureAIError("Claude returned an unexpected answer. Try again.")
    if not result.found or result.box is None:
        raise SignatureAIError("No handwritten signature was found in this image.")

    b = result.box
    left, right = sorted((_clamp01(b.left), _clamp01(b.right)))
    top, bottom = sorted((_clamp01(b.top), _clamp01(b.bottom)))
    if right - left < 0.01 or bottom - top < 0.01:
        raise SignatureAIError("No handwritten signature was found in this image.")
    return left, top, right, bottom


def _clamp01(v):
    return min(max(float(v), 0.0), 1.0)


def cut_out_signature(img, box=None, sensitivity=50, pad=True):
    """
    Turns the paper inside `box` (0..1 fractions; None = whole image) transparent and returns the
    ink as a tightly-trimmed RGBA image in a single, clean ink color.

    sensitivity 0..100: higher keeps fainter strokes (and more paper noise); lower is stricter.
    pad: widen the box a little (for AI boxes); False uses it exactly (a crop the user drew).
    """
    w, h = img.size
    if box:
        left, top, right, bottom = box
        # Pad the AI box a little: model boxes are approximate and clipping a stroke looks worse
        # than a little extra paper (which becomes transparent anyway).
        pad_x, pad_y = ((right - left) * 0.06, (bottom - top) * 0.10) if pad else (0, 0)
        crop = (
            int(max(0, (left - pad_x) * w)), int(max(0, (top - pad_y) * h)),
            int(min(w, (right + pad_x) * w)), int(min(h, (bottom + pad_y) * h)),
        )
        img = img.crop(crop)

    gray = img.convert("L")
    cw, ch = gray.size

    # Estimate the local paper brightness (handles shadows and uneven lighting in phone photos):
    # a max filter removes thin ink strokes, then a blur smooths the result. Done on a downscaled
    # copy for speed.
    scale = max(1, max(cw, ch) // 400)
    small = gray.resize((max(1, cw // scale), max(1, ch // scale)))
    k = max(3, (min(small.size) // 12) | 1)
    paper = small.filter(ImageFilter.MaxFilter(min(k, 31))).filter(ImageFilter.GaussianBlur(k))
    paper = paper.resize((cw, ch))

    # How much darker than the surrounding paper each pixel is (0 = paper).
    darkness = ImageChops.subtract(paper, gray)

    sensitivity = min(max(float(sensitivity), 0.0), 100.0)
    threshold = 70 - sensitivity * 0.6  # 70 (strict) .. 10 (keeps faint strokes)
    ramp = 40.0
    alpha = darkness.point(lambda v: 0 if v <= threshold else min(255, int((v - threshold) * 255 / ramp)))
    alpha = _drop_ruled_lines(alpha)

    bbox = alpha.point(lambda v: 255 if v > 60 else 0).getbbox()
    if not bbox:
        raise SignatureAIError("No ink was found. Try raising the sensitivity.")

    ink = _ink_color(img, alpha)
    out = Image.new("RGBA", (cw, ch), ink + (0,))
    out.putalpha(alpha)

    pad = 6
    out = out.crop((max(0, bbox[0] - pad), max(0, bbox[1] - pad), min(cw, bbox[2] + pad), min(ch, bbox[3] + pad)))
    out.thumbnail((_OUT_MAX_SIDE, _OUT_MAX_SIDE), Image.LANCZOS)
    return out


def _drop_ruled_lines(alpha):
    """Clears printed signing lines: rows where ink spans most of the width are a ruler, not a pen."""
    w, h = alpha.size
    if w < 40:
        return alpha
    solid = alpha.point(lambda v: 255 if v > 128 else 0)
    data = list(solid.getdata())
    out = list(alpha.getdata())
    for y in range(h):
        row = data[y * w:(y + 1) * w]
        if sum(1 for v in row if v) > 0.7 * w:
            out[y * w:(y + 1) * w] = [0] * w
    cleaned = Image.new("L", alpha.size)
    cleaned.putdata(out)
    return cleaned


def _ink_color(img, alpha):
    """Median color of the strongest ink pixels, so blue ink stays blue but paper tint is gone."""
    pixels = [p for p, a in zip(img.getdata(), alpha.getdata()) if a >= 200]
    if len(pixels) < 10:
        return (0, 0, 0)
    step = max(1, len(pixels) // 5000)
    pixels = pixels[::step]
    rgb = tuple(sorted(c[i] for c in pixels)[len(pixels) // 2] for i in range(3))
    # Photos wash colors out; darken a bit so the result reads as pen ink, not pencil.
    return tuple(int(c * 0.75) for c in rgb)


def to_data_url(rgba):
    buf = io.BytesIO()
    rgba.save(buf, "PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def preview_data_url(data, filename="", page=1, max_side=1600):
    """The image as the cut-out sees it (upright, PDF page rendered), for drawing a crop box on."""
    img = load_image(data, filename, page)
    img.thumbnail((max_side, max_side))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=85)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def extract_signature(data, filename="", page=1, box=None, sensitivity=50, use_ai=True, exact_box=False):
    """
    Full pipeline. Returns dict(data_url, box, ai_used, note). Pass back a previous `box` to re-run
    the cut-out at a new sensitivity without calling Claude again; exact_box=True for a crop the
    user drew (used as-is, no padding).
    """
    img = load_image(data, filename, page)
    ai_used = False
    note = None
    if box is None and use_ai:
        if ai_available():
            box = locate_signature(img)
            ai_used = True
        else:
            # No key: still remove the paper, just without finding the signature first. Works well
            # when the photo is cropped to the signature; printed text in the frame is kept.
            note = ("No Claude API key set, so the whole image was used. "
                    "Crop the photo to just the signature for a clean result.")
    rgba = cut_out_signature(img, box, sensitivity, pad=not exact_box)
    return {"data_url": to_data_url(rgba), "box": list(box) if box else None, "ai_used": ai_used, "note": note}
