"""FastAPI 应用入口。"""
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from .config import get_settings
from .db import Base, engine
from .mock_deepseek.app import mock_app
from .routers import auth, chat, conversations, health, models

logger = logging.getLogger("deepseek_chat")

ALEMBIC_INI = Path(__file__).resolve().parent.parent / "alembic.ini"


def _run_migrations() -> None:
    """启动时把数据库结构升到最新版本；没有迁移配置时退回直接建表。"""
    try:
        from alembic import command
        from alembic.config import Config

        if ALEMBIC_INI.exists():
            config = Config(str(ALEMBIC_INI))
            config.set_main_option(
                "script_location", str(ALEMBIC_INI.parent / "alembic")
            )
            command.upgrade(config, "head")
            logger.info("数据库迁移完成（alembic upgrade head）")
            return
    except Exception as exc:  # 迁移失败不能阻止服务启动，但要留下日志
        logger.warning("执行数据库迁移失败，改为直接建表：%s", exc)
    Base.metadata.create_all(bind=engine)


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        _run_migrations()
    except Exception as exc:
        logger.error("初始化数据库失败：%s", exc)
    yield


def create_app() -> FastAPI:
    get_settings.cache_clear()
    app = FastAPI(title="DeepSeek 聊天后端", lifespan=lifespan)

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        logger.exception("未处理的异常：%s", exc)
        return JSONResponse(status_code=500, content={"detail": "服务器内部错误"})

    # 开发期前端跑在 Vite（5173）并直接调用 8000 端口，属于跨源请求；
    # 容器化之后前端经 nginx 反代 /api，届时同源，不受影响。
    from fastapi.middleware.cors import CORSMiddleware

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "http://127.0.0.1:8080",
            "http://localhost:8080",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health.router, prefix="/api")
    app.include_router(auth.router, prefix="/api")
    app.include_router(models.router, prefix="/api")
    app.include_router(conversations.router, prefix="/api")
    app.include_router(chat.router, prefix="/api")

    # 未配置真实 key 时，这里就是后端自己访问的“模型服务”
    app.mount("/mock-deepseek", mock_app)

    return app


app = create_app()
