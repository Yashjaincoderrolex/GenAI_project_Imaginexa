"""Image history, preview serving, download conversion, favorite, and deletion router."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.security import HTTPAuthorizationCredentials

from app.database import get_db, row_to_dict
from app.schemas import ImageRecordResponse
from app.security import bearer_scheme, decode_access_token, get_current_user, get_optional_user
from app.services.storage import convert_image_for_download, delete_image_file, get_image_path

router = APIRouter(prefix="/api/images", tags=["Images"])


def _to_response(row: dict[str, Any]) -> ImageRecordResponse:
    return ImageRecordResponse(
        id=row["id"],
        user_id=row["user_id"],
        prompt=row["prompt"],
        enhanced_prompt=row["enhanced_prompt"],
        negative_prompt=row["negative_prompt"],
        style=row["style"],
        dimension=row["dimension"],
        width=row["width"],
        height=row["height"],
        image_url=f"/api/images/{row['id']}/file",
        provider=row["provider"],
        model_name=row["model_name"],
        seed=row["seed"],
        generation_time_ms=row["generation_time_ms"],
        is_favorite=bool(row["is_favorite"]),
        created_at=row["created_at"],
    )


def _resolve_user_id_from_header_or_query(
    credentials: HTTPAuthorizationCredentials | None,
    token: str | None,
) -> str | None:
    if credentials is not None:
        payload = decode_access_token(credentials.credentials)
        return payload.get("sub")
    if token:
        payload = decode_access_token(token)
        return payload.get("sub")
    return None


def _get_authorized_image(
    image_id: str,
    requester_user_id: str | None,
    require_owner: bool = False,
) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM images WHERE id = ?", (image_id,)).fetchone()
    record = row_to_dict(row)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found.")

    owner_id = record["user_id"]
    if require_owner:
        if requester_user_id is None or owner_id != requester_user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to modify this image.",
            )
    elif owner_id is not None and owner_id != requester_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this private image.",
        )

    return record


@router.get("", response_model=list[ImageRecordResponse])
def list_my_images(
    style: str | None = Query(default=None),
    search: str | None = Query(default=None),
    favorites_only: bool = Query(default=False),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> list[ImageRecordResponse]:
    """List the authenticated user's generated image history (My Creations)."""
    query = "SELECT * FROM images WHERE user_id = ?"
    params: list[Any] = [current_user["id"]]

    if style and style != "All":
        query += " AND style = ?"
        params.append(style)
    if favorites_only:
        query += " AND is_favorite = 1"
    if search and search.strip():
        query += " AND LOWER(prompt) LIKE ?"
        params.append(f"%{search.strip().lower()}%")

    query += " ORDER BY created_at DESC"

    with get_db() as conn:
        rows = conn.execute(query, tuple(params)).fetchall()

    return [_to_response(dict(r)) for r in rows]


@router.get("/{image_id}/file")
def get_image_file(
    image_id: str,
    token: str | None = Query(default=None),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> Response:
    """Serve the stored PNG image bytes for authorized viewers."""
    requester_id = _resolve_user_id_from_header_or_query(credentials, token)
    record = _get_authorized_image(image_id, requester_id, require_owner=False)
    path = get_image_path(record["filename"])
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image file missing.")
    return Response(content=path.read_bytes(), media_type="image/png")


@router.get("/{image_id}/download")
def download_image(
    image_id: str,
    format: Literal["png", "jpeg"] = Query(default="png"),
    token: str | None = Query(default=None),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> Response:
    """Download the generated image in PNG or JPEG format."""
    requester_id = _resolve_user_id_from_header_or_query(credentials, token)
    record = _get_authorized_image(image_id, requester_id, require_owner=False)
    try:
        payload, media_type, ext = convert_image_for_download(record["filename"], format)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    safe_slug = "".join(
        ch if ch.isalnum() else "-" for ch in record["prompt"][:36].lower()
    ).strip("-") or "pixora-art"
    filename = f"pixora-{safe_slug}.{ext}"
    return Response(
        content=payload,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.patch("/{image_id}/favorite", response_model=ImageRecordResponse)
def toggle_favorite(
    image_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> ImageRecordResponse:
    """Toggle the favorite flag on an image owned by the authenticated user."""
    record = _get_authorized_image(image_id, current_user["id"], require_owner=True)
    new_val = 0 if record["is_favorite"] else 1
    with get_db() as conn:
        conn.execute(
            "UPDATE images SET is_favorite = ? WHERE id = ? AND user_id = ?",
            (new_val, image_id, current_user["id"]),
        )
        updated = conn.execute("SELECT * FROM images WHERE id = ?", (image_id,)).fetchone()
    return _to_response(dict(updated))


@router.post("/{image_id}/claim", response_model=ImageRecordResponse)
def claim_guest_image(
    image_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> ImageRecordResponse:
    """Save an unclaimed guest-generated image into the authenticated user's history."""
    with get_db() as conn:
        row = conn.execute("SELECT * FROM images WHERE id = ?", (image_id,)).fetchone()
        record = row_to_dict(row)
        if record is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found.")
        if record["user_id"] is not None and record["user_id"] != current_user["id"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This image already belongs to another account.",
            )
        conn.execute(
            "UPDATE images SET user_id = ? WHERE id = ?",
            (current_user["id"], image_id),
        )
        updated = conn.execute("SELECT * FROM images WHERE id = ?", (image_id,)).fetchone()
    return _to_response(dict(updated))


@router.delete("/{image_id}", status_code=status.HTTP_200_OK)
def delete_image(
    image_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, str]:
    """Delete an image owned by the authenticated user from database and disk."""
    record = _get_authorized_image(image_id, current_user["id"], require_owner=True)
    with get_db() as conn:
        conn.execute(
            "DELETE FROM images WHERE id = ? AND user_id = ?",
            (image_id, current_user["id"]),
        )
    delete_image_file(record["filename"])
    return {"message": "Image deleted successfully.", "id": image_id}
