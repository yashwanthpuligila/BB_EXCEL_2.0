from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from app.core.config import settings
from app.db.base import Base
from app.db.session import engine, SessionLocal, check_db_connection
from app.models import *  # register all models
from app.services.seed_service import seed_initial_database

from app.api.auth import router as auth_router
from app.api.dashboard import router as dashboard_router
from app.api.customers import router as customers_router
from app.api.products import router as products_router
from app.api.invoices import router as invoices_router
from app.api.payments import router as payments_router
from app.api.settings import router as settings_router
from app.api.reports import router as reports_router
from app.api.invoice_form import router as invoice_form_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Test database connectivity
    connected, msg = check_db_connection()
    if connected:
        try:
            # Tables, then columns added since older versions, before anything queries them
            from app.db.schema_upgrade import prepare_database
            added = prepare_database(engine)
            if added:
                print(f"[INFO] Database upgraded: added {', '.join(added)}")
            db = SessionLocal()
            try:
                seed_initial_database(db)
            finally:
                db.close()
        except Exception as e:
            print(f"[WARN] Database initialization notice: {e}")
    else:
        print(f"[WARN] PostgreSQL not connected on startup: {msg}")

    yield

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    # Ensure Cross-Origin-Opener-Policy allows Google OAuth popups
    response.headers["Cross-Origin-Opener-Policy"] = "same-origin-allow-popups"
    return response

# Mount all API routers under /api
app.include_router(auth_router, prefix=settings.API_V1_STR)
app.include_router(dashboard_router, prefix=settings.API_V1_STR)
app.include_router(customers_router, prefix=settings.API_V1_STR)
app.include_router(products_router, prefix=settings.API_V1_STR)
app.include_router(invoices_router, prefix=settings.API_V1_STR)
app.include_router(payments_router, prefix=settings.API_V1_STR)
app.include_router(settings_router, prefix=settings.API_V1_STR)
app.include_router(reports_router, prefix=settings.API_V1_STR)
app.include_router(invoice_form_router, prefix=settings.API_V1_STR)

@app.get("/api/health")
def health_check():
    connected, msg = check_db_connection()
    return {
        "status": "healthy" if connected else "degraded",
        "app": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "database": msg if connected else f"Database Error: {msg}",
        "database_connected": connected
    }

# Caching policy for the bundled frontend.
# index.html (and every SPA route that serves it) must be revalidated on each load: without an
# explicit Cache-Control, Edge caches it heuristically for days, so after an upgrade the app
# window kept showing the previous interface. Hashed /assets/* files never change, so they may
# be cached for good.
HTML_CACHE_CONTROL = "no-cache"
ASSET_CACHE_CONTROL = "public, max-age=31536000, immutable"


class ImmutableAssets(StaticFiles):
    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers["Cache-Control"] = ASSET_CACHE_CONTROL
        return response


# Mount static frontend assets if distribution directory exists
frontend_dist = settings.FRONTEND_DIST_DIR
assets_dir = frontend_dist / "assets"
if assets_dir.exists():
    app.mount("/assets", ImmutableAssets(directory=str(assets_dir)), name="assets")

@app.get("/{full_path:path}")
async def serve_spa_frontend(full_path: str):
    # Guard API and docs routes from falling back to HTML
    if full_path.startswith("api") or full_path.startswith("docs") or full_path.startswith("redoc") or full_path == "openapi.json":
        raise HTTPException(status_code=404, detail="Resource not found")

    # If specific static file exists in dist, serve it (e.g. vite.svg, favicon.ico)
    if frontend_dist.exists():
        candidate_file = (frontend_dist / full_path).resolve()
        # Security check: ensure file path doesn't escape frontend_dist
        if candidate_file.is_file() and str(candidate_file).startswith(str(frontend_dist.resolve())):
            return FileResponse(candidate_file, headers={"Cache-Control": HTML_CACHE_CONTROL})

        index_file = frontend_dist / "index.html"
        if index_file.exists():
            return FileResponse(index_file, headers={"Cache-Control": HTML_CACHE_CONTROL})

    return {
        "message": "BB_EXL Backend API is running.",
        "api_docs": "/docs",
        "health": "/api/health",
        "frontend_status": f"Frontend assets not found at: {frontend_dist}"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host=settings.HOST, port=settings.PORT, reload=True)

