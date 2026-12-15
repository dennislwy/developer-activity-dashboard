"""Async GitLab REST API v4 client with pagination, retry/backoff, and stat fallback."""

import asyncio
import logging
import re
from datetime import datetime
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx

from app.core.exceptions import UpstreamError
from app.core.logging import redact_secrets
from app.db.base import ensure_utc
from app.domains.commits.file_exclusions import (
    normalize_repo_path,
    parse_unified_diff_counts,
)
from app.domains.integrations.gitlab.schemas import (
    GitLabAuthTestResult,
    GitLabCommitData,
    GitLabCommitDiffFile,
    GitLabGroupData,
    GitLabProjectData,
)

logger = logging.getLogger(__name__)

_LINK_NEXT_RE = re.compile(r'<([^>]+)>;\s*rel="next"')
_RETRYABLE_STATUS_CODES: frozenset[int] = frozenset({429, 500, 502, 503, 504})


def _extract_next_link(link_header: str | None) -> str | None:
    """Parse an RFC 5988 Link header and return the URL marked rel='next'."""
    if not link_header:
        return None
    match = _LINK_NEXT_RE.search(link_header)
    return match.group(1) if match else None


def _parse_iso_datetime(raw: str) -> datetime:
    """Parse a GitLab ISO-8601 timestamp string into a timezone-aware UTC datetime."""
    normalized = raw.replace("Z", "+00:00")
    return ensure_utc(datetime.fromisoformat(normalized))


