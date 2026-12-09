import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from alembic import context

from backend import models  # noqa: F401  (registers the tables)
from backend.db import Base, database_url, make_engine

target_metadata = Base.metadata


def run_migrations_online() -> None:
    engine = make_engine(database_url())
    with engine.connect() as conn:
        context.configure(connection=conn, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


run_migrations_online()
