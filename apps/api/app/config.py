"""Application settings loaded strictly from environment variables."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed runtime configuration. Never hardcode secrets in code."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "ReviewLens API"
    app_version: str = "0.2.0"
    app_env: str = "development"
    log_level: str = "INFO"
    api_prefix: str = "/api/v1"
    api_cors_origins: str = "http://localhost:3000,http://localhost:8081"

    secret_key: str = "dev-insecure-secret-change-in-production"
    auth_jwt_secret: str = ""
    auth_jwt_expire_minutes: int = 60 * 24 * 7  # 7 days
    supabase_jwt_secret: str = ""

    database_url: str = ""
    sqlite_path: str = "./reviewlens.db"
    redis_url: str = ""
    grobid_url: str = ""
    enable_ocr: bool = True

    anthropic_api_key: str = ""
    anthropic_model: str = "claude-sonnet-4-5"
    embedding_provider: str = "local"
    embedding_model: str = "text-embedding-3-small"

    storage_backend: str = "local"
    storage_local_dir: str = "./storage"
    max_upload_mb: int = 25

    openalex_mailto: str = "research@example.com"
    crossref_mailto: str = "research@example.com"

    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.api_cors_origins.split(",") if origin.strip()]

    @property
    def effective_jwt_secret(self) -> str:
        return self.auth_jwt_secret or self.secret_key

    @property
    def effective_database_url(self) -> str:
        if self.database_url:
            return self.database_url
        return f"sqlite:///{self.sqlite_path}"

    @property
    def database_mode(self) -> str:
        return "postgres" if self.database_url.startswith("postgresql") else "sqlite_fallback"

    @property
    def jobs_mode(self) -> str:
        return "redis" if self.redis_url.startswith("redis") else "inline_fallback"


@lru_cache
def get_settings() -> Settings:
    return Settings()
