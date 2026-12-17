#!/usr/bin/env bash
# A fresh PostgreSQL cluster, storage directory, app key and loopback mail server per run.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -e public/build/manifest.json && ! -e public/hot ]] || { echo 'Stop Vite dev and run npm run build first.'; exit 1; }
[[ ! -e bootstrap/cache/config.php ]] || { echo 'Clear cached configuration before testing.'; exit 1; }
pg="${PG_BIN:-$PWD/.local-db/node_modules/@embedded-postgres/linux-x64/native/bin}"
if [[ ! -x $pg/initdb ]]; then pg="$(pg_config --bindir)"; fi
for binary in "$pg/initdb" "$pg/pg_ctl" createdb php node mailpit curl setsid; do command -v "$binary" >/dev/null; done
fixture="$(mktemp -d)"
export SHOP_FIXTURE=glass_e2e
export APP_ENV=testing APP_DEBUG=false DB_DATABASE="$SHOP_FIXTURE" DB_HOST="$fixture" DB_PORT=55450 DB_USERNAME=luma DB_CONNECTION=pgsql DB_URL=
export LARAVEL_STORAGE_PATH="$fixture/storage" SESSION_DRIVER=database CACHE_STORE=database QUEUE_CONNECTION=database
export MAIL_MAILER=smtp MAIL_HOST=127.0.0.1 MAIL_PORT=1113 MAIL_URL=smtp://127.0.0.1:1113 MAILPIT_URL=http://127.0.0.1:8113
export APP_URL=http://127.0.0.1:8093 SHOP_URL=http://127.0.0.1:8093
export SHOP_OWNER_EMAIL=owner@example.test
APP_KEY="base64:$(php -r 'echo base64_encode(random_bytes(32));')"
SHOP_OWNER_PASSWORD="$(php -r 'echo bin2hex(random_bytes(18));')"
export APP_KEY SHOP_OWNER_PASSWORD
mkdir -p "$fixture/storage"/{app/private,logs,framework/{views,cache/data,sessions}}
cleanup_fixture(){
    local result=$?
    if [[ $result -ne 0 ]]; then
        tail -n 12 "$fixture"/*.log 2>/dev/null || true
    fi
    if [[ -n ${http_pid:-} ]]; then kill -- "-$http_pid" 2>/dev/null || true; fi
    if [[ -n ${worker_pid:-} ]]; then kill "$worker_pid" 2>/dev/null || true; fi
    if [[ -n ${mail_pid:-} ]]; then kill "$mail_pid" 2>/dev/null || true; fi
    "$pg/pg_ctl" -D "$fixture/data" -m fast stop >/dev/null 2>&1 || true
    rm -rf -- "$fixture"
}
trap cleanup_fixture EXIT
"$pg/initdb" -D "$fixture/data" -U luma -A trust -E UTF8 --locale=C >/dev/null
"$pg/pg_ctl" -D "$fixture/data" -l "$fixture/postgres.log" -o "-p $DB_PORT -k $fixture -h ''" start
createdb -h "$fixture" -U luma -p "$DB_PORT" "$DB_DATABASE"
php -r 'require "vendor/autoload.php"; $a=require "bootstrap/app.php"; $a->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
if (!$a->environment("testing") || storage_path()!==getenv("DB_HOST")."/storage" ||
    config("database.connections.pgsql.host")!==getenv("DB_HOST") ||
    config("database.connections.pgsql.database")!=="glass_e2e" || config("mail.default")!=="smtp" ||
    config("mail.mailers.smtp.host")!=="127.0.0.1" || config("mail.mailers.smtp.url")!=="smtp://127.0.0.1:1113") exit(1);
$server=Illuminate\Support\Facades\DB::selectOne("select current_database() as db,current_setting(?) as dir",["data_directory"]);
if ($server->db!=="glass_e2e" || $server->dir!==getenv("DB_HOST")."/data") exit(1);'
php artisan migrate --seed --no-interaction
php -r 'require "vendor/autoload.php"; $a=require "bootstrap/app.php"; $a->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
App\Models\User::forceCreate(["role"=>"owner","name"=>"Fixture Owner","email"=>getenv("SHOP_OWNER_EMAIL"),"password"=>getenv("SHOP_OWNER_PASSWORD")]);'
mailpit --listen 127.0.0.1:8113 --smtp 127.0.0.1:1113 >"$fixture/mail.log" 2>&1 &
mail_pid=$!
php artisan queue:work --sleep=1 --tries=4 >"$fixture/worker.log" 2>&1 &
worker_pid=$!
(
    cd public
    export PHP_CLI_SERVER_WORKERS=4
    exec setsid php -d variables_order=EGPCS -d upload_max_filesize=20M -d post_max_size=50M -S 127.0.0.1:8093 ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php
) >"$fixture/http.log" 2>&1 &
http_pid=$!
sleep 1
kill -0 "$mail_pid" "$worker_pid" "$http_pid"
curl -fsS "$SHOP_URL/up" >/dev/null
for test in checkouts orders access catalog; do
    node "scripts/$test.mjs"
done
php scripts/card-fixture.php
node scripts/card.mjs
