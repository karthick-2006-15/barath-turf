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

_is_production = os.environ.get("APP_ENV", "development").strip().lower() == "production"
app = FastAPI(
    title="Apex Sports Arena API",
    docs_url=None if _is_production else "/docs",
    redoc_url=None if _is_production else "/redoc",
    openapi_url=None if _is_production else "/openapi.json",
)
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


@app.get("/", include_in_schema=False)
async def service_root():
    """Root probe for hosting platforms and container orchestrators."""
    return {"status": "ok", "service": "Apex Sports Arena API", "health": "/api/health"}


@app.get("/health", include_in_schema=False)
async def root_health_check():
    """Root health-check alias backed by live MongoDB verification."""
    return await health_check()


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

PROD_FRONTEND_ORIGINS = [
    "https://apexsportarena.online",
    "https://www.apexsportarena.online",
    "https://barath-turf.flarelax.space",
]
DEV_FRONTEND_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

raw_cors = [
    origin.strip().rstrip("/")
    for origin in os.environ.get("CORS_ORIGINS", "").split(",")
    if origin.strip() and origin.strip() != "*"
]
if raw_cors:
    cors_origins = list(dict.fromkeys([*raw_cors, *PROD_FRONTEND_ORIGINS]))
else:
    is_prod = os.environ.get("APP_ENV", "development").strip().lower() == "production"
    cors_origins = list(PROD_FRONTEND_ORIGINS if is_prod else [*PROD_FRONTEND_ORIGINS, *DEV_FRONTEND_ORIGINS])

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=cors_origins,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Content-Type",
        "Authorization",
        "Accept",
        "Origin",
        "X-Requested-With",
        "X-Session-ID",
        "X-Bootstrap-Secret",
        "X-Razorpay-Signature",
        "X-Razorpay-Event-Id",
    ],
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
