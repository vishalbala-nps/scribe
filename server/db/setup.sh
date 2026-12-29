#!/bin/bash
# Prepares a PostgreSQL database for Scribe. Needed once for each database:
# - local: the one in Docker on this computer, for working and for the tests.
# - remote: one on the internet, such as Supabase.
# Saves the addresses and passwords in server/keys, which Git ignores.
set -euo pipefail
cd "$(dirname "$0")/.."

# Writes the text from the input to a file that only you can open.
save() {
	mkdir -p keys
	chmod 700 keys
	(
		umask 077
		cat > "$1"
	)
}

stop_if_exists() {
	if [ -f "$1" ]; then
		echo "server/$1 exists already, so nothing was changed."
		exit 0
	fi
}

prepare_local() {
	local file=keys/db.properties container=postgres
	stop_if_exists "$file"
	if ! docker exec "$container" pg_isready -q -h 127.0.0.1 -U postgres; then
		echo "Start PostgreSQL first. Its container must be called \"$container\"."
		exit 1
	fi

	read -rsp "Password of the user postgres: " ADMIN_PASSWORD
	echo
	# A connection inside the container needs no password, but one over the network does.
	# This finds a typing mistake now and not at the first start of the API.
	if ! PGPASSWORD="$ADMIN_PASSWORD" docker exec -e PGPASSWORD "$container" \
		sh -c 'psql -q -h "$(hostname -i)" -U postgres -c "select 1"' > /dev/null 2>&1; then
		echo "PostgreSQL does not accept this password."
		exit 1
	fi

	SCRIBE_DB_PASSWORD="$(openssl rand -hex 24)"
	export SCRIBE_DB_PASSWORD
	docker exec -i -e SCRIBE_DB_PASSWORD "$container" psql -q -U postgres < db/setup.sql

	save "$file" <<-END
		# Spring Boot reads this file when the API or a test starts.
		# The running API can only read and write rows. The admin creates the tables.
		SCRIBE_DB_URL=jdbc:postgresql://localhost:5432/scribe
		SCRIBE_DB_USER=scribe_api
		SCRIBE_DB_PASSWORD=$SCRIBE_DB_PASSWORD
		SCRIBE_DB_ADMIN_USER=postgres
		SCRIBE_DB_ADMIN_PASSWORD=$ADMIN_PASSWORD
	END
	echo "Done. The databases are scribe and scribe_test. The passwords are in server/$file."
}

# Runs psql on the remote database as the user $1. The password is in PGPASSWORD. The
# connection is encrypted, and the certificate shows that it is the right server.
remote_psql() {
	local user=$1
	shift
	docker run --rm -i -e PGPASSWORD -e PGCONNECT_TIMEOUT=15 \
		-e PGSSLMODE=verify-full -e PGSSLROOTCERT=/ca.crt -v "$CERTIFICATE:/ca.crt:ro" \
		postgres:17 psql -qAtX -v ON_ERROR_STOP=1 \
		-h "$HOST" -p "$PORT" -d "$DATABASE" -U "$user" "$@"
}

