"""Image generation, prompt enhancement, and sample gallery router."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from app.config import DIMENSION_PRESETS, STYLE_PRESETS, settings
from app.database import get_db
from app.schemas import (
    EnhancePromptRequest,
    GenerateRequest,
    GenerateResponse,
    ImageRecordResponse,
)
from app.security import get_optional_user
from app.services.ai_provider import (
    generate_image,
    resolve_active_provider,
    synthesize_local_artwork,
)
from app.services.prompt_enhancer import enhance_prompt
from app.services.storage import save_image_bytes

router = APIRouter(prefix="/api", tags=["Generation"])

SAMPLE_PROMPTS = [
    {
        "id": "sample-cyberpunk-city",
        "title": "Neon Metropolis",
        "prompt": "A futuristic city with flying cars, neon lights, and a beautiful sunset.",
        "style": "Realistic",
        "dimension": "Landscape",
        "seed": 10421,
    },
    {
        "id": "sample-anime-shrine",
        "title": "Celestial Sky Shrine",
        "prompt": "An anime mountain shrine overlooking glowing clouds at twilight with lanterns.",
        "style": "Anime",
        "dimension": "Square",
        "seed": 20884,
    },
    {
        "id": "sample-3d-cosmos",
        "title": "Orbital Sanctum",
        "prompt": "Minimalist 3D geometric spheres floating above a reflective neon grid in space.",
        "style": "3D Art",
        "dimension": "Square",
        "seed": 31907,
    },
    {
        "id": "sample-fantasy-fjord",
        "title": "Emerald Aurora Fjord",
        "prompt": "A mystical forest valley and glowing emerald aurora over tranquil mountain water.",
        "style": "Fantasy",
        "dimension": "Portrait",
        "seed": 45112,
    },
]


def ensure_sample_images() -> None:
    """Generate and cache static sample images for the Home page showcase."""
    settings.samples_dir.mkdir(parents=True, exist_ok=True)
    for item in SAMPLE_PROMPTS:
        target = settings.samples_dir / f"{item['id']}.png"
        if not target.is_file():
            dim = DIMENSION_PRESETS[item["dimension"]]
            raw = synthesize_local_artwork(
                item["prompt"],
                item["style"],
                dim["width"],
                dim["height"],
                item["seed"],
            )
            save_image_bytes(raw, item["id"], directory=settings.samples_dir)


@router.get("/config")
def get_app_config() -> dict[str, Any]:
    """Return non-sensitive application metadata, styles, dimensions, and provider mode."""
    provider = resolve_active_provider()
    return {
        "app_name": settings.app_name,
        "team_name": settings.team_name,
        "provider_mode": "local" if provider == "local" else "hosted",
        "active_provider": provider,
        "styles": list(STYLE_PRESETS.values()),
        "dimensions": list(DIMENSION_PRESETS.values()),
    }


@router.get("/samples")
def get_samples() -> list[dict[str, Any]]:
    """Return curated sample creations for the Home showcase."""
    ensure_sample_images()
    return [
        {
            **item,
            "image_url": f"/samples/{item['id']}.png",
        }
        for item in SAMPLE_PROMPTS
    ]


@router.post("/enhance-prompt")
def enhance_prompt_endpoint(payload: EnhancePromptRequest) -> dict[str, str]:
    """Return a style-aware enhanced version of the user's prompt."""
    return {
        "original_prompt": payload.prompt,
        "enhanced_prompt": enhance_prompt(payload.prompt, payload.style, use_enhancer=True),
        "style": payload.style,
    }


@router.post("/generate", response_model=GenerateResponse, status_code=status.HTTP_201_CREATED)
async def generate_images_endpoint(
    payload: GenerateRequest,
    current_user: dict[str, Any] | None = Depends(get_optional_user),
) -> GenerateResponse:
    """Generate one or two images from a text prompt and persist metadata."""
    dim_cfg = DIMENSION_PRESETS[payload.dimension]
    final_prompt = enhance_prompt(
        payload.prompt, payload.style, use_enhancer=payload.enhance_prompt
    )

    records: list[ImageRecordResponse] = []
    notices: list[str] = []
    provider_mode: str = "local"

    for idx in range(payload.count):
        seed_arg = (payload.seed + idx) if payload.seed is not None else None
        try:
            result = await generate_image(
                raw_prompt=payload.prompt,
                enhanced_prompt=final_prompt,
                style=payload.style,
                dimension=payload.dimension,
                seed=seed_arg,
            )
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Image generation failed: {exc}",
            ) from exc

        image_id = str(uuid.uuid4())
        filename = save_image_bytes(result.image_bytes, image_id)
        created_at = datetime.now(timezone.utc).isoformat()
        user_id = current_user["id"] if current_user else None

        with get_db() as conn:
            conn.execute(
                """
                INSERT INTO images (
                    id, user_id, prompt, enhanced_prompt, negative_prompt,
                    style, dimension, width, height, filename,
                    provider, model_name, seed, generation_time_ms,
                    is_favorite, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
                """,
                (
                    image_id,
                    user_id,
                    payload.prompt,
                    final_prompt,
                    payload.negative_prompt,
                    payload.style,
                    payload.dimension,
                    dim_cfg["width"],
                    dim_cfg["height"],
                    filename,
                    result.provider,
                    result.model_name,
                    result.seed,
                    result.generation_time_ms,
                    created_at,
                ),
            )

        provider_mode = result.mode
        if result.notice and result.notice not in notices:
            notices.append(result.notice)

        records.append(
            ImageRecordResponse(
                id=image_id,
                user_id=user_id,
                prompt=payload.prompt,
                enhanced_prompt=final_prompt,
                negative_prompt=payload.negative_prompt,
                style=payload.style,
                dimension=payload.dimension,
                width=dim_cfg["width"],
                height=dim_cfg["height"],
                image_url=f"/api/images/{image_id}/file",
                provider=result.provider,
                model_name=result.model_name,
                seed=result.seed,
                generation_time_ms=result.generation_time_ms,
                is_favorite=False,
                created_at=created_at,
            )
        )

    return GenerateResponse(
        images=records,
        provider_mode=provider_mode,  # type: ignore[arg-type]
        notice=notices[0] if notices else None,
    )