class GitLabClient:
    """Async client for a single configured GitLab instance."""

    def __init__(
        self,
        *,
        base_url: str,
        access_token: str,
        timeout_seconds: float = 30.0,
        max_retries: int = 4,
        max_concurrency: int = 4,
        backoff_base_seconds: float = 0.5,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        """Initialize the GitLab HTTP client.

        Args:
            base_url: Normalized GitLab instance URL (e.g. https://gitlab.example.com).
            access_token: Decrypted read-only GitLab access token.
            timeout_seconds: Per-request timeout in seconds.
            max_retries: Maximum retry attempts on 429, 5xx, or transport failures.
            max_concurrency: Maximum concurrent in-flight requests to this host.
            backoff_base_seconds: Base delay for exponential retry backoff.
            transport: Optional custom httpx transport (used in tests with MockTransport).
        """
        self._base_url = base_url.rstrip("/")
        self._access_token = access_token
        self._timeout = timeout_seconds
        self._max_retries = max_retries
        self._backoff_base = backoff_base_seconds
        self._semaphore = asyncio.Semaphore(max(1, max_concurrency))
        self._transport = transport

    def _build_client(self) -> httpx.AsyncClient:
        """Create a configured httpx.AsyncClient scoped to this GitLab host."""
        return httpx.AsyncClient(
            base_url=self._base_url,
            headers={
                "PRIVATE-TOKEN": self._access_token,
                "Accept": "application/json",
            },
            timeout=self._timeout,
            transport=self._transport,
        )

    async def _request(
        self,
        client: httpx.AsyncClient,
        method: str,
        url: str,
        *,
        params: dict[str, Any] | None = None,
    ) -> httpx.Response:
        """Execute an HTTP request with bounded concurrency and retry/backoff."""
        last_error: str = "Unknown GitLab transport error"
        for attempt in range(self._max_retries + 1):
            try:
                async with self._semaphore:
                    response = await client.request(method, url, params=params)
            except httpx.HTTPError as exc:
                last_error = redact_secrets(f"GitLab transport error: {exc}")
                if attempt < self._max_retries:
                    await asyncio.sleep(self._backoff_base * (2**attempt))
                    continue
                raise UpstreamError(last_error, code="gitlab_transport_error") from exc

            if response.status_code in _RETRYABLE_STATUS_CODES:
                last_error = f"GitLab returned HTTP {response.status_code}"
                if attempt < self._max_retries:
                    retry_after = self._retry_delay(response, attempt)
                    await asyncio.sleep(retry_after)
                    continue
                error_code = (
                    "gitlab_rate_limited" if response.status_code == 429 else "gitlab_http_error"
                )
                raise UpstreamError(last_error, code=error_code)

            if response.status_code in {401, 403}:
                raise UpstreamError(
                    f"GitLab authentication or authorization failed (HTTP {response.status_code})",
                    code="gitlab_auth_error",
                    status_code=502,
                )

            if response.status_code >= 400:
                raise UpstreamError(
                    f"GitLab API error (HTTP {response.status_code})",
                    code="gitlab_http_error",
                )

            return response

        raise UpstreamError(last_error, code="gitlab_request_failed")

    def _retry_delay(self, response: httpx.Response, attempt: int) -> float:
        """Calculate bounded wait duration from Retry-After header or exponential backoff."""
        raw_retry = response.headers.get("Retry-After")
        if raw_retry:
            try:
                return min(float(raw_retry), 30.0)
            except ValueError:
                pass
        delay: float = self._backoff_base * float(2**attempt)
        return min(delay, 30.0)

    async def test_connection(self) -> GitLabAuthTestResult:
        """Verify reachability and read authorization against the GitLab instance."""
        async with self._build_client() as client:
            try:
                # Checking /projects?per_page=1 works for personal, group, and project tokens.
                await self._request(
                    client,
                    "GET",
                    "/api/v4/projects",
                    params={"membership": "true", "simple": "true", "per_page": 1},
                )
            except UpstreamError as exc:
                return GitLabAuthTestResult(ok=False, error=redact_secrets(exc.message))

            gitlab_version: str | None = None
            try:
                version_resp = await self._request(client, "GET", "/api/v4/version")
                data = version_resp.json()
                if isinstance(data, dict) and data.get("version"):
                    gitlab_version = str(data["version"])
            except (UpstreamError, ValueError):
                # Some scoped tokens cannot read /version even when repository access works.
                gitlab_version = None

            return GitLabAuthTestResult(ok=True, gitlab_version=gitlab_version)

    async def list_projects(
        self,
        *,
        search: str | None = None,
        max_pages: int = 10,
    ) -> list[GitLabProjectData]:
        """Discover accessible GitLab projects following pagination links."""
        projects: list[GitLabProjectData] = []
        params: dict[str, Any] = {
            "membership": "true",
            "per_page": 100,
            "order_by": "last_activity_at",
            "sort": "desc",
        }
        if search:
            params["search"] = search.strip()

        async with self._build_client() as client:
            next_url: str | None = "/api/v4/projects"
            next_params: dict[str, Any] | None = params
            pages_read = 0

            while next_url and pages_read < max_pages:
                response = await self._request(client, "GET", next_url, params=next_params)
                payload = response.json()
                if not isinstance(payload, list):
                    raise UpstreamError("Unexpected GitLab projects response format")

                for item in payload:
                    if not isinstance(item, dict) or "id" not in item:
                        continue
                    projects.append(self._parse_project_item(item))

                pages_read += 1
                next_url, next_params = self._advance_page(
                    response=response,
                    base_path="/api/v4/projects",
                    base_params=params,
                )

        return projects

    async def list_groups(
        self,
        *,
        search: str | None = None,
        max_pages: int = 20,
    ) -> list[GitLabGroupData]:
        """Discover accessible GitLab groups and subgroups following pagination links."""
        groups: list[GitLabGroupData] = []
        params: dict[str, Any] = {
            "per_page": 100,
            "order_by": "path",
            "sort": "asc",
        }
        if search:
            params["search"] = search.strip()

        async with self._build_client() as client:
            next_url: str | None = "/api/v4/groups"
            next_params: dict[str, Any] | None = params
            pages_read = 0

            while next_url and pages_read < max_pages:
                response = await self._request(client, "GET", next_url, params=next_params)
                payload = response.json()
                if not isinstance(payload, list):
                    raise UpstreamError("Unexpected GitLab groups response format")

                for item in payload:
                    if not isinstance(item, dict) or "id" not in item:
                        continue
                    raw_parent = item.get("parent_id")
                    parent_id = int(raw_parent) if isinstance(raw_parent, int) else None
                    path = str(item.get("path") or item["id"])
                    full_path = str(item.get("full_path") or path)
                    groups.append(
                        GitLabGroupData(
                            gitlab_group_id=int(item["id"]),
                            parent_gitlab_group_id=parent_id,
                            name=str(item.get("name") or path),
                            path=path,
                            full_path=full_path,
                            description=(
                                str(item["description"]) if item.get("description") else None
                            ),
                            web_url=str(item.get("web_url") or ""),
                        )
                    )

                pages_read += 1
                next_url, next_params = self._advance_page(
                    response=response,
                    base_path="/api/v4/groups",
                    base_params=params,
                )

        return groups

    async def list_group_projects(
        self,
        gitlab_group_id: int,
        *,
        include_subgroups: bool = True,
        max_pages: int = 20,
    ) -> list[GitLabProjectData]:
        """Discover repositories under a GitLab group (optionally including nested subgroups)."""
        base_path = f"/api/v4/groups/{gitlab_group_id}/projects"
        params: dict[str, Any] = {
            "include_subgroups": "true" if include_subgroups else "false",
            "per_page": 100,
            "order_by": "path",
            "sort": "asc",
        }
        projects: list[GitLabProjectData] = []

        async with self._build_client() as client:
            next_url: str | None = base_path
            next_params: dict[str, Any] | None = params
            pages_read = 0

            while next_url and pages_read < max_pages:
                response = await self._request(client, "GET", next_url, params=next_params)
                payload = response.json()
                if not isinstance(payload, list):
                    raise UpstreamError("Unexpected GitLab group projects response format")

                for item in payload:
                    if not isinstance(item, dict) or "id" not in item:
                        continue
                    projects.append(self._parse_project_item(item))

                pages_read += 1
                next_url, next_params = self._advance_page(
                    response=response,
                    base_path=base_path,
                    base_params=params,
                )

        return projects

    async def get_project(self, gitlab_project_id: int) -> GitLabProjectData | None:
        """Fetch live metadata for one GitLab project by numeric ID, returning None on 404."""
        path = f"/api/v4/projects/{gitlab_project_id}"
        async with self._build_client() as client:
            try:
                response = await self._request(client, "GET", path)
            except UpstreamError as exc:
                if "HTTP 404" in exc.message:
                    return None
                raise
            payload = response.json()
            if not isinstance(payload, dict) or "id" not in payload:
                return None
            return self._parse_project_item(payload)

    @staticmethod
    def _parse_project_item(item: dict[str, Any]) -> GitLabProjectData:
        """Normalize a GitLab project JSON object including namespace and deletion status."""
        namespace = item.get("namespace")
        gitlab_group_id: int | None = None
        namespace_full_path: str | None = None
        if isinstance(namespace, dict):
            raw_ns_id = namespace.get("id")
            if namespace.get("kind") == "group" and isinstance(raw_ns_id, int):
                gitlab_group_id = raw_ns_id
            if namespace.get("full_path"):
                namespace_full_path = str(namespace["full_path"])

        raw_path = str(item.get("path") or "")
        repo_path = str(item.get("path_with_namespace") or raw_path or "")
        marked_for_deletion = bool(
            item.get("marked_for_deletion_on")
            or item.get("marked_for_deletion_at")
            or item.get("deletion_scheduled_at")
            or "-deletion_scheduled-" in raw_path
            or "-deletion_scheduled-" in repo_path
        )
        return GitLabProjectData(
            gitlab_project_id=int(item["id"]),
            gitlab_group_id=gitlab_group_id,
            namespace_full_path=namespace_full_path,
            name=str(item.get("name") or raw_path or item["id"]),
            repository_path=repo_path,
            description=str(item["description"]) if item.get("description") else None,
            web_url=str(item.get("web_url") or ""),
            default_branch=str(item.get("default_branch") or "main"),
            archived=bool(item.get("archived", False)),
            marked_for_deletion=marked_for_deletion,
        )

    async def list_commits(
        self,
        gitlab_project_id: int,
        *,
        since: datetime | None = None,
        until: datetime | None = None,
        all_refs: bool = True,
        ref_name: str | None = None,
    ) -> list[GitLabCommitData]:
        """Fetch commits with statistics across all pages for a GitLab project.

        With ``all_refs`` the commits of every branch are fetched one branch at a
        time and de-duplicated by SHA. Otherwise only ``ref_name`` is fetched, or
        the project's default branch when ``ref_name`` is None.

        Missing statistics on list entries trigger a single-commit fallback fetch.

        Args:
            gitlab_project_id: Numeric GitLab project ID.
            since: Only return commits committed at or after this time.
            until: Only return commits committed at or before this time.
            all_refs: Fetch the commits of all branches instead of one ref.
            ref_name: Branch or tag to fetch when ``all_refs`` is False.

        Returns:
            Unique commits with line statistics.

        Raises:
            UpstreamError: GitLab fails, returns an unexpected payload, or a commit
                still has no statistics after the fallback fetch. Missing stats are
                never silently recorded as zero.
        """
        commits: list[GitLabCommitData] = []
        seen_shas: set[str] = set()

        async with self._build_client() as client:
            # GitLab's `all=true` commit listing ignores `page` and repeats the first
            # page, so all-refs sync walks each branch, where pagination works.
            refs: list[str | None] = (
                list(await self._list_branch_names(client, gitlab_project_id))
                if all_refs
                else [ref_name]
            )
            for ref in refs:
                await self._collect_ref_commits(
                    client,
                    gitlab_project_id,
                    ref=ref,
                    since=since,
                    until=until,
                    seen_shas=seen_shas,
                    commits=commits,
                )

        return commits

    async def _list_branch_names(
        self,
        client: httpx.AsyncClient,
        gitlab_project_id: int,
    ) -> list[str]:
        """List every branch name of a GitLab project across all pages.

        Args:
            client: Open HTTP client for this GitLab host.
            gitlab_project_id: Numeric GitLab project ID.

        Returns:
            Branch names in GitLab order. Empty for a repository without branches.

        Raises:
            UpstreamError: GitLab fails or returns an unexpected payload.
        """
        base_path = f"/api/v4/projects/{gitlab_project_id}/repository/branches"
        params: dict[str, Any] = {"per_page": 100}
        names: list[str] = []

        next_url: str | None = base_path
        next_params: dict[str, Any] | None = params
        while next_url:
            response = await self._request(client, "GET", next_url, params=next_params)
            payload = response.json()
            if not isinstance(payload, list):
                raise UpstreamError("Unexpected GitLab branches response format")
            names.extend(
                str(item["name"]) for item in payload if isinstance(item, dict) and item.get("name")
            )
            next_url, next_params = self._advance_page(
                response=response,
                base_path=base_path,
                base_params=params,
            )
        return names

    async def _collect_ref_commits(
        self,
        client: httpx.AsyncClient,
        gitlab_project_id: int,
        *,
        ref: str | None,
        since: datetime | None,
        until: datetime | None,
        seen_shas: set[str],
        commits: list[GitLabCommitData],
    ) -> None:
        """Append the not-yet-seen commits of one ref to ``commits``.

        Args:
            client: Open HTTP client for this GitLab host.
            gitlab_project_id: Numeric GitLab project ID.
            ref: Branch or tag name, or None for the default branch.
            since: Only return commits committed at or after this time.
            until: Only return commits committed at or before this time.
            seen_shas: SHAs already collected. Updated in place.
            commits: Collected commits. Updated in place.

        Raises:
            UpstreamError: GitLab fails, returns an unexpected payload, or a commit
                still has no statistics after the fallback fetch.
        """
        base_path = f"/api/v4/projects/{gitlab_project_id}/repository/commits"
        params: dict[str, Any] = {
            "with_stats": "true",
            "per_page": 100,
        }
        if ref:
            params["ref_name"] = ref
        if since is not None:
            params["since"] = ensure_utc(since).isoformat()
        if until is not None:
            params["until"] = ensure_utc(until).isoformat()

        next_url: str | None = base_path
        next_params: dict[str, Any] | None = params

        while next_url:
            response = await self._request(client, "GET", next_url, params=next_params)
            payload = response.json()
            if not isinstance(payload, list):
                raise UpstreamError("Unexpected GitLab commits response format")

            for raw in payload:
                if not isinstance(raw, dict) or not raw.get("id"):
                    continue
                sha = str(raw["id"])
                if sha in seen_shas:
                    continue
                seen_shas.add(sha)

                record = raw
                stats = record.get("stats")
                if not self._has_valid_stats(stats):
                    record = await self._fetch_single_commit(client, gitlab_project_id, sha)
                    stats = record.get("stats")
                    if not self._has_valid_stats(stats):
                        raise UpstreamError(
                            f"GitLab commit {sha[:12]} is missing line statistics",
                            code="gitlab_missing_commit_stats",
                        )

                assert isinstance(stats, dict)
                parent_ids = record.get("parent_ids")
                parent_count = len(parent_ids) if isinstance(parent_ids, list) else 0
                committed_raw = str(record.get("committed_date") or record.get("created_at") or "")
                authored_raw = str(record.get("authored_date") or committed_raw)

                commits.append(
                    GitLabCommitData(
                        sha=sha,
                        author_name=str(record.get("author_name") or "Unknown"),
                        author_email=str(record.get("author_email") or ""),
                        authored_at=_parse_iso_datetime(authored_raw),
                        committed_at=_parse_iso_datetime(committed_raw),
                        title=str(record.get("title") or "").strip() or sha[:7],
                        message=str(record.get("message") or record.get("title") or ""),
                        parent_count=parent_count,
                        additions=int(stats["additions"]),
                        deletions=int(stats["deletions"]),
                        web_url=str(record.get("web_url") or ""),
                    )
                )

            next_url, next_params = self._advance_page(
                response=response,
                base_path=base_path,
                base_params=params,
            )

    async def list_commit_branches(self, gitlab_project_id: int, sha: str) -> list[str]:
        """Fetch observed branch refs containing the given commit SHA."""
        path = f"/api/v4/projects/{gitlab_project_id}/repository/commits/{sha}/refs"
        async with self._build_client() as client:
            response = await self._request(client, "GET", path, params={"type": "branch"})
            payload = response.json()
            if not isinstance(payload, list):
                return []
            names = {
                str(item["name"]).strip()
                for item in payload
                if isinstance(item, dict) and item.get("name")
            }
            return sorted(names)

    async def list_commit_diffs(
        self,
        gitlab_project_id: int,
        sha: str,
        *,
        max_pages: int = 20,
    ) -> list[GitLabCommitDiffFile]:
        """Fetch per-file diff statistics for a commit from GitLab REST API v4."""
        base_path = f"/api/v4/projects/{gitlab_project_id}/repository/commits/{sha}/diff"
        params: dict[str, Any] = {"per_page": 100}
        files_by_path: dict[str, GitLabCommitDiffFile] = {}

        async with self._build_client() as client:
            next_url: str | None = base_path
            next_params: dict[str, Any] | None = params
            pages_read = 0

            while next_url and pages_read < max_pages:
                response = await self._request(client, "GET", next_url, params=next_params)
                payload = response.json()
                if not isinstance(payload, list):
                    raise UpstreamError(
                        f"Unexpected GitLab commit diff response format for {sha[:12]}"
                    )

                for item in payload:
                    if not isinstance(item, dict):
                        continue
                    new_path = normalize_repo_path(str(item.get("new_path") or ""))
                    old_path = normalize_repo_path(str(item.get("old_path") or ""))
                    file_path = new_path or old_path
                    if not file_path:
                        continue
                    stored_old_path = old_path if (old_path and old_path != file_path) else None
                    raw_diff = item.get("diff")
                    additions, deletions = parse_unified_diff_counts(
                        raw_diff if isinstance(raw_diff, str) else None
                    )
                    is_generated = bool(item.get("generated_file", False))
                    too_large = bool(item.get("too_large", False) or item.get("collapsed", False))
                    files_by_path[file_path] = GitLabCommitDiffFile(
                        file_path=file_path,
                        old_path=stored_old_path,
                        additions=additions,
                        deletions=deletions,
                        is_generated=is_generated,
                        too_large=too_large,
                    )

                pages_read += 1
                next_url, next_params = self._advance_page(
                    response=response,
                    base_path=base_path,
                    base_params=params,
                )

        return list(files_by_path.values())

    async def _fetch_single_commit(
        self,
        client: httpx.AsyncClient,
        gitlab_project_id: int,
        sha: str,
    ) -> dict[str, Any]:
        """Retrieve a single commit detail payload when stats are absent from list output."""
        path = f"/api/v4/projects/{gitlab_project_id}/repository/commits/{sha}"
        response = await self._request(client, "GET", path)
        data = response.json()
        if not isinstance(data, dict):
            raise UpstreamError(f"Unexpected GitLab commit detail format for {sha[:12]}")
        return data

    @staticmethod
    def _has_valid_stats(stats: Any) -> bool:
        """Return True when commit stats include non-negative additions and deletions."""
        if not isinstance(stats, dict):
            return False
        additions = stats.get("additions")
        deletions = stats.get("deletions")
        return (
            isinstance(additions, int)
            and isinstance(deletions, int)
            and additions >= 0
            and deletions >= 0
        )

    @staticmethod
    def _advance_page(
        *,
        response: httpx.Response,
        base_path: str,
        base_params: dict[str, Any],
    ) -> tuple[str | None, dict[str, Any] | None]:
        """Determine the next pagination request without relying on total-page headers."""
        next_link = _extract_next_link(response.headers.get("Link"))
        if next_link:
            return next_link, None

        next_page = (response.headers.get("x-next-page") or "").strip()
        if next_page:
            updated_params = dict(base_params)
            updated_params["page"] = next_page
            return base_path, updated_params

        return None, None

    def _normalize_avatar_url(self, raw_url: Any) -> str | None:
        """Resolve a relative or absolute GitLab avatar URL and reject non-HTTP schemes."""
        if not isinstance(raw_url, str):
            return None
        trimmed = raw_url.strip()
        if not trimmed:
            return None
        resolved = urljoin(f"{self._base_url}/", trimmed)
        parsed = urlparse(resolved)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            return None
        return resolved

    @staticmethod
    def _normalize_alnum_tokens(value: str) -> list[str]:
        """Split a name or CamelCase handle into lowercased alphanumeric tokens."""
        spaced = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", value)
        spaced = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1 \2", spaced)
        return [tok for tok in re.split(r"[^a-z0-9]+", spaced.casefold()) if tok]

    @classmethod
    def _match_member_user(
        cls,
        members: list[dict[str, Any]],
        *,
        emails: list[str],
        candidate_names: list[str],
    ) -> dict[str, Any] | None:
        """Uniquely match a GitLab project member by email, normalized name, or email local-part."""
        if not members:
            return None

        email_set = {e.strip().casefold() for e in emails if e.strip()}
        # Tier 1: exact email or public_email match.
        email_matches = [
            m
            for m in members
            if str(m.get("email") or "").strip().casefold() in email_set
            or str(m.get("public_email") or "").strip().casefold() in email_set
        ]
        if len(email_matches) == 1:
            return email_matches[0]

        # Tier 2: exact normalized name, sorted word tokens, or compact alphanumeric match
        # (handles "Chun Kit Wong" vs "WongChunKit" / "ChunKitWong").
        name_token_sets: set[tuple[str, ...]] = set()
        name_compacts: set[str] = set()
        for raw_name in candidate_names:
            tokens = cls._normalize_alnum_tokens(raw_name)
            if tokens:
                name_token_sets.add(tuple(sorted(tokens)))
                compact = "".join(tokens)
                if len(compact) >= 3:
                    name_compacts.add(compact)

        if name_token_sets or name_compacts:
            name_matches: list[dict[str, Any]] = []
            for member in members:
                member_name_tokens = cls._normalize_alnum_tokens(str(member.get("name") or ""))
                member_user_tokens = cls._normalize_alnum_tokens(str(member.get("username") or ""))
                member_name_compact = "".join(member_name_tokens)
                member_user_compact = "".join(member_user_tokens)
                matched = (
                    (
                        bool(member_name_tokens)
                        and tuple(sorted(member_name_tokens)) in name_token_sets
                    )
                    or (
                        bool(member_user_tokens)
                        and tuple(sorted(member_user_tokens)) in name_token_sets
                    )
                    or (member_name_compact in name_compacts)
                    or (member_user_compact in name_compacts)
                )
                if matched:
                    name_matches.append(member)
            if len(name_matches) == 1:
                return name_matches[0]

        # Tier 3: email local-part match against GitLab username (e.g. calvin -> calvin_gsfcorp).
        local_parts = [
            "".join(cls._normalize_alnum_tokens(e.split("@", 1)[0])) for e in email_set if "@" in e
        ]
        local_parts = [lp for lp in local_parts if len(lp) >= 4]
        if local_parts:
            handle_matches: list[dict[str, Any]] = []
            for member in members:
                username_compact = "".join(
                    cls._normalize_alnum_tokens(str(member.get("username") or ""))
                )
                if not username_compact:
                    continue
                if any(
                    username_compact == lp or username_compact.startswith(lp) for lp in local_parts
                ):
                    handle_matches.append(member)
            if len(handle_matches) == 1:
                return handle_matches[0]

        return None

    async def _fetch_user_avatar_by_id(
        self,
        client: httpx.AsyncClient,
        user_id: int,
    ) -> str | None:
        """Fetch a user's canonical avatar URL from `GET /api/v4/users/{user_id}`."""
        try:
            resp = await self._request(client, "GET", f"/api/v4/users/{user_id}")
            payload = resp.json()
        except (UpstreamError, ValueError):
            return None
        if isinstance(payload, dict):
            return self._normalize_avatar_url(payload.get("avatar_url"))
        return None

    async def resolve_user_avatar(
        self,
        *,
        emails: list[str],
        gitlab_user_ids: list[int],
        candidate_names: list[str] | None = None,
        gitlab_project_ids: list[int] | None = None,
        size: int = 192,
    ) -> tuple[str | None, int | None]:
        """Resolve a developer's GitLab `(avatar_url, gitlab_user_id)` with user-ID priority.

        Resolution order:
        1. Saved `gitlab_user_ids` via `GET /api/v4/users/{user_id}`.
        2. Email lookup via `GET /api/v4/users?search={email}` -> `GET /api/v4/users/{user_id}`.
        3. Project member lookup via `GET /api/v4/projects/{project_id}/members/all` on projects
           the developer committed to -> `GET /api/v4/users/{user_id}`.
        4. Last-resort fallback to `GET /api/v4/avatar?email={email}&size={size}`.
        """
        async with self._build_client() as client:
            # 1. Saved GitLab user IDs go directly to /api/v4/users/{user_id}.
            for user_id in gitlab_user_ids:
                url = await self._fetch_user_avatar_by_id(client, user_id)
                if url:
                    return url, user_id

            # 2. Email lookup via /api/v4/users?search={email} (public emails / admin tokens).
            for email in emails:
                try:
                    users_resp = await self._request(
                        client,
                        "GET",
                        "/api/v4/users",
                        params={"search": email, "per_page": 5},
                    )
                    users = users_resp.json()
                except (UpstreamError, ValueError):
                    continue
                if isinstance(users, list):
                    lowered = email.strip().casefold()
                    exact = [
                        u
                        for u in users
                        if isinstance(u, dict)
                        and str(u.get("email") or u.get("public_email") or "").strip().casefold()
                        == lowered
                    ]
                    candidates = exact if exact else (users if len(users) == 1 else [])
                    for user in candidates:
                        if not isinstance(user, dict):
                            continue
                        raw_id = user.get("id")
                        matched_user_id: int | None = (
                            int(raw_id) if isinstance(raw_id, int) else None
                        )
                        if matched_user_id is not None:
                            url = await self._fetch_user_avatar_by_id(client, matched_user_id)
                            if url:
                                return url, matched_user_id
                        url = self._normalize_avatar_url(user.get("avatar_url"))
                        if url:
                            return url, matched_user_id

            # 3. Project members lookup on repositories where this developer has commits.
            if gitlab_project_ids:
                members_by_id: dict[int, dict[str, Any]] = {}
                for gl_project_id in gitlab_project_ids[:5]:
                    try:
                        m_resp = await self._request(
                            client,
                            "GET",
                            f"/api/v4/projects/{gl_project_id}/members/all",
                            params={"per_page": 100},
                        )
                        payload = m_resp.json()
                    except (UpstreamError, ValueError):
                        continue
                    if not isinstance(payload, list):
                        continue
                    for item in payload:
                        if isinstance(item, dict) and isinstance(item.get("id"), int):
                            members_by_id[int(item["id"])] = item

                matched_member = self._match_member_user(
                    list(members_by_id.values()),
                    emails=emails,
                    candidate_names=candidate_names or [],
                )
                if matched_member is not None:
                    user_id = int(matched_member["id"])
                    url = await self._fetch_user_avatar_by_id(client, user_id)
                    if not url:
                        url = self._normalize_avatar_url(matched_member.get("avatar_url"))
                    if url:
                        return url, user_id

            # 4. Last-resort fallback to /api/v4/avatar?email={email}.
            for email in emails:
                try:
                    resp = await self._request(
                        client,
                        "GET",
                        "/api/v4/avatar",
                        params={"email": email, "size": size},
                    )
                    payload = resp.json()
                except (UpstreamError, ValueError):
                    payload = None
                if isinstance(payload, dict):
                    url = self._normalize_avatar_url(payload.get("avatar_url"))
                    if url:
                        return url, None

        return None, None

    async def resolve_user_avatar_url(
        self,
        *,
        emails: list[str],
        gitlab_user_ids: list[int],
        candidate_names: list[str] | None = None,
        gitlab_project_ids: list[int] | None = None,
        size: int = 192,
    ) -> str | None:
        """Resolve a developer's GitLab avatar URL via `resolve_user_avatar`."""
        url, _ = await self.resolve_user_avatar(
            emails=emails,
            gitlab_user_ids=gitlab_user_ids,
            candidate_names=candidate_names,
            gitlab_project_ids=gitlab_project_ids,
            size=size,
        )
        return url

    async def download_avatar_bytes(self, avatar_url: str, *, max_bytes: int = 200 * 1024) -> bytes:
        """Download avatar image bytes without leaking GitLab tokens to external origins."""
        base_parsed = urlparse(self._base_url)
        current_url = avatar_url

        async with httpx.AsyncClient(
            timeout=self._timeout,
            transport=self._transport,
            follow_redirects=False,
        ) as client:
            for _ in range(4):
                parsed = urlparse(current_url)
                if parsed.scheme not in {"http", "https"} or not parsed.netloc:
                    raise UpstreamError("GitLab returned an invalid avatar URL.")

                headers = {"Accept": "image/*"}
                if parsed.scheme == base_parsed.scheme and parsed.netloc == base_parsed.netloc:
                    headers["PRIVATE-TOKEN"] = self._access_token

                try:
                    async with self._semaphore:
                        response = await client.get(current_url, headers=headers)
                except httpx.HTTPError as exc:
                    raise UpstreamError(
                        redact_secrets(f"Failed to download GitLab avatar: {exc}"),
                        code="gitlab_avatar_download_error",
                    ) from exc

                if response.status_code in {301, 302, 303, 307, 308}:
                    location = response.headers.get("location")
                    if not location:
                        raise UpstreamError("GitLab avatar redirect missing Location header.")
                    current_url = urljoin(current_url, location)
                    continue

                if response.status_code >= 400:
                    raise UpstreamError(
                        f"Could not download GitLab avatar (HTTP {response.status_code}).",
                        code="gitlab_avatar_download_error",
                    )

                raw = response.content
                if len(raw) > max_bytes:
                    raise UpstreamError(
                        "GitLab avatar image exceeds the maximum file size of 200 KB.",
                        code="avatar_too_large",
                        status_code=422,
                    )
                return raw

        raise UpstreamError("Too many redirects while downloading GitLab avatar.")
