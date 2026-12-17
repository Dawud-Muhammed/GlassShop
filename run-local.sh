#!/usr/bin/env bash
# Loopback development services. Never send a local invitation to a real address.
set -euo pipefail
cd -P -- "$(dirname -- "$0")"
if [[ ! -e .env || ! -e vendor/autoload.php || ! -e public/build/manifest.json ]]; then
    echo "Complete the first-run steps in README.md before starting the shop." >&2
    exit 1
fi
db="$PWD/.local-db"
ctl="$db/node_modules/@embedded-postgres/linux-x64/native/bin/pg_ctl"
started_db_pid=
children=()
stop_shop_services(){
    for pid in "${children[@]}"; do kill "$pid" 2>/dev/null || true; done
    for pid in "${children[@]}"; do wait "$pid" 2>/dev/null || true; done
    if [[ -n $started_db_pid && -s "$db/data/postmaster.pid" ]] &&
        [[ $(head -n 1 "$db/data/postmaster.pid") == "$started_db_pid" ]]; then
        "$ctl" -D "$db/data" -m fast stop
    fi
}
trap stop_shop_services EXIT
trap 'exit 130' INT TERM
if [[ -f "$db/data/PG_VERSION" ]] && grep -qx 'DB_PORT=55432' .env; then
    if ! "$ctl" -D "$db/data" status >/dev/null; then
        "$ctl" -D "$db/data" -l "$db/server.log" -w -t 60 start
        read -r started_db_pid < "$db/data/postmaster.pid"
    fi
    # pg_ctl status can still succeed after a running cluster's parent folder was moved.
    mapfile -t server < "$db/data/postmaster.pid"
    if [[ ${server[1]:-} != "$(realpath "$db/data")" ]]; then
        printf 'PostgreSQL is still using the old folder %s.\n' "${server[1]:-unknown}" >&2
        echo 'Restore the original folder path and stop that server before moving the shop. Do not delete postmaster.pid.' >&2
        exit 1
    fi
    if [[ ${server[3]:-} != 55432 || ${server[7]:-} != ready* ]]; then
        echo 'GlassShop PostgreSQL is unavailable on 127.0.0.1:55432. Check the local database service before starting the shop.' >&2
        exit 1
    fi
fi
if grep -qx 'APP_ENV=local' .env; then
    export QUEUE_CONNECTION=database
    if command -v mailpit >/dev/null; then
        export MAIL_MAILER=smtp MAIL_HOST=127.0.0.1 MAIL_PORT=1025 MAIL_URL=smtp://127.0.0.1:1025 MAIL_USERNAME= MAIL_PASSWORD=
        if ! curl -fsS http://127.0.0.1:8025/api/v1/info >/dev/null 2>&1; then
            mailpit --listen 127.0.0.1:8025 --smtp 127.0.0.1:1025 &
            children+=("$!")
            sleep 0.5
            kill -0 "$!"
        fi
        echo 'Mailpit inbox at http://127.0.0.1:8025'
    else
        echo 'Install Mailpit to preview invitations and password reset links locally.' >&2
        export MAIL_MAILER=array
    fi
    php artisan queue:work --tries=4 --sleep=1 &
    children+=("$!")
    php artisan schedule:work &
    children+=("$!")
fi
(
    cd public
    exec php -d upload_max_filesize=20M -d post_max_size=50M -S 127.0.0.1:8000 ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php
) &
children+=("$!")
wait "$!"
