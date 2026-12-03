"""Style-aware prompt enhancement helper for Pixora."""

from __future__ import annotations

import re

from app.config import STYLE_PRESETS

QUALITY_BOOSTERS = [
    "balanced composition",
    "rich atmospheric depth",
    "high visual clarity",
]

LEADING_COMMAND_RE = re.compile(
    r"^(?:please\s+)?(?:generate|create|draw|make|paint|render|show(?:\s+me)?)\s+"
    r"(?:(?:an?\s+)?(?:image|picture|photo|artwork|illustration|drawing)\s+(?:of\s+)?)?",
    re.IGNORECASE,
)


def clean_subject_prompt(prompt: str) -> str:
    """Normalize whitespace and strip leading imperative prefixes like 'generate a ...'."""
    normalized = " ".join(prompt.strip().split())
    stripped = LEADING_COMMAND_RE.sub("", normalized).strip(" .")
    return stripped if len(stripped) >= 3 else normalized


def enhance_prompt(prompt: str, style: str, use_enhancer: bool = True) -> str:
    """Build an enriched, non-duplicated prompt tailored to the selected artistic style."""
    base = clean_subject_prompt(prompt)
    preset = STYLE_PRESETS.get(style, STYLE_PRESETS["Realistic"])
    style_suffix = preset["prompt_suffix"]
    lowered = base.lower()

    additions: list[str] = []
    for token in style_suffix.split(", "):
        if token.lower() not in lowered:
            additions.append(token)

    if use_enhancer:
        for booster in QUALITY_BOOSTERS:
            if booster not in lowered:
                additions.append(booster)

        if any(word in lowered for word in ("city", "street", "building", "skyline")):
            if "architectural perspective" not in lowered:
                additions.append("architectural perspective, volumetric light rays")
        elif any(word in lowered for word in ("forest", "mountain", "ocean", "sunset", "sky")):
            if "scenic horizon" not in lowered:
                additions.append("scenic horizon, golden-hour ambience")
        elif any(word in lowered for word in ("portrait", "character", "hero", "boy", "girl", "person")):
            if "expressive focal subject" not in lowered:
                additions.append("expressive focal subject, sharp focus")

    if not additions:
        return base
    return f"{base}, {', '.join(additions)}"
