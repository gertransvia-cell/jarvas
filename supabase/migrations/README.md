# Supabase migrations

Only reviewed, JARVAS-native migrations may be applied to `jarvas-production`.

The timestamped SQL files currently in this directory originated in the previous application setup. They are retained temporarily for functional reference only. They are **not** the schema baseline for the new system and must not be applied to the new database.

Before the first foundation migration is created, the legacy SQL files must be moved out of this executable migrations directory into a clearly marked archive/reference location. The first applied migrations must establish the new identity, workspace, authorization, RLS, and audit foundations.

Never apply migrations automatically from a legacy workflow or without reviewing the exact target project and SQL diff.
