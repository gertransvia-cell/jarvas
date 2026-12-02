-- Trigger-only helpers are not callable as application RPCs.
revoke all on function private.set_updated_at() from public, anon, authenticated;
revoke all on function private.touch_contact() from public, anon, authenticated;
