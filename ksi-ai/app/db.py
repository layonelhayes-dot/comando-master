import json
import sqlite3
from pathlib import Path
from datetime import datetime, timezone
from typing import Any

from app.config import get_settings


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def connect() -> sqlite3.Connection:
    path = Path(get_settings().database_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=15)
    connection.row_factory = sqlite3.Row
    return connection


def init_db() -> None:
    with connect() as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY,
                goal TEXT NOT NULL,
                status TEXT NOT NULL,
                plan_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)
        db.execute("""
            CREATE TABLE IF NOT EXISTS memories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scope TEXT NOT NULL,
                content TEXT NOT NULL,
                metadata_json TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL
            )
        """)
        db.execute("CREATE INDEX IF NOT EXISTS idx_tasks_created ON tasks(created_at)")
        db.execute("CREATE INDEX IF NOT EXISTS idx_memories_scope ON memories(scope)")


def save_task(task_id: str, goal: str, plan: list[str], status: str = "planned") -> dict[str, Any]:
    now = utc_now()
    with connect() as db:
        db.execute(
            """INSERT INTO tasks(id, goal, status, plan_json, created_at, updated_at)
               VALUES(?, ?, ?, ?, ?, ?)""",
            (task_id, goal, status, json.dumps(plan, ensure_ascii=False), now, now),
        )
    return get_task(task_id)  # type: ignore[return-value]


def get_task(task_id: str) -> dict[str, Any] | None:
    with connect() as db:
        row = db.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    if row is None:
        return None
    item = dict(row)
    item["plan"] = json.loads(item.pop("plan_json"))
    return item


def save_memory(scope: str, content: str, metadata: dict[str, Any] | None = None) -> int:
    with connect() as db:
        cursor = db.execute(
            "INSERT INTO memories(scope, content, metadata_json, created_at) VALUES(?, ?, ?, ?)",
            (scope, content, json.dumps(metadata or {}, ensure_ascii=False), utc_now()),
        )
        return int(cursor.lastrowid)


def list_memories(scope: str, limit: int = 20) -> list[dict[str, Any]]:
    with connect() as db:
        rows = db.execute(
            "SELECT * FROM memories WHERE scope = ? ORDER BY id DESC LIMIT ?",
            (scope, max(1, min(limit, 100))),
        ).fetchall()
    return [
        {
            "id": row["id"],
            "scope": row["scope"],
            "content": row["content"],
            "metadata": json.loads(row["metadata_json"]),
            "created_at": row["created_at"],
        }
        for row in rows
    ]
