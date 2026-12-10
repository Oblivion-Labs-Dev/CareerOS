"""Local Agent CLI, Ollama, and Cloud Provider detection for CareerOS."""

from __future__ import annotations

import os
import shutil
from typing import Any

import httpx


def _truthy_str(value: Any) -> str:
    return str(value).strip() if value is not None else ""


def _probe_ollama(ollama_url: str, timeout_sec: float = 1.5) -> bool:
    """Return True if a local/configured Ollama server responds on /v1/models."""
    base = ollama_url.rstrip("/")
    if not base:
        return False
    try:
        resp = httpx.get(f"{base}/v1/models", timeout=timeout_sec)
        return resp.status_code < 400
    except Exception:
        return False


def detect_agent_providers(
    settings: dict[str, Any] | None = None,
    *,
    check_ollama: bool = True,
) -> dict[str, Any]:
    """Detect available local CLIs, local Ollama endpoint, and configured API keys.

    Security invariant: never return raw API keys, secrets, or tokens — only
    boolean presence indicators.
    """
    cfg = settings if isinstance(settings, dict) else {}
    llm_cfg = cfg.get("llm") if isinstance(cfg.get("llm"), dict) else {}

    ollama_url = (
        _truthy_str(llm_cfg.get("ollamaUrl"))
        or _truthy_str(cfg.get("ollamaUrl"))
        or _truthy_str(os.environ.get("OLLAMA_URL"))
        or "http://localhost:11434"
    )
    ollama_model = (
        _truthy_str(llm_cfg.get("ollamaModel"))
        or _truthy_str(cfg.get("ollamaModel"))
        or _truthy_str(os.environ.get("OLLAMA_MODEL"))
        or "qwen3:8b"
    )
    preferred = (
        _truthy_str(llm_cfg.get("provider"))
        or _truthy_str(cfg.get("aiModel"))
        or _truthy_str(cfg.get("llmProvider"))
        or _truthy_str(os.environ.get("CAREEROS_LLM_PROVIDER"))
        or "auto"
    )

    gemini_key = (
        _truthy_str(llm_cfg.get("geminiApiKey"))
        or _truthy_str(cfg.get("geminiApiKey"))
        or _truthy_str(os.environ.get("GEMINI_API_KEY"))
    )
    anthropic_key = (
        _truthy_str(llm_cfg.get("anthropicApiKey"))
        or _truthy_str(cfg.get("anthropicApiKey"))
        or _truthy_str(os.environ.get("ANTHROPIC_API_KEY"))
    )
    openai_key = (
        _truthy_str(llm_cfg.get("openaiApiKey"))
        or _truthy_str(cfg.get("openaiApiKey"))
        or _truthy_str(os.environ.get("OPENAI_API_KEY"))
    )
    openrouter_key = (
        _truthy_str(llm_cfg.get("openrouterApiKey"))
        or _truthy_str(cfg.get("openrouterApiKey"))
        or _truthy_str(os.environ.get("OPENROUTER_API_KEY"))
    )

    return {
        "preferred": preferred,
        "ollama": _probe_ollama(ollama_url) if check_ollama else False,
        "ollamaUrl": ollama_url,
        "ollamaModel": ollama_model,
        "claudeCli": bool(shutil.which("claude")),
        "agyCli": bool(shutil.which("agy")),
        "codexCli": bool(shutil.which("codex")),
        "gemini": bool(gemini_key),
        "anthropic": bool(anthropic_key),
        "openai": bool(openai_key),
        "openrouter": bool(openrouter_key),
    }
