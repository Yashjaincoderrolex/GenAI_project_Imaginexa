"""AI Image Generation provider layer with real Diffusion APIs (Pollinations, AI Horde, HuggingFace, Stability, OpenAI) and Local Synthesizer fallback."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import io
import random
import time
from dataclasses import dataclass
from urllib.parse import quote

import httpx
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from app.config import DIMENSION_PRESETS, settings


@dataclass
class GeneratedImageResult:
    image_bytes: bytes
    provider: str
    model_name: str
    seed: int
    generation_time_ms: int
    mode: str  # "hosted" | "local"
    notice: str | None = None


def _pick_palette(prompt: str, style: str, rng: random.Random) -> dict[str, tuple[int, int, int]]:
    """Choose harmonious sky, accent, foreground, and glow colors from prompt keywords."""
    p = prompt.lower()

    if any(k in p for k in ("neon", "cyberpunk", "futuristic", "sci-fi", "laser", "synth")):
        palette = {
            "sky_top": (12, 10, 38),
            "sky_mid": (46, 16, 101),
            "sky_horizon": (236, 72, 153),
            "accent": (34, 211, 238),
            "glow": (244, 114, 182),
            "fg_dark": (10, 12, 28),
            "fg_mid": (30, 27, 75),
        }
    elif any(k in p for k in ("sunset", "sunrise", "golden", "autumn", "desert", "warm")):
        palette = {
            "sky_top": (30, 27, 75),
            "sky_mid": (190, 24, 93),
            "sky_horizon": (251, 146, 60),
            "accent": (253, 224, 71),
            "glow": (251, 191, 36),
            "fg_dark": (24, 15, 32),
            "fg_mid": (69, 26, 48),
        }
    elif any(k in p for k in ("ocean", "sea", "water", "underwater", "beach", "lake")):
        palette = {
            "sky_top": (8, 47, 73),
            "sky_mid": (14, 116, 144),
            "sky_horizon": (103, 232, 249),
            "accent": (45, 212, 191),
            "glow": (186, 230, 253),
            "fg_dark": (6, 26, 44),
            "fg_mid": (12, 74, 110),
        }
    elif any(k in p for k in ("forest", "jungle", "nature", "tree", "meadow", "emerald")):
        palette = {
            "sky_top": (15, 41, 46),
            "sky_mid": (20, 83, 45),
            "sky_horizon": (163, 230, 53),
            "accent": (52, 211, 153),
            "glow": (217, 249, 157),
            "fg_dark": (9, 28, 22),
            "fg_mid": (22, 65, 46),
        }
    elif any(k in p for k in ("space", "galaxy", "cosmos", "nebula", "planet", "moon", "star")):
        palette = {
            "sky_top": (5, 5, 18),
            "sky_mid": (30, 27, 75),
            "sky_horizon": (124, 58, 237),
            "accent": (56, 189, 248),
            "glow": (232, 121, 249),
            "fg_dark": (7, 9, 22),
            "fg_mid": (24, 24, 58),
        }
    else:
        presets = [
            {
                "sky_top": (15, 23, 42),
                "sky_mid": (59, 7, 100),
                "sky_horizon": (56, 189, 248),
                "accent": (168, 85, 247),
                "glow": (125, 211, 252),
                "fg_dark": (12, 16, 34),
                "fg_mid": (30, 41, 82),
            },
            {
                "sky_top": (17, 24, 39),
                "sky_mid": (15, 118, 110),
                "sky_horizon": (245, 158, 11),
                "accent": (45, 212, 191),
                "glow": (253, 230, 138),
                "fg_dark": (15, 23, 35),
                "fg_mid": (31, 58, 72),
            },
        ]
        palette = rng.choice(presets)

    if style in ("Anime", "Cartoon"):
        def boost(rgb: tuple[int, int, int]) -> tuple[int, int, int]:
            return tuple(min(255, int(c * 1.12)) for c in rgb)

        palette = {
            **palette,
            "sky_horizon": boost(palette["sky_horizon"]),
            "accent": boost(palette["accent"]),
        }

    return palette


def _gradient_background(
    width: int,
    height: int,
    c1: tuple[int, int, int],
    c2: tuple[int, int, int],
    c3: tuple[int, int, int],
    horizon_ratio: float = 0.64,
) -> Image.Image:
    """Create a smooth 3-stop vertical sky gradient using NumPy."""
    y = np.linspace(0.0, 1.0, height, dtype=np.float32)[:, None]
    arr = np.zeros((height, width, 3), dtype=np.float32)

    top_mask = y <= horizon_ratio
    t1 = np.clip(y / max(horizon_ratio, 0.01), 0.0, 1.0)
    t2 = np.clip((y - horizon_ratio) / max(1.0 - horizon_ratio, 0.01), 0.0, 1.0)

    for ch in range(3):
        upper = c1[ch] * (1.0 - t1) + c2[ch] * t1
        lower = c2[ch] * (1.0 - t2) + c3[ch] * t2
        arr[:, :, ch] = np.where(top_mask, upper, lower)

    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")


def _draw_cityscape(
    base: Image.Image,
    palette: dict[str, tuple[int, int, int]],
    rng: random.Random,
    style: str,
    flying_cars: bool,
) -> None:
    """Render layered futuristic/urban skyline silhouettes with lit windows and light trails."""
    w, h = base.size
    horizon_y = int(h * 0.66)
    draw = ImageDraw.Draw(base, "RGBA")

    for layer_idx, (color, count, max_h_ratio) in enumerate(
        [(palette["fg_mid"], 16, 0.38), (palette["fg_dark"], 12, 0.48)]
    ):
        x = -10
        for _ in range(count):
            bw = rng.randint(int(w * 0.05), int(w * 0.13))
            bh = rng.randint(int(h * 0.10), int(h * max_h_ratio))
            top_y = horizon_y - bh
            outline = (15, 23, 42, 230) if style in ("Anime", "Cartoon") else None
            draw.rectangle(
                [x, top_y, x + bw, h],
                fill=(*color, 245 if layer_idx else 210),
                outline=outline,
                width=2 if outline else 0,
            )

            win_color = (*palette["accent"], 190) if rng.random() > 0.4 else (*palette["glow"], 170)
            step_x = max(8, bw // 5)
            step_y = max(10, bh // 12)
            for wy in range(top_y + 10, horizon_y - 12, step_y):
                for wx in range(x + 6, x + bw - 8, step_x):
                    if rng.random() > 0.48:
                        draw.rectangle([wx, wy, wx + 4, wy + 5], fill=win_color)
            x += max(18, bw - rng.randint(4, 14))

    draw.rectangle([0, horizon_y, w, h], fill=(*palette["fg_dark"], 195))
    for _ in range(36):
        rx = rng.randint(0, w)
        ry = rng.randint(horizon_y + 8, h - 8)
        rw = rng.randint(18, 90)
        rc = palette["accent"] if rng.random() > 0.5 else palette["glow"]
        draw.line([(rx, ry), (rx + rw, ry)], fill=(*rc, 120), width=rng.randint(1, 3))

    if flying_cars:
        for _ in range(10):
            cy = rng.randint(int(h * 0.25), horizon_y - 20)
            cx = rng.randint(int(w * 0.08), int(w * 0.85))
            trail = rng.randint(40, 120)
            tc = palette["accent"] if rng.random() > 0.5 else palette["glow"]
            draw.line([(cx - trail, cy), (cx, cy)], fill=(*tc, 180), width=3)
            draw.ellipse([cx - 6, cy - 3, cx + 6, cy + 3], fill=(255, 255, 255, 235))


def _draw_mountains_and_water(
    base: Image.Image,
    palette: dict[str, tuple[int, int, int]],
    rng: random.Random,
    style: str,
) -> None:
    """Render layered mountain ridges and water/valley foreground."""
    w, h = base.size
    horizon_y = int(h * 0.65)
    draw = ImageDraw.Draw(base, "RGBA")

    for layer_idx, (color, base_y, amp) in enumerate(
        [
            (palette["fg_mid"], int(h * 0.62), int(h * 0.22)),
            (palette["fg_dark"], int(h * 0.68), int(h * 0.16)),
        ]
    ):
        points = [(0, h), (0, base_y)]
        segments = 8
        for i in range(1, segments):
            px = int(w * i / segments)
            py = base_y - rng.randint(int(amp * 0.2), amp)
            points.append((px, py))
        points.extend([(w, base_y), (w, h)])
        outline = (15, 23, 42, 230) if style in ("Anime", "Cartoon") else None
        draw.polygon(points, fill=(*color, 235 if layer_idx else 195), outline=outline)

    draw.rectangle([0, horizon_y, w, h], fill=(*palette["fg_dark"], 175))
    for i in range(28):
        ry = horizon_y + int((h - horizon_y) * (i / 28))
        span = int(w * (0.12 + 0.35 * (1 - i / 28)))
        cx = w // 2 + rng.randint(-40, 40)
        draw.line(
            [(cx - span // 2, ry), (cx + span // 2, ry)],
            fill=(*palette["glow"], 105),
            width=2,
        )


def _draw_3d_monoliths(
    base: Image.Image,
    palette: dict[str, tuple[int, int, int]],
    rng: random.Random,
) -> None:
    """Render shaded 3D spheres and floating geometric forms."""
    w, h = base.size
    draw = ImageDraw.Draw(base, "RGBA")

    horizon_y = int(h * 0.66)
    draw.rectangle([0, horizon_y, w, h], fill=(*palette["fg_dark"], 200))
    for i in range(-6, 7):
        top_x = w // 2 + i * 32
        bot_x = w // 2 + i * 110
        draw.line([(top_x, horizon_y), (bot_x, h)], fill=(*palette["accent"], 75), width=1)
    for row in range(1, 8):
        ry = horizon_y + int(((row / 8) ** 1.6) * (h - horizon_y))
        draw.line([(0, ry), (w, ry)], fill=(*palette["accent"], 65), width=1)

    for _ in range(3):
        r = rng.randint(int(min(w, h) * 0.08), int(min(w, h) * 0.17))
        cx = rng.randint(r + 30, w - r - 30)
        cy = rng.randint(int(h * 0.25), int(h * 0.62))
        for step in range(r, 0, -3):
            t = 1.0 - (step / r)
            col = tuple(
                min(255, int(palette["fg_mid"][c] * (1 - t) + palette["accent"][c] * t))
                for c in range(3)
            )
            offset = int(t * r * 0.28)
            draw.ellipse(
                [cx - step - offset // 2, cy - step - offset // 2, cx + step - offset // 2, cy + step - offset // 2],
                fill=(*col, 240),
            )
        draw.ellipse(
            [cx - r // 2, cy - r // 2, cx - r // 6, cy - r // 6],
            fill=(255, 255, 255, 190),
        )


def _apply_style_postprocess(
    image: Image.Image, style: str, rng: random.Random
) -> Image.Image:
    """Apply style-specific finishing pass (grain, brushstrokes, cel contrast, vignette)."""
    w, h = image.size
    arr = np.asarray(image, dtype=np.float32)

    if style == "Realistic":
        np_rng = np.random.default_rng(rng.randint(0, 99999))
        grain = np_rng.normal(0.0, 4.5, size=(h, w, 1)).astype(np.float32)
        arr = arr + grain
    elif style == "Digital Painting":
        x_idx = np.arange(w, dtype=np.float32)[None, :]
        y_idx = np.arange(h, dtype=np.float32)[:, None]
        weave = (np.sin(x_idx * 0.6) + np.cos(y_idx * 0.6)) * 4.0
        arr = arr + weave[:, :, None]
    elif style == "Cartoon":
        arr = np.round(arr / 24.0) * 24.0
    elif style == "Anime":
        mean = arr.mean(axis=2, keepdims=True)
        arr = mean + (arr - mean) * 1.18

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx - w / 2.0) / (w / 2.0)
    ny = (yy - h / 2.0) / (h / 2.0)
    vignette = 1.0 - 0.24 * np.clip(nx**2 + ny**2, 0.0, 1.4)
    arr = arr * vignette[:, :, None]

    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    if style == "Digital Painting":
        out = out.filter(ImageFilter.SMOOTH_MORE)
    return out


def synthesize_local_artwork(
    prompt: str, style: str, width: int, height: int, seed: int
) -> bytes:
    """Offline fallback artwork generator when external AI services are unavailable."""
    rng = random.Random(seed)
    palette = _pick_palette(prompt, style, rng)

    img = _gradient_background(
        width,
        height,
        palette["sky_top"],
        palette["sky_mid"],
        palette["sky_horizon"],
    )

    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay, "RGBA")

    orb_r = int(min(width, height) * rng.uniform(0.11, 0.18))
    orb_x = int(width * rng.uniform(0.28, 0.72))
    orb_y = int(height * rng.uniform(0.24, 0.48))
    for mult, alpha in [(2.6, 28), (1.9, 50), (1.35, 95), (1.0, 225)]:
        rr = int(orb_r * mult)
        col = palette["glow"] if mult > 1.0 else (255, 250, 240)
        draw.ellipse([orb_x - rr, orb_y - rr, orb_x + rr, orb_y + rr], fill=(*col, alpha))

    p_low = prompt.lower()
    star_count = 95 if any(k in p_low for k in ("space", "night", "fantasy", "magic", "neon")) else 42
    for _ in range(star_count):
        sx = rng.randint(0, width - 1)
        sy = rng.randint(0, int(height * 0.62))
        sr = rng.choice([1, 1, 2, 3])
        sa = rng.randint(110, 240)
        sc = palette["accent"] if rng.random() > 0.72 else (255, 255, 255)
        draw.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(*sc, sa))

    for _ in range(5):
        cx = rng.randint(0, width)
        cy = rng.randint(int(height * 0.12), int(height * 0.50))
        cw = rng.randint(int(width * 0.25), int(width * 0.55))
        ch = rng.randint(int(height * 0.05), int(height * 0.14))
        draw.ellipse(
            [cx - cw // 2, cy - ch // 2, cx + cw // 2, cy + ch // 2],
            fill=(*palette["glow"], 34),
        )

    overlay = overlay.filter(ImageFilter.GaussianBlur(radius=3))
    img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")

    if any(k in p_low for k in ("city", "urban", "building", "cyberpunk", "futuristic", "neon", "street")):
        _draw_cityscape(
            img,
            palette,
            rng,
            style,
            flying_cars=any(k in p_low for k in ("flying", "car", "futuristic", "cyberpunk", "sci-fi")),
        )
    elif style == "3D Art" or any(k in p_low for k in ("3d", "sphere", "abstract", "geometric", "robot")):
        _draw_3d_monoliths(img, palette, rng)
    else:
        _draw_mountains_and_water(img, palette, rng, style)

    if style in ("Fantasy", "Anime", "Cartoon"):
        fx = ImageDraw.Draw(img, "RGBA")
        for _ in range(28):
            px = rng.randint(10, width - 10)
            py = rng.randint(10, height - 10)
            pr = rng.randint(2, 6)
            fx.ellipse([px - pr, py - pr, px + pr, py + pr], fill=(*palette["accent"], 150))

    img = _apply_style_postprocess(img, style, rng)

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _validate_image_bytes(raw: bytes) -> bytes:
    """Verify returned bytes decode as a real image."""
    with Image.open(io.BytesIO(raw)) as img:
        img.verify()
    return raw


async def _call_pollinations(
    prompt: str, width: int, height: int, seed: int, negative_prompt: str = ""
) -> tuple[bytes, str]:
    """Generate a real diffusion image via Pollinations.ai (no API key required)."""
    encoded = quote(prompt, safe="")
    params = {
        "width": width,
        "height": height,
        "seed": seed,
        "nologo": "true",
        "enhance": "false",
    }
    if negative_prompt.strip():
        params["negative"] = negative_prompt.strip()

    url = f"https://image.pollinations.ai/prompt/{encoded}"
    last_error: Exception | None = None

    async with httpx.AsyncClient(timeout=60.0, follow_redirects=True) as client:
        for attempt in range(3):
            try:
                resp = await client.get(url, params=params)
                if resp.status_code == 200 and resp.headers.get("content-type", "").startswith("image/"):
                    return _validate_image_bytes(resp.content), "Pollinations-FLUX"
                last_error = RuntimeError(
                    f"Pollinations returned {resp.status_code}: {resp.text[:160]}"
                )
            except Exception as exc:
                last_error = exc
            if attempt < 2:
                await asyncio.sleep(1.5 * (attempt + 1))

    raise RuntimeError(f"Pollinations unavailable: {last_error}")


async def _call_aihorde(
    prompt: str, width: int, height: int, seed: int, negative_prompt: str = ""
) -> tuple[bytes, str]:
    """Generate a real Stable Diffusion image via AI Horde community cluster."""
    # AI Horde expects dimensions divisible by 64
    horde_w = max(512, (width // 64) * 64)
    horde_h = max(512, (height // 64) * 64)
    full_prompt = prompt if not negative_prompt.strip() else f"{prompt} ### {negative_prompt.strip()}"

    headers = {
        "apikey": "0000000000",
        "Client-Agent": "Pixora-VisionForge:1.0:pixora",
    }
    payload = {
        "prompt": full_prompt,
        "params": {
            "width": horde_w,
            "height": horde_h,
            "steps": 24,
            "n": 1,
            "seed": str(seed),
        },
        "nsfw": False,
        "censor_nsfw": True,
        "r2": True,
    }

    async with httpx.AsyncClient(timeout=60.0, follow_redirects=True) as client:
        submit = await client.post(
            "https://aihorde.net/api/v2/generate/async",
            headers=headers,
            json=payload,
        )
        if submit.status_code not in (200, 202):
            raise RuntimeError(f"AI Horde submit error ({submit.status_code}): {submit.text[:160]}")
        job_id = submit.json()["id"]

        for _ in range(25):
            await asyncio.sleep(2.0)
            check = await client.get(
                f"https://aihorde.net/api/v2/generate/check/{job_id}",
                headers=headers,
            )
            if check.status_code == 200 and check.json().get("done"):
                break
        else:
            raise RuntimeError("AI Horde generation timed out.")

        status_resp = await client.get(
            f"https://aihorde.net/api/v2/generate/status/{job_id}",
            headers=headers,
        )
        status_resp.raise_for_status()
        gens = status_resp.json().get("generations") or []
        if not gens:
            raise RuntimeError("AI Horde returned no generations.")
        img_url = gens[0]["img"]
        model_name = gens[0].get("model", "AI-Horde-SD")

        if img_url.startswith("http"):
            dl = await client.get(img_url)
            dl.raise_for_status()
            raw = dl.content
        else:
            raw = base64.b64decode(img_url)

        return _validate_image_bytes(raw), model_name


async def _call_huggingface(prompt: str, width: int, height: int, seed: int) -> tuple[bytes, str]:
    """Call Hugging Face Inference API for Stable Diffusion / FLUX."""
    model_id = settings.hf_model_id
    url = f"https://router.huggingface.co/hf-inference/models/{model_id}"
    headers = {"Authorization": f"Bearer {settings.hf_api_token}"}
    payload = {
        "inputs": prompt,
        "parameters": {"width": width, "height": height, "seed": seed},
    }
    async with httpx.AsyncClient(timeout=90.0) as client:
        resp = await client.post(url, headers=headers, json=payload)
        if resp.status_code != 200:
            raise RuntimeError(f"HuggingFace API error ({resp.status_code}): {resp.text[:200]}")
        return _validate_image_bytes(resp.content), model_id


async def _call_stability(prompt: str, width: int, height: int, seed: int) -> tuple[bytes, str]:
    """Call Stability AI v2beta image generation API."""
    url = "https://api.stability.ai/v2beta/stable-image/generate/core"
    headers = {
        "Authorization": f"Bearer {settings.stability_api_key}",
        "Accept": "image/*",
    }
    aspect = "1:1"
    if width > height:
        aspect = "16:9"
    elif height > width:
        aspect = "3:4"

    files = {
        "prompt": (None, prompt),
        "aspect_ratio": (None, aspect),
        "seed": (None, str(seed)),
        "output_format": (None, "png"),
    }
    async with httpx.AsyncClient(timeout=90.0) as client:
        resp = await client.post(url, headers=headers, files=files)
        if resp.status_code != 200:
            raise RuntimeError(f"Stability API error ({resp.status_code}): {resp.text[:200]}")
        return _validate_image_bytes(resp.content), "stable-image-core"


async def _call_openai(prompt: str, width: int, height: int) -> tuple[bytes, str]:
    """Call OpenAI Images API (dall-e-3)."""
    size = "1024x1024"
    if width > height:
        size = "1792x1024"
    elif height > width:
        size = "1024x1792"

    headers = {"Authorization": f"Bearer {settings.openai_api_key}"}
    payload = {
        "model": "dall-e-3",
        "prompt": prompt,
        "size": size,
        "response_format": "b64_json",
        "n": 1,
    }
    async with httpx.AsyncClient(timeout=90.0) as client:
        resp = await client.post(
            "https://api.openai.com/v1/images/generations", headers=headers, json=payload
        )
        if resp.status_code != 200:
            raise RuntimeError(f"OpenAI API error ({resp.status_code}): {resp.text[:200]}")
        data = resp.json()
        b64 = data["data"][0]["b64_json"]
        return _validate_image_bytes(base64.b64decode(b64)), "dall-e-3"


def resolve_active_provider() -> str:
    """Determine the configured AI provider without exposing secret keys."""
    pref = settings.ai_provider
    if pref == "local":
        return "local"
    if pref == "pollinations":
        return "pollinations"
    if pref == "aihorde":
        return "aihorde"
    if pref == "huggingface" and settings.hf_api_token:
        return "huggingface"
    if pref == "stability" and settings.stability_api_key:
        return "stability"
    if pref == "openai" and settings.openai_api_key:
        return "openai"
    if pref == "auto":
        if settings.hf_api_token:
            return "huggingface"
        if settings.stability_api_key:
            return "stability"
        if settings.openai_api_key:
            return "openai"
        return "pollinations"
    return "local"


async def _run_single_provider(
    provider: str,
    enhanced_prompt: str,
    width: int,
    height: int,
    seed: int,
    negative_prompt: str,
) -> tuple[bytes, str]:
    if provider == "huggingface":
        return await _call_huggingface(enhanced_prompt, width, height, seed)
    if provider == "stability":
        return await _call_stability(enhanced_prompt, width, height, seed)
    if provider == "openai":
        return await _call_openai(enhanced_prompt, width, height)
    if provider == "pollinations":
        return await _call_pollinations(enhanced_prompt, width, height, seed, negative_prompt)
    if provider == "aihorde":
        return await _call_aihorde(enhanced_prompt, width, height, seed, negative_prompt)
    raise ValueError(f"Unknown remote provider: {provider}")


async def generate_image(
    raw_prompt: str,
    enhanced_prompt: str,
    style: str,
    dimension: str,
    seed: int | None = None,
    negative_prompt: str = "",
) -> GeneratedImageResult:
    """Generate an image matching the prompt using real AI diffusion APIs, with offline fallback."""
    dim_cfg = DIMENSION_PRESETS[dimension]
    width, height = dim_cfg["width"], dim_cfg["height"]

    if seed is None:
        digest = hashlib.sha256(f"{raw_prompt}:{style}:{time.time_ns()}".encode()).hexdigest()
        seed = int(digest[:8], 16) % 2_147_483_647

    start = time.perf_counter()
    primary = resolve_active_provider()
    notice: str | None = None

    if primary != "local":
        candidates = [primary]
        if settings.ai_provider == "auto":
            for backup in ("pollinations", "aihorde"):
                if backup not in candidates:
                    candidates.append(backup)

        errors: list[str] = []
        for candidate in candidates:
            try:
                img_bytes, model_name = await _run_single_provider(
                    candidate, enhanced_prompt, width, height, seed, negative_prompt
                )
                elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
                if candidate != primary:
                    notice = f"Primary provider '{primary}' was busy; generated via {candidate} ({model_name})."
                return GeneratedImageResult(
                    image_bytes=img_bytes,
                    provider=candidate,
                    model_name=model_name,
                    seed=seed,
                    generation_time_ms=elapsed_ms,
                    mode="hosted",
                    notice=notice,
                )
            except Exception as exc:
                errors.append(f"{candidate}: {exc}")

        if not settings.allow_local_fallback:
            raise RuntimeError(" | ".join(errors))
        notice = f"Remote AI providers unavailable ({'; '.join(errors)}); rendered with offline fallback."

    img_bytes = synthesize_local_artwork(raw_prompt, style, width, height, seed)
    elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
    return GeneratedImageResult(
        image_bytes=img_bytes,
        provider="pixora-local-synthesizer",
        model_name="VisionForge-ArtSynth-v1",
        seed=seed,
        generation_time_ms=elapsed_ms,
        mode="local",
        notice=notice,
    )
