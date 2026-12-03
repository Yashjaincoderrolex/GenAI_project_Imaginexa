"""Comprehensive API and security tests for Pixora by Vision Forge."""

from __future__ import annotations

import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import config
from app.database import init_db
from app.main import app


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Create an isolated TestClient backed by a temporary data directory."""
    test_data = tmp_path / "data"
    monkeypatch.setattr(
        config,
        "settings",
        config.Settings(
            data_dir=test_data,
            ai_provider="local",
            jwt_secret_key="test-secret-key-for-pixora",
        ),
    )
    # Rebind module references to settings
    from app import database
    from app.routers import generate as gen_router
    from app.services import ai_provider, storage

    monkeypatch.setattr(database, "settings", config.settings)
    monkeypatch.setattr(storage, "settings", config.settings)
    monkeypatch.setattr(ai_provider, "settings", config.settings)
    monkeypatch.setattr(gen_router, "settings", config.settings)

    init_db(config.settings.db_path)
    with TestClient(app) as test_client:
        yield test_client


def test_health_and_config(client: TestClient) -> None:
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok", "app": "Pixora", "team": "Vision Forge"}

    cfg = client.get("/api/config")
    assert cfg.status_code == 200
    data = cfg.json()
    assert data["app_name"] == "Pixora"
    assert data["team_name"] == "Vision Forge"
    assert len(data["styles"]) == 6
    assert len(data["dimensions"]) == 3
    assert "hf_api_token" not in data


def test_samples_and_spa_routes(client: TestClient) -> None:
    samples = client.get("/api/samples")
    assert samples.status_code == 200
    items = samples.json()
    assert len(items) == 4
    first_img = client.get(items[0]["image_url"])
    assert first_img.status_code == 200
    assert first_img.headers["content-type"].startswith("image/png")

    for path in ("/", "/generate", "/creations", "/auth", "/about"):
        resp = client.get(path)
        assert resp.status_code == 200
        assert "Pixora" in resp.text

    for asset in (
        "/static/css/styles.css",
        "/static/js/app.js",
        "/static/vendor/react.min.js",
        "/static/vendor/react-dom.min.js",
        "/static/vendor/htm.min.js",
    ):
        asset_resp = client.get(asset)
        assert asset_resp.status_code == 200


def test_prompt_enhancer(client: TestClient) -> None:
    resp = client.post(
        "/api/enhance-prompt",
        json={"prompt": "A futuristic city with neon lights", "style": "Anime"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert "anime" in body["enhanced_prompt"].lower()


@pytest.mark.parametrize(
    "style,dimension,expected_size",
    [
        ("Realistic", "Square", (768, 768)),
        ("Anime", "Portrait", (576, 768)),
        ("3D Art", "Landscape", (896, 512)),
        ("Digital Painting", "Square", (768, 768)),
        ("Fantasy", "Portrait", (576, 768)),
        ("Cartoon", "Landscape", (896, 512)),
    ],
)
def test_generate_styles_dimensions_and_downloads(
    client: TestClient, style: str, dimension: str, expected_size: tuple[int, int]
) -> None:
    resp = client.post(
        "/api/generate",
        json={
            "prompt": "A futuristic city with flying cars, neon lights, and a sunset",
            "style": style,
            "dimension": dimension,
            "enhance_prompt": True,
            "count": 1,
        },
    )
    assert resp.status_code == 201
    payload = resp.json()
    assert len(payload["images"]) == 1
    img_rec = payload["images"][0]
    assert img_rec["width"] == expected_size[0]
    assert img_rec["height"] == expected_size[1]

    # Verify actual image bytes dimensions
    file_resp = client.get(img_rec["image_url"])
    assert file_resp.status_code == 200
    with Image.open(io.BytesIO(file_resp.content)) as im:
        assert im.size == expected_size

    # Verify PNG and JPEG downloads
    dl_png = client.get(f"/api/images/{img_rec['id']}/download?format=png")
    assert dl_png.status_code == 200
    assert dl_png.headers["content-type"] == "image/png"

    dl_jpg = client.get(f"/api/images/{img_rec['id']}/download?format=jpeg")
    assert dl_jpg.status_code == 200
    assert dl_jpg.headers["content-type"] == "image/jpeg"


def test_auth_history_isolation_favorite_claim_and_delete(client: TestClient) -> None:
    # Register user A
    reg_a = client.post(
        "/api/auth/register",
        json={"name": "Alice Forge", "email": "alice@visionforge.dev", "password": "password123"},
    )
    assert reg_a.status_code == 201
    token_a = reg_a.json()["access_token"]

    # Duplicate email fails
    dup = client.post(
        "/api/auth/register",
        json={"name": "Alice 2", "email": "alice@visionforge.dev", "password": "password123"},
    )
    assert dup.status_code == 409

    # Login works
    login_a = client.post(
        "/api/auth/login",
        json={"email": "alice@visionforge.dev", "password": "password123"},
    )
    assert login_a.status_code == 200

    # Register user B
    reg_b = client.post(
        "/api/auth/register",
        json={"name": "Bob Studio", "email": "bob@visionforge.dev", "password": "password123"},
    )
    assert reg_b.status_code == 201
    token_b = reg_b.json()["access_token"]

    # User A generates a private image
    gen_a = client.post(
        "/api/generate",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"prompt": "Golden sunset over ocean waves", "style": "Realistic", "dimension": "Square"},
    )
    assert gen_a.status_code == 201
    img_id = gen_a.json()["images"][0]["id"]

    # User A sees it in history
    hist_a = client.get("/api/images", headers={"Authorization": f"Bearer {token_a}"})
    assert hist_a.status_code == 200
    assert len(hist_a.json()) == 1

    # User B cannot see, view, favorite, or delete User A's image
    hist_b = client.get("/api/images", headers={"Authorization": f"Bearer {token_b}"})
    assert hist_b.status_code == 200
    assert len(hist_b.json()) == 0

    assert client.get(f"/api/images/{img_id}/file").status_code == 403
    assert (
        client.get(f"/api/images/{img_id}/file", headers={"Authorization": f"Bearer {token_b}"}).status_code
        == 403
    )
    assert (
        client.patch(f"/api/images/{img_id}/favorite", headers={"Authorization": f"Bearer {token_b}"}).status_code
        == 403
    )
    assert (
        client.delete(f"/api/images/{img_id}", headers={"Authorization": f"Bearer {token_b}"}).status_code
        == 403
    )

    # User A can view via query token and toggle favorite
    assert client.get(f"/api/images/{img_id}/file?token={token_a}").status_code == 200
    fav = client.patch(f"/api/images/{img_id}/favorite", headers={"Authorization": f"Bearer {token_a}"})
    assert fav.status_code == 200
    assert fav.json()["is_favorite"] is True

    # Guest image claim flow
    guest_gen = client.post(
        "/api/generate",
        json={"prompt": "Mystical forest emerald aurora", "style": "Fantasy", "dimension": "Portrait"},
    )
    guest_id = guest_gen.json()["images"][0]["id"]
    claim = client.post(
        f"/api/images/{guest_id}/claim", headers={"Authorization": f"Bearer {token_a}"}
    )
    assert claim.status_code == 200
    assert claim.json()["user_id"] == reg_a.json()["user"]["id"]

    # Delete image removes file and record
    deleted = client.delete(f"/api/images/{img_id}", headers={"Authorization": f"Bearer {token_a}"})
    assert deleted.status_code == 200
    assert client.get(f"/api/images/{img_id}/file?token={token_a}").status_code == 404
