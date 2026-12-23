
import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, make_url
from sqlalchemy.orm import DeclarativeBase, sessionmaker

# Load backend/.env
env_path = Path(__file__).resolve().parents[1] / ".env"
load_dotenv(env_path)

raw_database_url = os.getenv("DATABASE_URL")

if not raw_database_url:
    raise RuntimeError("DATABASE_URL is missing")

database_url = make_url(raw_database_url).set(
    drivername="mysql+pymysql",
    query={},
)

engine = create_engine(
    database_url,
    pool_pre_ping=True,
    pool_recycle=240,
    connect_args={
        "ssl": {},
    },
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)


class Base(DeclarativeBase):
    pass
