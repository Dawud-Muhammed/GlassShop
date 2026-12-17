#!/usr/bin/env bash
# Local disposable PostgreSQL + browser benchmark. Optionally point to a saved production build of the same checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"
pg="${PG_BIN:-$root/.local-db/node_modules/@embedded-postgres/linux-x64/native/bin}"
[[ -x "$pg/initdb" ]] || pg="$(pg_config --bindir)"
export SHOP_URL="http://127.0.0.1:${GLASS_PORT:-8107}" APP_ENV=testing APP_DEBUG=false
cd "${GLASS_BUILD:-$root}"
[[ -s public/build/manifest.json && ! -e public/hot && ! -e bootstrap/cache/config.php ]]
for binary in "$pg/initdb" "$pg/pg_ctl" createdb php; do command -v "$binary" >/dev/null; done
fixture="$(mktemp -d)"
export APP_ENV=testing APP_DEBUG=false DB_DATABASE=glass_perf DB_HOST="$fixture" DB_PORT=55451 DB_USERNAME=luma DB_CONNECTION=pgsql DB_URL=
export LARAVEL_STORAGE_PATH="$fixture/storage" SESSION_DRIVER=database CACHE_STORE=database QUEUE_CONNECTION=database
export MAIL_MAILER=array MAIL_URL= APP_URL="$SHOP_URL"
APP_KEY="base64:$(php -r 'echo base64_encode(random_bytes(32));')"
export APP_KEY
mkdir -p "$fixture/storage"/{app/private,logs,framework/{views,cache/data,sessions}}
cleanup_fixture() {
    if [[ -n ${pid:-} ]]; then kill "$pid" 2>/dev/null || true; fi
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
    config("database.connections.pgsql.database")!=="glass_perf" || config("mail.default")!=="array") exit(1);
$server=Illuminate\Support\Facades\DB::selectOne("select current_database() as db,current_setting(?) as dir",["data_directory"]);
if ($server->db!=="glass_perf" || $server->dir!==getenv("DB_HOST")."/data") exit(1);
echo "Verified temporary PostgreSQL cluster, glass_perf, private storage and array mail.\n";'
php artisan migrate --seed --no-interaction > "$fixture/seed.log"
SHOP_OWNER_PASSWORD="$(php -r 'echo bin2hex(random_bytes(18));')"
export SHOP_OWNER_PASSWORD
php -r 'require "vendor/autoload.php"; $app=require "bootstrap/app.php"; $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
App\Models\User::forceCreate(["role"=>"owner","name"=>"Performance tester","email"=>"perf@example.test","password"=>getenv("SHOP_OWNER_PASSWORD")]);'
(cd public; exec php -d variables_order=EGPCS -d upload_max_filesize=20M -d post_max_size=50M -S "${SHOP_URL#http://}" ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php) > "$fixture/web.log" 2>&1 &
pid=$!
sleep 1
kill -0 "$pid"
curl -fsS "$SHOP_URL/up" >/dev/null || { head -c 450 "$fixture/web.log"; head -c 400 "$fixture/storage/logs/laravel.log"; exit 1; }
cd "$root"
if [[ ${1:-} == preview ]]; then
    echo "$pid" > "$fixture/server.pid"
    echo "Test server $pid on $SHOP_URL"
    wait "$pid"
elif [[ ${1:-} == journey ]]; then
    node scripts/glass-journey.mjs
else
    node scripts/glass-performance.mjs "$@"
fi
