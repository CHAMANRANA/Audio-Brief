from tortoise import Tortoise

from config import settings

TORTOISE_ORM = {
    "connections": {"default": settings.db_url},
    "apps": {
        "models": {
            "models": ["models"],
            "default_connection": "default",
        }
    },
}


async def _migrate_columns() -> None:
    """Add columns introduced after a table was first created (SQLite has no
    IF NOT EXISTS for ADD COLUMN)."""
    conn = Tortoise.get_connection("default")
    _, rows = await conn.execute_query("PRAGMA table_info(custom_subtitles)")
    columns = {row["name"] for row in rows}
    if "name" not in columns:
        await conn.execute_script("ALTER TABLE custom_subtitles ADD COLUMN name VARCHAR(120)")


async def init_db() -> None:
    # Tortoise 1.x scopes the context to the task that called init();
    # the global fallback lets request handlers and worker tasks see it.
    await Tortoise.init(config=TORTOISE_ORM, _enable_global_fallback=True)
    await Tortoise.generate_schemas(safe=True)
    await _migrate_columns()


async def close_db() -> None:
    await Tortoise.close_connections()
