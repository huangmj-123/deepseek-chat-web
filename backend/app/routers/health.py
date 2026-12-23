"""健康检查：服务状态、数据库连通性、上游模型服务模式。"""
from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db

router = APIRouter(tags=["health"])


@router.get("/health")
def health(db: Session = Depends(get_db)) -> dict:
    settings = get_settings()
    try:
        db.execute(text("SELECT 1"))
        database = "up"
    except Exception:  # 数据库不可达时只报告状态，不抛异常
        database = "down"
    return {
        "status": "ok",
        "database": database,
        "mode": settings.deepseek_mode,
        "deepseek_base_url": settings.effective_deepseek_base_url,
    }
