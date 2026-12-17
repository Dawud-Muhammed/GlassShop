#!/usr/bin/env bash
# Disposable checkout + receipt upload fault-injection journey. No application database or external mail.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f public/build/manifest.json && ! -e public/hot && ! -f bootstrap/cache/config.php ]] || { echo 'Use a production build with uncached configuration.'; exit 1; }
pg="${PG_BIN:-$PWD/.local-db/node_modules/@embedded-postgres/linux-x64/native/bin}"
if [[ ! -x "$pg/initdb" ]]; then pg="$(pg_config --bindir)"; fi
for binary in "$pg/initdb" "$pg/pg_ctl" createdb php node curl; do command -v "$binary" >/dev/null; done
fixture="$(mktemp -d /tmp/tmp.XXXXXXXXXX)"
export APP_ENV=testing APP_DEBUG=false APP_URL=http://127.0.0.1:8119 DB_HOST="$fixture" DB_PORT=55458 DB_DATABASE=glass_upload DB_USERNAME=glass DB_PASSWORD= DB_CONNECTION=pgsql DB_URL=
export LARAVEL_STORAGE_PATH="$fixture/storage" SESSION_DRIVER=database CACHE_STORE=database QUEUE_CONNECTION=database MAIL_MAILER=array MAIL_URL= LOG_CHANNEL=single
APP_KEY="base64:$(php -r 'echo base64_encode(random_bytes(32));')"
UPLOAD_PASSWORD="$(php -r 'echo bin2hex(random_bytes(24));')"
export APP_KEY UPLOAD_PASSWORD
mkdir -p "$fixture/storage"/{app/private,logs,framework/{views,cache/data,sessions}}
cleanup_upload_fixture() {
    if [[ -n ${http_pid:-} ]]; then kill "$http_pid" 2>/dev/null || true; fi
    if [[ -f "$fixture/data/postmaster.pid" ]]; then
        "$pg/pg_ctl" -D "$fixture/data" -m fast stop >/dev/null
    fi
    rm -rf -- "$fixture"
}
trap cleanup_upload_fixture EXIT
"$pg/initdb" -D "$fixture/data" -U glass -A trust -E UTF8 --locale=C >/dev/null
"$pg/pg_ctl" -D "$fixture/data" -l "$fixture/postgres.log" -o "-p $DB_PORT -k $fixture -h ''" start
createdb -h "$fixture" -U glass -p "$DB_PORT" "$DB_DATABASE"
php scripts/glass-upload.php verify
php artisan migrate --seed --no-interaction --quiet
php scripts/glass-upload.php prepare
(
    cd public
    exec php -d variables_order=EGPCS -d upload_max_filesize=20M -d post_max_size=50M -S 127.0.0.1:8120 ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php
) >"$fixture/http.log" 2>&1 &
http_pid=$!
sleep 1
kill -0 "$http_pid"
curl --noproxy '*' -fsS http://127.0.0.1:8120/up >/dev/null
node scripts/glass-upload.mjs
