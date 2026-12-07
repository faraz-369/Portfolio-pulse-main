from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import settings

if settings.database_url.startswith("sqlite"):
    connect_args = {"check_same_thread": False}
    engine_options = {}
    pool_class = None
else:
    connect_args = {
        "connect_timeout": settings.db_connect_timeout,
        "options": f"-c statement_timeout={settings.db_statement_timeout_ms}",
    }
    engine_options = {
        "pool_pre_ping": True,
        "pool_recycle": settings.db_pool_recycle,
        "pool_size": settings.db_pool_size,
        "max_overflow": settings.db_max_overflow,
    }
    pool_class = (
        NullPool
        if "pooler.supabase.com" in settings.database_url
        and ":6543/" in settings.database_url
        else None
    )

engine_options["connect_args"] = connect_args
if pool_class is not None:
    engine_options["poolclass"] = pool_class
engine = create_engine(
    settings.database_url,
    **engine_options,
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
