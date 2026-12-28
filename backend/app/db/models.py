"""Central registry importing all ORM models so SQLAlchemy metadata is complete."""

from app.domains.auth.models import User
from app.domains.commits.models import Commit, CommitBranch, CommitFile, FileExclusionConfig
from app.domains.developers.models import Developer, DeveloperIdentity
from app.domains.integrations.models import IntegrationConnection
from app.domains.logs.models import SystemLog
from app.domains.projects.models import GitLabGroup, Project
from app.domains.sync.models import ProjectSyncState, SyncRun

__all__ = [
    "Commit",
    "CommitBranch",
    "CommitFile",
    "Developer",
    "DeveloperIdentity",
    "FileExclusionConfig",
    "GitLabGroup",
    "IntegrationConnection",
    "Project",
    "ProjectSyncState",
    "SyncRun",
    "SystemLog",
    "User",
]