prepare_remote() {
	local file=keys/db.remote.properties saved_certificate=db/remote-ca.crt
	stop_if_exists "$file"
	if ! docker info > /dev/null 2>&1; then
		echo "Start Docker first. This uses the psql in the image postgres:17."
		exit 1
	fi

	echo "At Supabase: Connect, then the connection string of the \"Session pooler\"."
	read -rp "Connection string: " address
	# The password in it is ignored, because it is only a placeholder there.
	if ! [[ "$address" =~ ^postgres(ql)?://([A-Za-z0-9_.-]+)(:.*)?@([A-Za-z0-9.-]+):([0-9]+)/([A-Za-z0-9_-]+) ]]; then
		echo "This has to look like postgresql://user@host:5432/database"
		exit 1
	fi
	ADMIN_USER="${BASH_REMATCH[2]}"
	HOST="${BASH_REMATCH[4]}"
	PORT="${BASH_REMATCH[5]}"
	DATABASE="${BASH_REMATCH[6]}"
	if [ "$PORT" = 6543 ] || [[ "$HOST" == db.*.supabase.co ]]; then
		echo "Use the one of the \"Session pooler\". The API does not work with the others."
		exit 1
	fi

	read -rsp "Password of the user $ADMIN_USER: " ADMIN_PASSWORD
	echo
	CERTIFICATE="$PWD/$saved_certificate"
	if [ ! -f "$CERTIFICATE" ]; then
		echo "At Supabase: Database, Settings, SSL Configuration, Download certificate."
		# Without -r, so that a file can be dragged into the window: "My\ file" is "My file".
		# shellcheck disable=SC2162
		read -p "Certificate file: " CERTIFICATE
		CERTIFICATE="${CERTIFICATE/#\~/$HOME}"
		if ! grep -q "BEGIN CERTIFICATE" "$CERTIFICATE" 2> /dev/null; then
			echo "This is not a certificate file."
			exit 1
		fi
		CERTIFICATE="$(cd "$(dirname "$CERTIFICATE")" && pwd)/$(basename "$CERTIFICATE")"
	fi

	export PGPASSWORD="$ADMIN_PASSWORD"
	if ! version="$(remote_psql "$ADMIN_USER" -c "show server_version")"; then
		echo "Could not connect. The reason is above. Nothing was changed."
		exit 1
	fi
	if [ "${version%%.*}" != 17 ]; then
		echo "Careful: this is PostgreSQL $version, but Scribe is only tested with 17."
	fi

	# The database exists already, and nothing else in it is changed. There is none for
	# the tests, because they empty theirs.
	remote_psql "$ADMIN_USER" <<-'END'
		select 'create role scribe_api login'
		where not exists (select from pg_roles where rolname = 'scribe_api') \gexec
	END
	# "\password" only sends a hash, so the password is never in the log of the server.
	SCRIBE_DB_PASSWORD="$(openssl rand -hex 24)"
	if ! problem="$(printf '%s\n%s\n' "$SCRIBE_DB_PASSWORD" "$SCRIBE_DB_PASSWORD" |
		remote_psql "$ADMIN_USER" -c '\password scribe_api' 2>&1)"; then
		echo "$problem"
		exit 1
	fi

	# A pooler needs the name of the project in each user name: postgres.abc, scribe_api.abc.
	API_USER=scribe_api
	if [[ "$ADMIN_USER" == *.* ]]; then
		API_USER="scribe_api.${ADMIN_USER#*.}"
	fi
	export PGPASSWORD="$SCRIBE_DB_PASSWORD"
	# A pooler can need a moment until it knows a new password.
	for try in 1 2 3 4 5; do
		if problem="$(remote_psql "$API_USER" -c "select 1" 2>&1)"; then
			break
		fi
		if [ "$try" = 5 ]; then
			echo "$problem"
			echo "The account scribe_api exists now, but cannot sign in. Run this again."
			exit 1
		fi
		sleep 3
	done

	if [ "$CERTIFICATE" != "$PWD/$saved_certificate" ]; then
		cp "$CERTIFICATE" "$saved_certificate"
	fi
	save "$file" <<-END
		# Nothing reads this file. Copy these values into the settings of the host of the API.
		# The running API can only read and write rows. The admin creates the tables.
		SCRIBE_DB_URL=jdbc:postgresql://$HOST:$PORT/$DATABASE?sslmode=verify-full&sslrootcert=$saved_certificate
		SCRIBE_DB_USER=$API_USER
		SCRIBE_DB_PASSWORD=$SCRIBE_DB_PASSWORD
		SCRIBE_DB_ADMIN_USER=$ADMIN_USER
		SCRIBE_DB_ADMIN_PASSWORD=$ADMIN_PASSWORD
	END
	echo "Done. The passwords are in server/$file. Copy them into the settings of the host."
	echo "Commit server/$saved_certificate. It is not secret, and the API needs it to connect."
}

read -rp "Which database, local or remote? " WHERE
case "$WHERE" in
	local) prepare_local ;;
	remote) prepare_remote ;;
	*)
		echo "Type local or remote."
		exit 1
		;;
esac
