"""Unit tests for PostgreSQL URL normalization and Docker config integrity."""

from __future__ import annotations

from pathlib import Path

from app.core.config import Settings

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def test_postgres_url_normalization():
    """postgres:// and postgresql:// URLs must normalize to postgresql+psycopg://."""
    s1 = Settings(database_url="postgres://user:pass@db:5432/campusiv")
    assert s1.database_url == "postgresql+psycopg://user:pass@db:5432/campusiv"
    assert not s1.is_sqlite

    s2 = Settings(database_url="postgresql://user:pass@db:5432/campusiv")
    assert s2.database_url == "postgresql+psycopg://user:pass@db:5432/campusiv"
    assert not s2.is_sqlite

    s3 = Settings(database_url="postgresql+psycopg://user:p%40ss@db:5432/campusiv")
    assert s3.database_url == "postgresql+psycopg://user:p%40ss@db:5432/campusiv"
    assert not s3.is_sqlite


def test_sqlite_relative_url_resolution():
    """Relative SQLite URLs still resolve from project root."""
    s = Settings(database_url="sqlite:///./campusiv.db")
    assert s.is_sqlite
    assert s.database_url.startswith("sqlite:///")
    assert s.database_url.endswith("/campusiv.db")


def test_docker_files_present_and_lf_entrypoint():
    """Verify Docker stack files exist and entrypoint.sh has Unix LF endings."""
    expected = [
        PROJECT_ROOT / "docker-compose.yml",
        PROJECT_ROOT / ".dockerignore",
        PROJECT_ROOT / ".env.docker.example",
        PROJECT_ROOT / "DOCKER.md",
        PROJECT_ROOT / "backend" / "Dockerfile",
        PROJECT_ROOT / "backend" / "entrypoint.sh",
        PROJECT_ROOT / "frontend" / "Dockerfile",
        PROJECT_ROOT / "frontend" / "nginx.conf",
    ]
    for path in expected:
        assert path.exists(), f"Missing Docker artifact: {path}"

    raw = (PROJECT_ROOT / "backend" / "entrypoint.sh").read_bytes()
    assert b"\r\n" not in raw, "entrypoint.sh must use LF line endings for Linux containers"
