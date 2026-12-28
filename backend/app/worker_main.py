"""Standalone scheduled and queued GitLab sync worker process."""

import asyncio
import contextlib
import logging
import signal
import socket
import time
import uuid

import app.db.models  # noqa: F401
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging, redact_secrets
from app.db.session import create_engine_from_url, create_session_factory
from app.domains.logs.service import SystemLogService, record_system_log_safely
from app.domains.sync.service import SyncService

logger = logging.getLogger(__name__)


async def run_worker_once(
    settings: Settings,
    *,
    worker_id: str,
) -> int:
    """Run one schedule-check and queue-drain cycle.

    Returns:
        Number of sync runs processed in this cycle.
    """
    engine = create_engine_from_url(settings.database_url, echo=settings.db_echo)
    session_factory = create_session_factory(engine)
    try:
        async with session_factory() as session:
            service = SyncService(session=session, settings=settings)
            await service.enqueue_due_scheduled_runs()
            results = await service.process_queued_runs(worker_id=worker_id)
            return len(results)
    finally:
        await engine.dispose()


async def run_worker_loop(settings: Settings) -> None:
    """Continuously poll for scheduled and manually requested GitLab sync runs."""
    worker_id = f"{socket.gethostname()}-{uuid.uuid4().hex[:8]}"
    stop_event = asyncio.Event()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        # Windows event loops do not support add_signal_handler; KeyboardInterrupt handles stop.
        with contextlib.suppress(NotImplementedError):
            loop.add_signal_handler(sig, stop_event.set)

    engine = create_engine_from_url(settings.database_url, echo=settings.db_echo)
    session_factory = create_session_factory(engine)
    logger.info("GitLab sync worker started (worker_id=%s)", worker_id)
    last_metadata_sync: float | None = None

    try:
        while not stop_event.is_set():
            try:
                async with session_factory() as session:
                    service = SyncService(session=session, settings=settings)
                    now_mono = time.monotonic()
                    if (
                        last_metadata_sync is None
                        or now_mono - last_metadata_sync >= settings.sync_interval_seconds
                    ):
                        await service.sync_all_active_connections_metadata()
                        pruned = await SystemLogService(session, settings).prune_expired(
                            settings.system_log_retention_days
                        )
                        if pruned:
                            logger.info("Pruned %d expired system log record(s)", pruned)
                        last_metadata_sync = now_mono
                    await service.enqueue_due_scheduled_runs()
                    results = await service.process_queued_runs(worker_id=worker_id)
                    if results:
                        logger.info("Processed %d sync run(s)", len(results))
            except Exception as exc:
                logger.exception("Unhandled error in worker cycle")
                await record_system_log_safely(
                    session_factory,
                    level="ERROR",
                    category="sync",
                    event="sync.worker.error",
                    source="worker",
                    actor_label="worker",
                    message=f"Unhandled error in worker cycle: {redact_secrets(str(exc))}",
                    details={"error_type": type(exc).__name__},
                )

            try:
                await asyncio.wait_for(
                    stop_event.wait(),
                    timeout=settings.worker_poll_interval_seconds,
                )
            except TimeoutError:
                continue
    finally:
        await engine.dispose()
        logger.info("GitLab sync worker stopped (worker_id=%s)", worker_id)


def main() -> None:
    """Process entrypoint for `python -m app.worker_main`."""
    settings = get_settings()
    configure_logging(settings.log_level)
    try:
        asyncio.run(run_worker_loop(settings))
    except KeyboardInterrupt:
        logger.info("Worker interrupted; shutting down.")


if __name__ == "__main__":
    main()
