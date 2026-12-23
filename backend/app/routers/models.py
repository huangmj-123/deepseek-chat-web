"""可用模型列表：代理 DeepSeek 的 GET /models，失败时回退到内置默认列表。"""
from fastapi import APIRouter, Depends

from ..config import get_settings
from ..deepseek.client import DeepSeekClient, UpstreamError
from ..deps import get_current_user
from ..models import User
from ..schemas import ModelOut, ModelsOut

router = APIRouter(tags=["models"])

DEFAULT_MODELS = [
    {"id": "deepseek-flash", "name": "DeepSeek-V4.1-Flash"},
    {"id": "deepseek-v4-pro", "name": "DeepSeek-V4-Pro"},
]


@router.get("/models", response_model=ModelsOut)
async def list_models(current_user: User = Depends(get_current_user)) -> ModelsOut:
    settings = get_settings()
    client = DeepSeekClient(settings.effective_deepseek_base_url, settings.deepseek_api_key)
    try:
        models = await client.list_models()
    except UpstreamError:
        models = []
    if not models:
        models = DEFAULT_MODELS
    return ModelsOut(models=[ModelOut(id=m["id"], name=m["name"]) for m in models])
