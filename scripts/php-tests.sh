#!/usr/bin/env bash
# RefreshDatabase must only see a disposable cluster and private disk.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ ! -e bootstrap/cache/config.php ]] || { echo 'Clear cached configuration before testing.'; exit 1; }
pg="${PG_BIN:-$PWD/.local-db/node_modules/@embedded-postgres/linux-x64/native/bin}"
if [[ ! -x "$pg/initdb" ]]; then pg="$(pg_config --bindir)"; fi
for binary in "$pg/initdb" "$pg/pg_ctl" createdb php; do command -v "$binary" >/dev/null; done
fixture="$(mktemp -d)"
export APP_ENV=testing APP_DEBUG=false DB_DATABASE=luma_test DB_HOST="$fixture" DB_PORT=55451 DB_USERNAME=luma DB_CONNECTION=pgsql DB_URL=
export LARAVEL_STORAGE_PATH="$fixture/storage" SESSION_DRIVER=array CACHE_STORE=array QUEUE_CONNECTION=sync
export MAIL_MAILER=array MAIL_URL= APP_URL=http://127.0.0.1:8094
APP_KEY="base64:$(php -r 'echo base64_encode(random_bytes(32));')"
export APP_KEY
mkdir -p "$fixture/storage"/{app/private,logs,framework/{views,cache/data,sessions}}
cleanup_fixture() {
    if [[ -f "$fixture/data/postmaster.pid" ]]; then
        "$pg/pg_ctl" -D "$fixture/data" -m fast stop >/dev/null
    fi
    rm -rf -- "$fixture"
}
trap cleanup_fixture EXIT
"$pg/initdb" -D "$fixture/data" -U luma -A trust -E UTF8 --locale=C >/dev/null
"$pg/pg_ctl" -D "$fixture/data" -l "$fixture/postgres.log" -o "-p $DB_PORT -k $fixture -h ''" start
createdb -h "$fixture" -U luma -p "$DB_PORT" "$DB_DATABASE"
php -r 'require "vendor/autoload.php"; $app=require "bootstrap/app.php"; $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
if (!$app->environment("testing") || storage_path()!==getenv("DB_HOST")."/storage" ||
    config("database.connections.pgsql.host")!==getenv("DB_HOST") ||
    config("database.connections.pgsql.database")!=="luma_test" || config("mail.default")!=="array") exit(1);
$server=Illuminate\Support\Facades\DB::selectOne("select current_database() as db,current_setting(?) as dir",["data_directory"]);
if ($server->db!=="luma_test" || $server->dir!==getenv("DB_HOST")."/data") exit(1);
echo "Verified temporary PostgreSQL cluster, luma_test, private storage and array mail.\n";'
php artisan test "$@"
