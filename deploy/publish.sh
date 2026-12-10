#!/usr/bin/env bash
# Installed by the administrator; run manually, never from a webhook or timer.
set -Eeuo pipefail
umask 022

base=/srv/msuvenirov4
repo=$base/repository
releases=$base/releases
service=msuvenirov-orders.service
origin=https://msuvenirov.ru
expected_repo=https://github.com/infecto2014-ai/msuvenirov4.0.git

die() { echo "$*" >&2; exit 1; }
[[ $EUID == 0 ]] || die 'Run with sudo.'
exec 9>/run/lock/msuvenirov4-deploy.lock
flock -n 9 || die 'Another publication is running.'

as_builder() { runuser -u msuvenirov-build -- "$@"; }
version() { sed -n "s/^export const legalVersion = '\([^']*\)';$/\1/p" "$1/src/data/legal-version.mjs"; }
valid_release() {
    [[ $1 =~ ^[0-9]{8}T[0-9]{6}Z-[a-f0-9]{12}$ ]] &&
        [[ -d $releases/$1 && ! -L $releases/$1 && -f $releases/$1/dist/index.html ]]
}
healthy() {
    curl --fail --silent --show-error --max-time 8 "$origin/api/orders/health" |
        node -e 'let s="";process.stdin.on("data",x=>s+=x).on("end",()=>{try{const h=JSON.parse(s);process.exit(h.ready===true&&h.legalVersion===process.argv[1]&&h.retentionDays===90?0:1)}catch{process.exit(1)}})' "$1"
}
activate() {
    rm -f "$base/.current-$$"
    ln -s "$releases/$1" "$base/.current-$$"
    mv -Tf "$base/.current-$$" "$base/current"
}
wait_healthy() {
    for attempt in {1..15}; do
        if healthy "$1"; then return 0; fi
        sleep 1
    done
    return 1
}
matches_home() {
    expected=$(sha256sum "$releases/$1/dist/index.html" | cut -d ' ' -f1) || return 1
    actual=$(curl --fail --silent --show-error --max-time 10 "$origin/" | sha256sum | cut -d ' ' -f1) || return 1
    [[ $expected == "$actual" ]]
}

previous=$(readlink -f "$base/current" || true)
switched=0
finish() {
    status=$?
    trap - EXIT
    if (( status != 0 && switched )); then
        if [[ $previous == "$releases/"* ]] && valid_release "${previous##*/}"; then
            activate "${previous##*/}"
            if systemctl restart "$service" && wait_healthy "$(version "$previous")" && matches_home "${previous##*/}"; then
                echo 'Publication failed; previous release restored.' >&2
            else
                echo 'Previous release selected; service needs administrator attention.' >&2
            fi
        elif [[ $previous == "$base/bootstrap" && -d $base/bootstrap ]]; then
            rm -f "$base/.current-$$"
            ln -s "$base/bootstrap" "$base/.current-$$"
            mv -Tf "$base/.current-$$" "$base/current"
            systemctl restart "$service" || true
            echo 'First publication failed; restored the bootstrap backend without public forms.' >&2
        else
            echo 'Publication failed; no previous release exists. Administrator attention required.' >&2
        fi
    fi
    exit "$status"
}
trap finish EXIT

case ${1:-update} in
    update)
        [[ $# -le 1 ]] || die 'Usage: msuvenirov-publish [update|list|rollback RELEASE]'
        [[ $(as_builder git -C "$repo" remote get-url origin) == "$expected_repo" ]] || die 'Unexpected repository.'
        [[ -z $(as_builder git -C "$repo" status --porcelain) ]] || die 'Repository has local changes; inspect before publishing.'
        free_kb=$(df -Pk "$base" | awk 'END {print $4}')
        (( free_kb >= 2097152 )) || die 'Keep at least 2 GiB free before building.'
        as_builder git -C "$repo" fetch --depth=1 origin main
        as_builder git -C "$repo" reset --hard FETCH_HEAD
        revision=$(as_builder git -C "$repo" rev-parse --short=12 HEAD)
        legal=$(version "$repo")
        [[ -n $legal ]] || die 'Cannot read legal version.'
        healthy "$legal" || die 'The active backend must confirm the same legal version and 90-day retention before building.'
        as_builder bash -c 'set -euo pipefail
            cd /srv/msuvenirov4/repository
            export NODE_OPTIONS=--max-old-space-size=640
            export UV_THREADPOOL_SIZE=1
            npm ci --no-audit --no-fund
            npm ci --prefix server/photo-runtime --omit=dev --no-audit --no-fund
            npm ci --prefix server/push-runtime --omit=dev --ignore-scripts --no-audit --no-fund
            npm test -- --maxWorkers=1 --minWorkers=1
            npm run build
            npm run check:links' || die 'Build or checks failed; active site unchanged.'
        release=$(date -u +%Y%m%dT%H%M%SZ)-$revision
        mkdir "$releases/$release"
        cp -a "$repo/dist" "$repo/server" "$releases/$release/"
        mkdir -p "$releases/$release/src/lib" "$releases/$release/src/data"
        cp "$repo/src/lib/order-files.ts" "$repo/src/lib/order-contact.ts" "$releases/$release/src/lib/"
        cp "$repo/src/data/legal-version.mjs" "$releases/$release/src/data/"
        printf '%s\n' "$(as_builder git -C "$repo" rev-parse HEAD)" > "$releases/$release/REVISION"
        chown -R root:root "$releases/$release"
        chmod -R u=rwX,go=rX "$releases/$release"
        ;;
    rollback)
        [[ $# == 2 ]] && valid_release "$2" || die 'Specify an existing release from: msuvenirov-publish list'
        release=$2
        legal=$(version "$releases/$release")
        healthy "$legal" || die 'Rollback across legal versions requires separate approval and a compatible backend.'
        ;;
    list)
        find "$releases" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort -r
        echo "Active: ${previous##*/}"
        exit 0
        ;;
    *) die 'Usage: msuvenirov-publish [update|list|rollback RELEASE]' ;;
esac

valid_release "$release" || die 'Incomplete release.'
nginx -t
switched=1
activate "$release"
systemctl restart "$service"
for attempt in {1..15}; do
    if healthy "$legal" && matches_home "$release"; then
        switched=0
        if [[ $previous == "$releases/"* ]] && valid_release "${previous##*/}"; then
            ln -sfn "$previous" "$base/previous"
        fi
        echo "Published: $release"
        # Retain three recent releases plus active/previous, without touching order data.
        count=0
        while IFS= read -r old; do
            count=$((count + 1))
            if (( count > 3 )) && [[ $old != "$release" && $releases/$old != "$previous" ]] && valid_release "$old"; then
                rm -rf -- "$releases/$old"
            fi
        done < <(find "$releases" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort -r)
        exit 0
    fi
    sleep 1
done
die 'Public verification failed.'
