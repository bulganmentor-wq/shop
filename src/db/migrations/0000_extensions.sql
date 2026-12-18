-- Trigram matching for fuzzy (Mongolian) product search. Must exist before the GIN trgm index.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
