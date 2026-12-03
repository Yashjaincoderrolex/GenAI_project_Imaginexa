"""Image storage and format conversion service for Pixora."""

from __future__ import annotations

import io
from pathlib import Path
from typing import Literal

from PIL import Image

from app.config import settings


def save_image_bytes(image_bytes: bytes, image_id: str, directory: Path | None = None) -> str:
    """Validate, normalize to PNG, and persist generated image bytes to disk."""
    target_dir = directory or settings.images_dir
    target_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{image_id}.png"
    target_path = target_dir / filename

    with Image.open(io.BytesIO(image_bytes)) as img:
        rgb = img.convert("RGB")
        rgb.save(target_path, format="PNG", optimize=True)

    return filename


def get_image_path(filename: str, directory: Path | None = None) -> Path:
    """Resolve a stored image filename safely inside the configured image directory."""
    target_dir = (directory or settings.images_dir).resolve()
    safe_name = Path(filename).name
    resolved = (target_dir / safe_name).resolve()
    if resolved.parent != target_dir:
        raise ValueError("Invalid image filename.")
    return resolved


def delete_image_file(filename: str, directory: Path | None = None) -> bool:
    """Delete an image file from disk if it exists."""
    path = get_image_path(filename, directory=directory)
    if path.is_file():
        path.unlink()
        return True
    return False


def convert_image_for_download(
    filename: str, fmt: Literal["png", "jpeg"], directory: Path | None = None
) -> tuple[bytes, str, str]:
    """Read a stored image and encode it in the requested download format."""
    path = get_image_path(filename, directory=directory)
    if not path.is_file():
        raise FileNotFoundError(f"Image file '{filename}' not found.")

    with Image.open(path) as img:
        rgb = img.convert("RGB")
        buffer = io.BytesIO()
        if fmt == "jpeg":
            rgb.save(buffer, format="JPEG", quality=94, optimize=True)
            return buffer.getvalue(), "image/jpeg", "jpg"
        rgb.save(buffer, format="PNG", optimize=True)
        return buffer.getvalue(), "image/png", "png"
