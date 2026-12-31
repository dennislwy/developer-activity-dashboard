"""Top-level API v1 router combining all resource routers."""

from fastapi import APIRouter

from app.api.v1 import (
    analytics,
    auth,
    commits,
    developers,
    health,
    integrations,
    logs,
    projects,
    settings,
    sync,
    users,
)

api_v1_router = APIRouter()
api_v1_router.include_router(health.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(users.router)
api_v1_router.include_router(integrations.router)
api_v1_router.include_router(developers.router)
api_v1_router.include_router(projects.router)
api_v1_router.include_router(analytics.router)
api_v1_router.include_router(commits.router)
api_v1_router.include_router(sync.router)
api_v1_router.include_router(settings.router)
api_v1_router.include_router(logs.router)
