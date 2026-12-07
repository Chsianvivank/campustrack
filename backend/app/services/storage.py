"""Secure image upload validation, Pillow metadata extraction, and storage."""

import hashlib
import io
import json
import time
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from fastapi import HTTPException, UploadFile, status
from PIL import Image, UnidentifiedImageError

from app.config import get_settings

settings = get_settings()

ALLOWED_FORMATS = {
    "JPEG": ("jpg", "image/jpeg"),
    "PNG": ("png", "image/png"),
    "WEBP": ("webp", "image/webp"),
}

COLOR_PALETTE = {
    "black": (20, 20, 25),
    "white": (240, 240, 245),
    "gray": (130, 135, 145),
    "silver": (195, 200, 210),
    "blue": (45, 95, 210),
    "navy": (25, 45, 110),
    "red": (205, 45, 50),
    "green": (40, 150, 85),
    "yellow": (235, 195, 45),
    "orange": (230, 125, 35),
    "brown": (125, 80, 50),
    "purple": (130, 65, 185),
    "pink": (225, 125, 165),
}


def _nearest_color_name(rgb: Tuple[int, int, int]) -> str:
    r, g, b = rgb
    best_name = "neutral"
    best_dist = float("inf")
    for name, (cr, cg, cb) in COLOR_PALETTE.items():
        dist = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2
        if dist < best_dist:
            best_dist = dist
            best_name = name
    return best_name


def extract_image_metadata(raw_bytes: bytes, mime_type: str) -> Dict[str, Any]:
    """Extract deterministic visual metadata using Pillow (dimensions, dominant color, average hash)."""
    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            width, height = img.size
            rgb = img.convert("RGB")
            small = rgb.resize((32, 32))
            get_px = lambda im: list(im.get_flattened_data() if hasattr(im, "get_flattened_data") else im.getdata())
            pixels = get_px(small)
            avg_r = sum(p[0] for p in pixels) // len(pixels)
            avg_g = sum(p[1] for p in pixels) // len(pixels)
            avg_b = sum(p[2] for p in pixels) // len(pixels)
            # Sample center crop for object color (reduces background bias)
            center = rgb.crop((width // 4, height // 4, max(width // 4 + 1, 3 * width // 4), max(height // 4 + 1, 3 * height // 4)))
            c_small = center.resize((16, 16))
            c_pixels = get_px(c_small)
            c_r = sum(p[0] for p in c_pixels) // len(c_pixels)
            c_g = sum(p[1] for p in c_pixels) // len(c_pixels)
            c_b = sum(p[2] for p in c_pixels) // len(c_pixels)

            # 8x8 grayscale dHash-like average hash
            gray = rgb.convert("L").resize((8, 8))
            g_pixels = get_px(gray)
            g_mean = sum(g_pixels) / len(g_pixels)
            ahash = "".join("1" if px >= g_mean else "0" for px in g_pixels)

            return {
                "width": width,
                "height": height,
                "aspect_ratio": round(width / max(1, height), 2),
                "dominant_color": _nearest_color_name((c_r, c_g, c_b)),
                "overall_color": _nearest_color_name((avg_r, avg_g, avg_b)),
                "center_rgb": [c_r, c_g, c_b],
                "ahash": ahash,
                "mime_type": mime_type,
                "sha256_prefix": hashlib.sha256(raw_bytes).hexdigest()[:12],
            }
    except Exception:
        return {"mime_type": mime_type}


def hamming_similarity(hash_a: str, hash_b: str) -> float:
    if not hash_a or not hash_b or len(hash_a) != len(hash_b):
        return 0.0
    same = sum(1 for a, b in zip(hash_a, hash_b) if a == b)
    return same / len(hash_a)


def _upload_to_cloudinary(raw_bytes: bytes, filename: str) -> Optional[str]:
    """Upload image to Cloudinary via signed REST API if configured."""
    if not settings.has_cloudinary:
        return None
    import base64

    timestamp = str(int(time.time()))
    public_id = f"campustrack/{Path(filename).stem}"
    to_sign = f"public_id={public_id}&timestamp={timestamp}{settings.CLOUDINARY_API_SECRET}"
    signature = hashlib.sha1(to_sign.encode("utf-8")).hexdigest()

    b64_data = base64.b64encode(raw_bytes).decode("ascii")
    payload = urllib.parse.urlencode(
        {
            "file": f"data:image/jpeg;base64,{b64_data}",
            "api_key": settings.CLOUDINARY_API_KEY,
            "timestamp": timestamp,
            "public_id": public_id,
            "signature": signature,
        }
    ).encode("utf-8")

    url = f"https://api.cloudinary.com/v1_1/{settings.CLOUDINARY_CLOUD_NAME}/image/upload"
    req = urllib.request.Request(url, data=payload, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return data.get("secure_url")
    except Exception:
        return None


async def validate_and_store_upload(file: UploadFile) -> Tuple[str, Dict[str, Any], bytes, str]:
    """Validate image magic bytes, size limit, extract metadata, and save securely."""
    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image exceeds maximum allowed size of {settings.MAX_UPLOAD_MB} MB.",
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img.verify()
        with Image.open(io.BytesIO(raw_bytes)) as img:
            fmt = (img.format or "").upper()
    except (UnidentifiedImageError, Exception):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid image file. Only JPEG, PNG, and WEBP images are accepted.",
        )

    if fmt not in ALLOWED_FORMATS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Please upload JPEG, PNG, or WEBP.",
        )

    ext, mime_type = ALLOWED_FORMATS[fmt]
    metadata = extract_image_metadata(raw_bytes, mime_type)

    filename = f"{uuid.uuid4().hex}.{ext}"
    cloud_url = _upload_to_cloudinary(raw_bytes, filename)
    if cloud_url:
        return cloud_url, metadata, raw_bytes, mime_type

    dest = settings.upload_path / filename
    dest.write_bytes(raw_bytes)
    return f"/uploads/{filename}", metadata, raw_bytes, mime_type
