# ==============================================================================
# BB_EXL — Multi-Stage Production Dockerfile for Render / Cloud Deployment
# ==============================================================================
# 1. Builds compiled React SPA static assets
# 2. Packages FastAPI backend + embedded SPA for unified single-port hosting
# ==============================================================================

# Stage 1: Build React SPA Frontend
FROM node:20-alpine AS frontend-builder
WORKDIR /app/frontend

COPY frontend/package*.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

# Stage 2: Final Python Runtime Container
FROM python:3.11-slim
WORKDIR /app

# Install system runtime dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install Python requirements
COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r ./backend/requirements.txt

# Copy backend code
COPY backend/ ./backend/

# Copy compiled frontend from Stage 1 into /app/frontend/dist
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

# Production environment variables
ENV ENVIRONMENT=production
ENV FRONTEND_DIST_DIR=/app/frontend/dist
ENV HOST=0.0.0.0
ENV PORT=8000
EXPOSE 8000

WORKDIR /app/backend
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
