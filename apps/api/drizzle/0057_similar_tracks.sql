CREATE INDEX CONCURRENTLY IF NOT EXISTS tracks_key_bpm_id_idx ON tracks (key, bpm, xata_id)
WHERE key IS NOT NULL AND bpm IS NOT NULL;
