"""Application settings loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List

from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent


INSECURE_JWT_PLACEHOLDERS = {
    "",
    "dev-ephemeral-secret-change-in-production-surplusconnect-ai",
    "replace-with-a-strong-64-char-random-secret-key",
    "changeme",
    "secret",
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(ROOT_DIR / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "SurplusConnect AI"
    APP_ENV: str = "production"
    EXPOSE_API_DOCS: bool = False
    ENABLE_DEV_SEED: bool = False
    REQUIRE_MONGODB_IN_PROD: bool = False
    BOOTSTRAP_ADMIN_EMAIL: str = ""
    BOOTSTRAP_ADMIN_PASSWORD: str = ""
    BOOTSTRAP_ADMIN_NAME: str = "Platform Administrator"
    BOOTSTRAP_ADMIN_ORG: str = "SurplusConnect Governance"
    BOOTSTRAP_ADMIN_CITY: str = "Unspecified"
    JWT_SECRET_KEY: str = "dev-ephemeral-secret-change-in-production-surplusconnect-ai"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 1440
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    MONGODB_URI: str = ""
    MONGODB_DB_NAME: str = "surplusconnect_ai"

    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.8-flash"

    GOOGLE_MAPS_API_KEY: str = ""

    PAYPAL_MODE: str = "sandbox"
    PAYPAL_CLIENT_ID: str = ""
    PAYPAL_CLIENT_SECRET: str = ""
    PAYPAL_WEBHOOK_ID: str = ""
    PAYPAL_BASE_URL: str = "https://api-m.sandbox.paypal.com"

    @property
    def has_secure_jwt_secret(self) -> bool:
        key = (self.JWT_SECRET_KEY or "").strip()
        return len(key) >= 32 and key not in INSECURE_JWT_PLACEHOLDERS

    def validate_production_security(self) -> None:
        origins = self.cors_origin_list
        if "*" in origins:
            raise RuntimeError(
                "Security configuration error: CORS_ORIGINS cannot contain wildcard '*' when credentials are enabled."
            )
        if self.APP_ENV.lower() == "production":
            if not self.has_secure_jwt_secret:
                raise RuntimeError(
                    "Security configuration error: JWT_SECRET_KEY must be set to a strong "
                    "random value (>= 32 characters, not a placeholder) when APP_ENV=production."
                )
            if self.REQUIRE_MONGODB_IN_PROD and not self.has_mongodb_atlas:
                raise RuntimeError(
                    "Configuration error: MONGODB_URI must be configured when REQUIRE_MONGODB_IN_PROD=true."
                )

    @property
    def cors_origin_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def has_mongodb_atlas(self) -> bool:
        return bool(self.MONGODB_URI and self.MONGODB_URI.strip())

    @property
    def has_gemini(self) -> bool:
        return bool(self.GEMINI_API_KEY and self.GEMINI_API_KEY.strip())

    @property
    def has_google_maps(self) -> bool:
        return bool(self.GOOGLE_MAPS_API_KEY and self.GOOGLE_MAPS_API_KEY.strip())

    @property
    def has_paypal(self) -> bool:
        return bool(
            self.PAYPAL_CLIENT_ID
            and self.PAYPAL_CLIENT_ID.strip()
            and self.PAYPAL_CLIENT_SECRET
            and self.PAYPAL_CLIENT_SECRET.strip()
        )

    @property
    def is_dev_seed_enabled(self) -> bool:
        return self.APP_ENV.lower() != "production" and self.ENABLE_DEV_SEED

    @property
    def prod_filter(self) -> Dict[str, Any]:
        return {} if self.is_dev_seed_enabled else {"is_demo_seed": {"$ne": True}}


@lru_cache
def get_settings() -> Settings:
    return Settings()
