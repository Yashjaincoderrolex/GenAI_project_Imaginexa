"""Application configuration for Pixora by Vision Forge."""

from __future__ import annotations

import os
from pathlib import Path
from dataclasses import dataclass

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv(env_path: Path) -> None:
    """Load simple KEY=VALUE pairs from a .env file if present."""
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


_load_dotenv(BASE_DIR / ".env")


@dataclass(frozen=True)
class Settings:
    app_name: str = os.getenv("APP_NAME", "Pixora")
    team_name: str = os.getenv("TEAM_NAME", "Vision Forge")
    app_env: str = os.getenv("APP_ENV", "development")
    host: str = os.getenv("HOST", "127.0.0.1")
    port: int = int(os.getenv("PORT", "8000"))

    jwt_secret_key: str = os.getenv(
        "JWT_SECRET_KEY", "pixora-vision-forge-dev-secret-change-in-production"
    )
    jwt_algorithm: str = os.getenv("JWT_ALGORITHM", "HS256")
    jwt_expire_minutes: int = int(os.getenv("JWT_EXPIRE_MINUTES", "1440"))

    ai_provider: str = os.getenv("AI_PROVIDER", "auto").lower()
    allow_local_fallback: bool = os.getenv("ALLOW_LOCAL_FALLBACK", "true").lower() in {
        "1",
        "true",
        "yes",
    }

    hf_api_token: str = os.getenv("HF_API_TOKEN", "")
    hf_model_id: str = os.getenv("HF_MODEL_ID", "black-forest-labs/FLUX.1-schnell")
    stability_api_key: str = os.getenv("STABILITY_API_KEY", "")
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")

    data_dir: Path = Path(os.getenv("DATA_DIR", str(BASE_DIR / "data")))
    cloudinary_cloud_name: str = os.getenv("CLOUDINARY_CLOUD_NAME", "")
    cloudinary_api_key: str = os.getenv("CLOUDINARY_API_KEY", "")
    cloudinary_api_secret: str = os.getenv("CLOUDINARY_API_SECRET", "")

    @property
    def db_path(self) -> Path:
        return self.data_dir / "pixora.db"

    @property
    def images_dir(self) -> Path:
        return self.data_dir / "images"

    @property
    def samples_dir(self) -> Path:
        return self.data_dir / "samples"


settings = Settings()

STYLE_PRESETS = {
    "Realistic": {
        "id": "Realistic",
        "label": "Realistic",
        "description": "Photorealistic lighting, sharp details, natural depth of field",
        "prompt_suffix": "photorealistic, ultra detailed, 8k, natural cinematic lighting, DSLR photography",
        "badge_color": "#0ea5e9",
    },
    "Anime": {
        "id": "Anime",
        "label": "Anime",
        "description": "Vibrant cel-shaded Japanese animation style with expressive color",
        "prompt_suffix": "anime style, Studio Ghibli and Makoto Shinkai inspired, cel shaded, vibrant colors, crisp linework",
        "badge_color": "#ec4899",
    },
    "3D Art": {
        "id": "3D Art",
        "label": "3D Art",
        "description": "Sculpted 3D render with global illumination and tactile materials",
        "prompt_suffix": "3D octane render, Pixar and Unreal Engine 5 style, global illumination, soft shadows, subsurface scattering",
        "badge_color": "#8b5cf6",
    },
    "Digital Painting": {
        "id": "Digital Painting",
        "label": "Digital Painting",
        "description": "Expressive brushstrokes, rich painterly texture, concept-art mood",
        "prompt_suffix": "digital painting, artstation concept art, textured brushstrokes, dramatic chiaroscuro, rich palette",
        "badge_color": "#f59e0b",
    },
    "Fantasy": {
        "id": "Fantasy",
        "label": "Fantasy",
        "description": "Ethereal atmosphere, magical glow, mythical worldbuilding",
        "prompt_suffix": "epic fantasy illustration, ethereal glow, mystical atmosphere, intricate details, enchanting lighting",
        "badge_color": "#10b981",
    },
    "Cartoon": {
        "id": "Cartoon",
        "label": "Cartoon",
        "description": "Playful stylized shapes, bold outlines, cheerful saturation",
        "prompt_suffix": "modern cartoon illustration, bold clean outlines, playful stylized proportions, vivid flat shading",
        "badge_color": "#f97316",
    },
}

DIMENSION_PRESETS = {
    "Square": {
        "id": "Square",
        "label": "Square (1:1)",
        "ratio": "1:1",
        "width": 768,
        "height": 768,
        "description": "Balanced framing for avatars, icons, and social feeds",
    },
    "Portrait": {
        "id": "Portrait",
        "label": "Portrait (3:4)",
        "ratio": "3:4",
        "width": 576,
        "height": 768,
        "description": "Tall vertical framing for posters, characters, and mobile",
    },
    "Landscape": {
        "id": "Landscape",
        "label": "Landscape (16:9)",
        "ratio": "16:9",
        "width": 896,
        "height": 512,
        "description": "Wide cinematic framing for scenes, banners, and wallpapers",
    },
}
