# Supabase migrations

Only reviewed, JARVAS-native migrations belong in this directory and may be applied to `jarvas-production`.

The previous application's timestamped SQL files were moved to `supabase/legacy_reference/migrations/`. They are retained solely as functional reference material. They are not the schema baseline for the new system and must never be applied to the new database.

The first JARVAS-native migrations will establish identity, workspaces, authorization, RLS, and audit foundations. They must be authored independently, reviewed, applied to the explicitly verified project, and tested afterward.

Never apply migrations automatically from an old workflow or without reviewing the exact target project and SQL diff.
