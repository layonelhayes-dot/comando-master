from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="KSI_AI_",
        env_file=".env",
        extra="ignore",
    )

    env: str = "development"
    database_path: str = "./data/ksi_ai.sqlite3"
    provider: str = "mock"
    base_url: str = ""
    model: str = ""
    api_key: str = ""
    request_timeout_seconds: float = 45.0


@lru_cache
def get_settings() -> Settings:
    return Settings()
