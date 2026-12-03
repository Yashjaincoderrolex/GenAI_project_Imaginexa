"""Pydantic request and response schemas for Pixora API."""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.config import DIMENSION_PRESETS, STYLE_PRESETS

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Name must be at least 2 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if not EMAIL_REGEX.match(cleaned):
            raise ValueError("Please enter a valid email address.")
        return cleaned


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: str) -> str:
        return v.strip().lower()


class UserResponse(BaseModel):
    id: str
    name: str
    email: str
    created_at: str


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class GenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=3, max_length=1000)
    style: str = Field(default="Realistic")
    dimension: str = Field(default="Square")
    negative_prompt: str = Field(default="", max_length=500)
    enhance_prompt: bool = Field(default=False)
    count: int = Field(default=1, ge=1, le=2)
    seed: int | None = Field(default=None, ge=0, le=2_147_483_647)

    @field_validator("prompt")
    @classmethod
    def clean_prompt(cls, v: str) -> str:
        cleaned = " ".join(v.strip().split())
        if len(cleaned) < 3:
            raise ValueError("Prompt must contain at least 3 characters.")
        return cleaned

    @field_validator("style")
    @classmethod
    def validate_style(cls, v: str) -> str:
        if v not in STYLE_PRESETS:
            allowed = ", ".join(STYLE_PRESETS.keys())
            raise ValueError(f"Unsupported style '{v}'. Allowed: {allowed}")
        return v

    @field_validator("dimension")
    @classmethod
    def validate_dimension(cls, v: str) -> str:
        if v not in DIMENSION_PRESETS:
            allowed = ", ".join(DIMENSION_PRESETS.keys())
            raise ValueError(f"Unsupported dimension '{v}'. Allowed: {allowed}")
        return v


class EnhancePromptRequest(BaseModel):
    prompt: str = Field(..., min_length=3, max_length=800)
    style: str = Field(default="Realistic")

    @field_validator("style")
    @classmethod
    def validate_style(cls, v: str) -> str:
        if v not in STYLE_PRESETS:
            return "Realistic"
        return v


class ImageRecordResponse(BaseModel):
    id: str
    user_id: str | None
    prompt: str
    enhanced_prompt: str
    negative_prompt: str
    style: str
    dimension: str
    width: int
    height: int
    image_url: str
    provider: str
    model_name: str
    seed: int
    generation_time_ms: int
    is_favorite: bool
    created_at: str


class GenerateResponse(BaseModel):
    images: list[ImageRecordResponse]
    provider_mode: Literal["hosted", "local"]
    notice: str | None = None
