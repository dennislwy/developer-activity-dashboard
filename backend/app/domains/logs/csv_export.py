"""Formula-safe CSV serialization for admin system log exports."""

import csv
import io
from collections.abc import Iterable
from zoneinfo import ZoneInfo

from app.db.base import ensure_utc
from app.domains.commits.csv_export import sanitize_csv_cell
from app.domains.logs.models import SystemLog

SYSTEM_LOGS_CSV_HEADERS: tuple[str, ...] = (
    "Date",
    "Time",
    "Level",
    "Category",
    "Source",
    "Event",
    "Message",
    "Actor",
    "IP address",
    "HTTP method",
    "Request path",
    "Status code",
    "Details",
)


def render_system_logs_csv(rows: Iterable[SystemLog], *, tz: ZoneInfo) -> str:
    """Serialize matching system log rows into a formula-safe UTF-8 CSV string."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, quoting=csv.QUOTE_MINIMAL, lineterminator="\n")
    writer.writerow(SYSTEM_LOGS_CSV_HEADERS)

    for entry in rows:
        local_dt = ensure_utc(entry.created_at).astimezone(tz)
        writer.writerow(
            [
                local_dt.strftime("%Y-%m-%d"),
                local_dt.strftime("%H:%M:%S"),
                entry.level,
                entry.category,
                entry.source,
                sanitize_csv_cell(entry.event),
                sanitize_csv_cell(entry.message.replace("\r\n", "\n").strip()),
                sanitize_csv_cell(entry.actor_label or "System"),
                sanitize_csv_cell(entry.ip_address or ""),
                sanitize_csv_cell(entry.request_method or ""),
                sanitize_csv_cell(entry.request_path or ""),
                entry.status_code if entry.status_code is not None else "",
                sanitize_csv_cell(entry.details_json or ""),
            ]
        )

    return buffer.getvalue()
