"""FastAPI application entrypoint for Pixora by Vision Forge."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app import config
from app.config import BASE_DIR
from app.database import init_db
from app.routers import auth, generate, images
from app.routers.generate import ensure_sample_images
from app.services.storage import get_image_path

FRONTEND_DIR = BASE_DIR / "frontend"


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db(config.settings.db_path)
    ensure_sample_images()
    yield


app = FastAPI(
    title="Pixora API",
    description="AI Text-to-Image Generation Application by Vision Forge",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(generate.router)
app.include_router(images.router)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    """Liveness endpoint for monitoring and deployment checks."""
    return {
        "status": "ok",
        "app": config.settings.app_name,
        "team": config.settings.team_name,
    }


@app.get("/samples/{filename}", include_in_schema=False)
def serve_sample_image(filename: str) -> FileResponse:
    """Serve sample showcase images from the active samples directory."""
    try:
        path = get_image_path(filename, directory=config.settings.samples_dir)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Sample image not found.")
    return FileResponse(path, media_type="image/png")


if FRONTEND_DIR.is_dir():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


def _serve_spa() -> FileResponse:
    index_path = FRONTEND_DIR / "index.html"
    return FileResponse(index_path)


@app.get("/", include_in_schema=False)
def spa_root() -> FileResponse:
    return _serve_spa()


@app.get("/generate", include_in_schema=False)
@app.get("/creations", include_in_schema=False)
@app.get("/auth", include_in_schema=False)
@app.get("/about", include_in_schema=False)
def spa_routes() -> FileResponse:
    return _serve_spa()
