"""Levels.fyi pay for a job (company + title + location)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Query
from fastapi.concurrency import run_in_threadpool

from app.services.levels_fyi import get_client

router = APIRouter(prefix="/levels-fyi", tags=["levels-fyi"])


@router.get("/pay")
async def levels_fyi_pay(
    company: str = Query(..., max_length=200),
    title: str = Query(..., max_length=300),
    location: str = Query("", max_length=300),
) -> dict[str, Any]:
    return await run_in_threadpool(get_client().pay_for_job, company, title, location)
