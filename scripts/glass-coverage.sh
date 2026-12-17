#!/usr/bin/env bash
# Serve a production build on loopback with a private PostgreSQL socket and array mail.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "${COVERAGE_APP:-$root}"
phase="${1:-after}"
[[ $phase == after || $phase == before || $phase == large ]] || { echo 'Usage: scripts/glass-coverage.sh before|after|large'; exit 1; }
[[ -f public/build/manifest.json && ! -e public/hot && ! -e bootstrap/cache/config.php ]] || { echo 'Use a production build with uncached configuration.'; exit 1; }
pg="${PG_BIN:-$root/.local-db/node_modules/@embedded-postgres/linux-x64/native/bin}"
if [[ ! -x "$pg/initdb" ]]; then pg="$(pg_config --bindir)"; fi
for binary in "$pg/initdb" "$pg/pg_ctl" createdb php node setsid curl; do command -v "$binary" >/dev/null; done
fixture="$(mktemp -d)"
export APP_ENV=testing APP_DEBUG=false APP_URL=http://127.0.0.1:8106 DB_HOST="$fixture" DB_PORT=8106 DB_DATABASE=glass_coverage DB_USERNAME=glass DB_PASSWORD= DB_CONNECTION=pgsql DB_URL=
export LARAVEL_STORAGE_PATH="$fixture/storage" SESSION_DRIVER=database CACHE_STORE=database QUEUE_CONNECTION=database MAIL_MAILER=array MAIL_URL= LOG_CHANNEL=single
APP_KEY="base64:$(php -r 'echo base64_encode(random_bytes(32));')"
COVERAGE_PASSWORD="$(php -r 'echo bin2hex(random_bytes(24));')"
export APP_KEY COVERAGE_PASSWORD
mkdir -p "$fixture/storage"/{app/private,logs,framework/{views,cache/data,sessions}}
cleanup_fixture() {
    if [[ -n ${http_pid:-} ]]; then kill -- "-$http_pid" 2>/dev/null || true; fi
    if [[ -f "$fixture/data/postmaster.pid" ]]; then
        "$pg/pg_ctl" -D "$fixture/data" -m fast stop >/dev/null
    fi
    rm -rf -- "$fixture"
}
trap cleanup_fixture EXIT
"$pg/initdb" -D "$fixture/data" -U glass -A trust -E UTF8 --locale=C >/dev/null
"$pg/pg_ctl" -D "$fixture/data" -l "$fixture/postgres.log" -o "-p $DB_PORT -k $fixture -h ''" start
createdb -h "$fixture" -U glass -p "$DB_PORT" "$DB_DATABASE"
php "$root/scripts/glass-coverage.php" verify
php artisan migrate --seed --no-interaction --quiet
unset COVERAGE_SETUP COVERAGE_LARGE
extras=()
if [[ $phase == large ]]; then
    export COVERAGE_LARGE=1
    cat > "$fixture/timing.php" <<'PHP'
<?php
// Server elapsed time including the application and response handling. No query, body or session data.
register_shutdown_function(function () {
    file_put_contents(__DIR__.'/timings.jsonl', json_encode([
        'path' => parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH),
        'ms' => round((microtime(true) - $_SERVER['REQUEST_TIME_FLOAT']) * 1000, 1),
    ])."\n", FILE_APPEND | LOCK_EX);
});
PHP
    extras=(-d "auto_prepend_file=$fixture/timing.php")
fi
if [[ $phase == after && ( -z ${COVERAGE_GROUP:-} || ,$COVERAGE_GROUP, == *,setup,* ) ]]; then export COVERAGE_SETUP=1; fi
php "$root/scripts/glass-coverage.php" prepare
php artisan route:list --json > "$fixture/routes.json"
(
    cd public
    export PHP_CLI_SERVER_WORKERS=3
    exec setsid php "${extras[@]}" -d variables_order=EGPCS -d upload_max_filesize=20M -d post_max_size=50M -S 127.0.0.1:8106 ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php
) >"$fixture/http.log" 2>&1 &
http_pid=$!
sleep 1
kill -0 "$http_pid"
curl --retry 5 --retry-connrefused --noproxy '*' -fsS "$APP_URL/up" >/dev/null
node "$root/scripts/glass-coverage.mjs" "$phase"
