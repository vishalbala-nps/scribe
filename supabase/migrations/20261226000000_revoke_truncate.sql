-- TRUNCATE empties a table and is not covered by row-level security.
-- The website never uses it, so signed-in and anonymous users do not need it.
revoke truncate on public."Notes", public."Folders" from anon, authenticated;
