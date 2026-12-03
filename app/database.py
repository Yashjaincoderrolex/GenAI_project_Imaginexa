"""SQLite persistence layer for Pixora by Vision Forge."""

from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from app.config import settings


def init_db(db_path: Path | None = None) -> None:
    """Initialize database directory and schema tables."""
    target = db_path or settings.db_path
    target.parent.mkdir(parents=True, exist_ok=True)
    settings.images_dir.mkdir(parents=True, exist_ok=True)
    settings.samples_dir.mkdir(parents=True, exist_ok=True)

    with sqlite3.connect(target) as conn:
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS images (
                id TEXT PRIMARY KEY,
                user_id TEXT NULL,
                prompt TEXT NOT NULL,
                enhanced_prompt TEXT NOT NULL,
                negative_prompt TEXT NOT NULL DEFAULT '',
                style TEXT NOT NULL,
                dimension TEXT NOT NULL,
                width INTEGER NOT NULL,
                height INTEGER NOT NULL,
                filename TEXT NOT NULL,
                provider TEXT NOT NULL,
                model_name TEXT NOT NULL,
                seed INTEGER NOT NULL,
                generation_time_ms INTEGER NOT NULL DEFAULT 0,
                is_favorite INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_images_user_created ON images (user_id, created_at DESC);"
        )
        conn.commit()


@contextmanager
def get_db(db_path: Path | None = None) -> Iterator[sqlite3.Connection]:
    """Yield a configured SQLite connection with Row factory."""
    target = db_path or settings.db_path
    conn = sqlite3.connect(target, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def row_to_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    """Convert a SQLite Row into a plain dictionary."""
    if row is None:
        return None
    return dict(row)
