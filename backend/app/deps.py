"""鉴权依赖：从 Authorization: Bearer <token> 解析当前用户。"""
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .db import get_db
from .models import User
from .security import InvalidTokenError, decode_access_token

bearer_scheme = HTTPBearer(auto_error=False)

CREDENTIALS_ERROR = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="未登录或登录已失效，请重新登录",
    headers={"WWW-Authenticate": "Bearer"},
)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or not credentials.credentials:
        raise CREDENTIALS_ERROR
    try:
        user_id = decode_access_token(credentials.credentials)
    except InvalidTokenError as exc:
        raise CREDENTIALS_ERROR from exc
    user = db.get(User, user_id)
    if user is None:
        raise CREDENTIALS_ERROR
    return user
