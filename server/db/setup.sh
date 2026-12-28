#!/bin/bash
# Prepares the PostgreSQL that runs in Docker on this computer. Needed once.
# Saves the address and the passwords in server/keys, which Git ignores.
set -euo pipefail
cd "$(dirname "$0")/.."

FILE=keys/db.properties
CONTAINER=postgres

if [ -f "$FILE" ]; then
	echo "server/$FILE exists already, so nothing was changed."
	exit 0
fi
if ! docker exec "$CONTAINER" pg_isready -q -h 127.0.0.1 -U postgres; then
	echo "Start PostgreSQL first. Its container must be called \"$CONTAINER\"."
	exit 1
fi

read -rsp "Password of the user postgres: " ADMIN_PASSWORD
echo
# A connection inside the container needs no password, but one over the network does.
# This finds a typing mistake now and not at the first start of the API.
if ! PGPASSWORD="$ADMIN_PASSWORD" docker exec -e PGPASSWORD "$CONTAINER" \
	sh -c 'psql -q -h "$(hostname -i)" -U postgres -c "select 1"' > /dev/null 2>&1; then
	echo "PostgreSQL does not accept this password."
	exit 1
fi

SCRIBE_DB_PASSWORD="$(openssl rand -hex 24)"
export SCRIBE_DB_PASSWORD
docker exec -i -e SCRIBE_DB_PASSWORD "$CONTAINER" psql -q -U postgres < db/setup.sql

mkdir -p keys
chmod 700 keys # Only you can open this folder.
(
	umask 077
	cat > "$FILE" <<-END
		# Spring Boot reads this file when the API or a test starts.
		# The running API can only read and write rows. The admin creates the tables.
		SCRIBE_DB_URL=jdbc:postgresql://localhost:5432/scribe
		SCRIBE_DB_USER=scribe_api
		SCRIBE_DB_PASSWORD=$SCRIBE_DB_PASSWORD
		SCRIBE_DB_ADMIN_USER=postgres
		SCRIBE_DB_ADMIN_PASSWORD=$ADMIN_PASSWORD
	END
)
echo "Done. The databases are scribe and scribe_test. The passwords are in server/$FILE."
