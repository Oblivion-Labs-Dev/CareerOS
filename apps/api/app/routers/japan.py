"""Japan Playbook API router: market research, visa/HSP readiness & live Japan queue."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.routers.api import db_session
from app.services.japan_playbook import build_japan_playbook_response

router = APIRouter(prefix="/japan", tags=["japan"])


@router.get("/playbook")
def get_japan_playbook(db: Session = Depends(db_session)) -> dict[str, Any]:
    """Return structured Japan Top-1% SWE research alongside live profile fit and queue counts."""
    return build_japan_playbook_response(db)
