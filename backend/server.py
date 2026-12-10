from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
from pathlib import Path
import sys

ROOT_DIR = Path(__file__).resolve().parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

load_dotenv(ROOT_DIR / ".env")

from database import close_db, ensure_indexes, get_db, verify_db_connection
from routes import admin, admin_ops, auth, blocked_slots, bookings, contact, payments, uploads
from services.notifications import validate_notification_config
from storage import init_storage

app = FastAPI(title="Apex Sports Arena API")
api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"message": "Apex Sports Arena API - Ready"}


@api_router.get("/health")
async def health_check():
    """Live health check verifying MongoDB connectivity."""
    try:
        db = get_db()
        await verify_db_connection(db)
        return {"status": "ok", "database": "connected"}
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Database unavailable: {type(exc).__name__}")


api_router.include_router(bookings.router)
api_router.include_router(payments.router)
api_router.include_router(contact.router)
api_router.include_router(blocked_slots.router)
api_router.include_router(auth.router)
api_router.include_router(admin.router)
api_router.include_router(admin_ops.router)
api_router.include_router(uploads.router)
api_router.include_router(uploads.file_router)

app.include_router(api_router)

cors_origins = [
    origin.strip()
    for origin in os.environ.get("CORS_ORIGINS", "*").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=cors_origins or ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


@app.on_event("startup")
async def startup_event():
    try:
        db = get_db()
        await ensure_indexes(db)
        logger.info("MongoDB connected and indexes ensured")
    except Exception as exc:
        logger.critical("Application startup aborted: MongoDB initialization failed (%s)", type(exc).__name__)
        raise

    notif_cfg = validate_notification_config()
    if notif_cfg["valid"]:
        logger.info("Notification config: %s", notif_cfg["message"])
    else:
        logger.warning("Notification config incomplete: %s", notif_cfg["message"])
    try:
        storage_mode = init_storage()
        logger.info("Object storage initialized (mode=%s)", "local" if storage_mode == "local" else "emergent")
    except Exception as e:
        logger.warning("Storage init skipped/unavailable: %s", e)


@app.on_event("shutdown")
async def shutdown_db_client():
    close_db()
