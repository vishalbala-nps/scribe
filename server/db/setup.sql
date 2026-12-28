-- Prepares PostgreSQL for Scribe. Running it again is safe. For psql, as the user
-- "postgres". The password for scribe_api comes from the variable SCRIBE_DB_PASSWORD.
\set ON_ERROR_STOP on
\getenv api_password SCRIBE_DB_PASSWORD

-- The account of the running API. It can only do what the migrations allow it.
select 'create role scribe_api'
where not exists (select from pg_roles where rolname = 'scribe_api') \gexec
alter role scribe_api login password :'api_password';

-- One database for working, and one for tests, which empty it.
select 'create database ' || name
from unnest(array['scribe', 'scribe_test']) as name
where not exists (select from pg_database where datname = name) \gexec

revoke all on database scribe, scribe_test from public;
grant connect on database scribe, scribe_test to scribe_api;
