"""Tests for local agent/CLI detection and diagnostic endpoints."""

from __future__ import annotations

from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.main import app
from app.services import agent_providers


def test_detect_agent_providers_cli_and_ollama_online(monkeypatch):
    monkeypatch.setattr(
        agent_providers.shutil,
        "which",
        lambda name: f"/usr/local/bin/{name}" if name in {"claude", "codex"} else None,
    )
    monkeypatch.setattr(
        agent_providers.httpx,
        "get",
        lambda url, timeout=1.5: SimpleNamespace(status_code=200),
    )
    monkeypatch.setenv("GEMINI_API_KEY", "secret-gemini-value")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "")
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("OPENROUTER_API_KEY", "")

    result = agent_providers.detect_agent_providers(
        {"llm": {"provider": "ollama", "ollamaModel": "qwen3:8b"}}
    )

    assert result["preferred"] == "ollama"
    assert result["ollama"] is True
    assert result["claudeCli"] is True
    assert result["agyCli"] is False
    assert result["codexCli"] is True
    assert result["gemini"] is True
    assert result["anthropic"] is False
    assert "secret-gemini-value" not in repr(result)


def test_detect_agent_providers_ollama_offline(monkeypatch):
    monkeypatch.setattr(agent_providers.shutil, "which", lambda _name: None)

    def _boom(*_args, **_kwargs):
        raise ConnectionRefusedError("Ollama not running")

    monkeypatch.setattr(agent_providers.httpx, "get", _boom)

    result = agent_providers.detect_agent_providers({})
    assert result["ollama"] is False
    assert result["claudeCli"] is False
    assert result["agyCli"] is False
    assert result["codexCli"] is False


def test_diagnostic_agent_providers_endpoints(monkeypatch):
    monkeypatch.setattr(
        "app.routers.diagnostic.detect_agent_providers",
        lambda _settings=None: {
            "preferred": "auto",
            "ollama": True,
            "ollamaUrl": "http://localhost:11434",
            "ollamaModel": "qwen3:8b",
            "claudeCli": True,
            "agyCli": True,
            "codexCli": False,
            "gemini": True,
            "anthropic": False,
            "openai": False,
            "openrouter": False,
        },
    )

    client = TestClient(app)

    r_providers = client.get("/diagnostic/agent-providers")
    assert r_providers.status_code == 200
    body = r_providers.json()
    assert body["ollama"] is True
    assert body["agyCli"] is True
    assert body["codexCli"] is False

    r_health = client.get("/diagnostic/health")
    assert r_health.status_code == 200
    health = r_health.json()
    assert "agentProviders" in health
    assert health["agentProviders"]["claudeCli"] is True
