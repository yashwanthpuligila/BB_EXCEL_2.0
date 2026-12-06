"""
Bring an existing BB_EXL database up to the current schema without touching its data.

Base.metadata.create_all creates missing tables but never adds columns to tables that already
exist. Columns added to existing tables in later versions are listed here and added on start-up
(nullable, no default rewrite of existing rows), on SQLite and PostgreSQL alike. Each step checks
first, so running it again changes nothing.
"""
from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

# (table, column, SQL type) — every entry must be nullable so existing rows stay valid.
ADDED_COLUMNS: list[tuple[str, str, str]] = [
    ("customers", "notes", "TEXT"),
    ("products", "hsn_code", "VARCHAR(16)"),
]


def upgrade_schema(engine: Engine) -> list[str]:
    """Add any missing columns from ADDED_COLUMNS. Returns "table.column" for each one added."""
    added: list[str] = []
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    with engine.begin() as conn:
        for table, column, sql_type in ADDED_COLUMNS:
            if table not in existing_tables:
                continue  # create_all makes it with every column
            columns = {c["name"] for c in inspector.get_columns(table)}
            if column in columns:
                continue
            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {sql_type}"))
            added.append(f"{table}.{column}")
    return added


def prepare_database(engine: Engine) -> list[str]:
    """Create missing tables, then add missing columns. Safe to run on every start-up."""
    from app.db.base import Base
    import app.models  # noqa: F401  registers every model on Base.metadata

    Base.metadata.create_all(bind=engine)
    return upgrade_schema(engine)
