"""Add private user uploads and message attachment links.

Revision ID: 9c22a134a7ef
Revises: 647c0e6d455a
Create Date: 2026-12-16
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "9c22a134a7ef"
down_revision: Union[str, Sequence[str], None] = "647c0e6d455a"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "uploaded_files",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=120), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("storage_key", sa.String(length=512), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("storage_key"),
    )
    op.create_index("ix_uploaded_files_id", "uploaded_files", ["id"])
    op.create_index("ix_uploaded_files_user_id", "uploaded_files", ["user_id"])
    op.create_index(
        "ix_uploaded_files_user_created",
        "uploaded_files",
        ["user_id", "created_at"],
    )
    op.create_table(
        "message_attachments",
        sa.Column("message_id", sa.Integer(), nullable=False),
        sa.Column("uploaded_file_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["message_id"], ["messages.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["uploaded_file_id"], ["uploaded_files.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("message_id", "uploaded_file_id"),
    )
    op.create_index(
        "ix_message_attachments_file_id",
        "message_attachments",
        ["uploaded_file_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_message_attachments_file_id", table_name="message_attachments")
    op.drop_table("message_attachments")
    op.drop_index("ix_uploaded_files_user_created", table_name="uploaded_files")
    op.drop_index("ix_uploaded_files_user_id", table_name="uploaded_files")
    op.drop_index("ix_uploaded_files_id", table_name="uploaded_files")
    op.drop_table("uploaded_files")
