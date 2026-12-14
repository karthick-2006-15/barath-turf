from pydantic import BaseModel, Field
from typing import Dict, List, Optional
from datetime import datetime
import uuid


class BlockedSlotCreate(BaseModel):
    date: str  # ISO date string
    slot_ids: List[int]
    reason: Optional[str] = ""


class BlockedSlotsUnblockRequest(BaseModel):
    slot_ids: List[int]


class BlockedSlot(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    date: str
    slot_ids: List[int]
    reason: Optional[str] = ""
    slot_reasons: Dict[str, str] = Field(default_factory=dict)
    created_by_user_id: Optional[str] = ""
    created_by_name: Optional[str] = ""
    created_by_role: Optional[str] = ""
    updated_at: Optional[str] = ""
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Config:
        json_encoders = {
            datetime: lambda v: v.isoformat()
        }