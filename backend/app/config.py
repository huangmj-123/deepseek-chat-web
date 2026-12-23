"""应用配置：全部来自环境变量或 .env 文件，代码中不出现任何密钥明文。"""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = (
        "mysql+pymysql://deepseek:deepseek@127.0.0.1:3306/deepseek_chat?charset=utf8mb4"
    )
    jwt_secret: str = "dev-only-insecure-secret-please-change"
    jwt_expire_minutes: int = 720

    # 未配置 DEEPSEEK_BASE_URL 时，使用进程内的模拟 DeepSeek 子应用
    deepseek_api_key: str = ""
    deepseek_base_url: str = ""
    mock_delay_ms: int = 12

    port: int = 8000

    @property
    def effective_deepseek_base_url(self) -> str:
        base = (self.deepseek_base_url or "").strip().rstrip("/")
        if base:
            return base
        # DeepSeek 官方的 base_url 不带 /v1（https://api.deepseek.com + /chat/completions），
        # 内置模拟服务与官方保持同样的路径形式
        return f"http://127.0.0.1:{self.port}/mock-deepseek"

    @property
    def deepseek_mode(self) -> str:
        return "deepseek" if (self.deepseek_base_url or "").strip() else "mock"


@lru_cache
def get_settings() -> Settings:
    return Settings()
