from datetime import datetime, timezone
from typing import Optional
from pydantic import BaseModel, Field

VALID_STAFF_ROLES = ("OWNER", "ADMIN", "STAFF")


class AdminUser(BaseModel):
    user_id: str
    email: str
    name: str
    phone: Optional[str] = ""
    picture: Optional[str] = ""
    role: str = "OWNER"  # OWNER | ADMIN | STAFF
    is_admin: bool = True
    is_active: bool = True
    password_hash: Optional[str] = ""
    created_by: Optional[str] = ""
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: Optional[datetime] = None


class AdminSession(BaseModel):
    user_id: str
    session_token: str
    expires_at: datetime
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
