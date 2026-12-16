CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL, verifier TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE attempts (bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE entries (
  day TEXT PRIMARY KEY, title TEXT NOT NULL, html TEXT NOT NULL, plain TEXT NOT NULL,
  mood TEXT NOT NULL, song TEXT NOT NULL, tags TEXT NOT NULL, favorite INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL, modified TEXT NOT NULL, deleted TEXT, revision INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX entries_archive ON entries(deleted, day);
--> statement-breakpoint
CREATE TABLE photos (
  id TEXT PRIMARY KEY, day TEXT NOT NULL REFERENCES entries(day),
  name TEXT NOT NULL, type TEXT NOT NULL, bytes INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX photos_day ON photos(day);
