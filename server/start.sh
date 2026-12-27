#!/bin/bash
# Starts the API on this computer. Its key is in server/keys, which Git ignores.
set -euo pipefail
cd "$(dirname "$0")"

mkdir -p keys
chmod 700 keys # Only you can open this folder.

if [ ! -f keys/firebase.json ]; then
	echo "Save your Firebase key file as server/keys/firebase.json, then run this again."
	exit 1
fi

export GOOGLE_APPLICATION_CREDENTIALS="$PWD/keys/firebase.json"
# The website and the page in auth-test.
export SCRIBE_ALLOWED_ORIGINS="http://localhost:3000,http://localhost:5500"

# Opens http://localhost:8080/swagger-ui.html, a page to try the API by hand.
export SCRIBE_SWAGGER_UI=true

exec ./mvnw spring-boot:run
