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


async def init_db() -> None:
    # Tortoise 1.x scopes the context to the task that called init();
    # the global fallback lets request handlers and worker tasks see it.
    await Tortoise.init(config=TORTOISE_ORM, _enable_global_fallback=True)
    await Tortoise.generate_schemas(safe=True)


async def close_db() -> None:
    await Tortoise.close_connections()
