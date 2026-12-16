CREATE TABLE photo_chunks (
  photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  part INTEGER NOT NULL,
  payload BLOB NOT NULL,
  PRIMARY KEY (photo_id, part)
);
