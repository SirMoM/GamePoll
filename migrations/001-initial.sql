-- Poll rows are never deleted; a Poll is Closed by setting closed_at/closed_reason.
-- Timestamps are Unix epoch milliseconds.
CREATE TABLE poll (
    message_id    TEXT PRIMARY KEY,
    guild_id      TEXT NOT NULL,
    channel_id    TEXT NOT NULL,
    role_id       TEXT NOT NULL,
    creator_id    TEXT NOT NULL,
    start_text    TEXT NOT NULL,
    start_at      INTEGER,
    expires_at    INTEGER,
    backup_only   INTEGER NOT NULL DEFAULT 0,
    created_at    INTEGER NOT NULL,
    closed_at     INTEGER,
    closed_reason TEXT CHECK (closed_reason IN ('expired', 'deleted', 'cancelled'))
);
CREATE INDEX poll_guild ON poll (guild_id);
CREATE INDEX poll_open_expiry ON poll (expires_at) WHERE closed_at IS NULL;

CREATE TABLE answer (
    message_id TEXT NOT NULL REFERENCES poll (message_id),
    user_id    TEXT NOT NULL,
    status     TEXT NOT NULL CHECK (status IN ('roster', 'backup')),
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (message_id, user_id)
);

-- Join history: append-only (the one exception is undoing a click whose edit failed).
CREATE TABLE answer_event (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id  TEXT NOT NULL REFERENCES poll (message_id),
    user_id     TEXT NOT NULL,
    at          INTEGER NOT NULL,
    from_status TEXT CHECK (from_status IN ('roster', 'backup')),
    to_status   TEXT CHECK (to_status IN ('roster', 'backup'))
);
CREATE INDEX answer_event_poll ON answer_event (message_id);

CREATE TABLE player (
    user_id      TEXT PRIMARY KEY,
    username     TEXT NOT NULL,
    display_name TEXT NOT NULL
);
