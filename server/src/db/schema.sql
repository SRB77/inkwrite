CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid (),
    name            TEXT NOT NULL,
    email           TEXT NOT NULL UNIQUE,
    avatar_url      TEXT,
    password_hash   TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;

CREATE TABLE IF NOT EXISTS whiteboards (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid (),
    title           TEXT NOT NULL,
    description     TEXT,
    background      TEXT NOT NULL DEFAULT 'dots',
    bg_color        TEXT NOT NULL DEFAULT '#ffffff',
    owner_id        UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS whiteboard_members (
    whiteboard_id    UUID NOT NULL REFERENCES whiteboards (id) ON DELETE CASCADE,
    user_id          UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    role             TEXT NOT NULL DEFAULT 'editor',
    joined_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (whiteboard_id, user_id)
);

CREATE TABLE IF NOT EXISTS elements (
id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
whiteboard_id   UUID NOT NULL REFERENCES whiteboards (id) ON DELETE CASCADE,
type            TEXT NOT NULL,
data            JSONB NOT NULL DEFAULT '{}'::jsonb,
Z               DOUBLE PRECISION NOT NULL DEFAULT 1000,
created_by      UUID REFERENCES users (id) ON DELETE SET NULL,
created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_whiteboards_owner ON whiteboards (owner_id);
CREATE INDEX IF NOT EXISTS idx_elements_board ON elements (whiteboard_id);
CREATE INDEX IF NOT EXISTS idx_members_user ON whiteboard_members (user_id);
CREATE INDEX IF NOT EXISTS idx_members_board ON whiteboard_members (whiteboard_id);

CREATE TABLE IF NOT EXISTS board_invitations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    whiteboard_id   UUID NOT NULL REFERENCES whiteboards (id) ON DELETE CASCADE,
    invited_by      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    email           TEXT NOT NULL,
    role            TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('editor', 'viewer')),
    token_hash      TEXT NOT NULL UNIQUE,
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'accepted', 'declined', 'revoked', 'expired')),
    expires_at      TIMESTAMPTZ NOT NULL,
    accepted_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_board_invitations_board
  ON board_invitations (whiteboard_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pending_board_invitation
  ON board_invitations (whiteboard_id, lower(email))
  WHERE status = 'pending';
