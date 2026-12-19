"""Add provider routing and generated-media metadata.

Revision ID: c1d2e3f4a5b6
Revises: 9c22a134a7ef
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c1d2e3f4a5b6"
down_revision: Union[str, Sequence[str], None] = "9c22a134a7ef"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("messages", sa.Column("provider_name", sa.String(length=40), nullable=True))
    op.add_column("messages", sa.Column("model_name", sa.String(length=120), nullable=True))
    op.add_column("ai_requests", sa.Column("provider_name", sa.String(length=40), nullable=True))
    op.add_column(
        "uploaded_files",
        sa.Column("is_generated", sa.Boolean(), server_default=sa.text("0"), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("uploaded_files", "is_generated")
    op.drop_column("ai_requests", "provider_name")
    op.drop_column("messages", "model_name")
    op.drop_column("messages", "provider_name")
