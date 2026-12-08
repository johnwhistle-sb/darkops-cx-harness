CREATE TABLE final_eval_rooms (
    writer_hash TEXT PRIMARY KEY NOT NULL,
    room TEXT NOT NULL UNIQUE,
    revision INTEGER NOT NULL DEFAULT 0,
    entries TEXT NOT NULL DEFAULT '[]',
    last_run TEXT
);
