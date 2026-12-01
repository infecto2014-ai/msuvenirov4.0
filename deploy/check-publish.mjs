// Standalone check: node deploy/check-publish.mjs /path/to/bash
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';

const shell = process.argv[2];
assert(shell, 'Pass the path to Bash (MinGit usr/bin/sh.exe on Windows).');

const source = readFileSync(new URL('./publish.sh', import.meta.url), 'utf8');
const old = '20261130T100000Z-123456789abc';
const candidate = '20261201T100000Z-abcdef123456';
const tmp = realpathSync(tmpdir());

const mocks = String.raw`
export PATH=/usr/bin:$PATH
runuser() { shift 3; "$@"; }
git() {
    shift 2
    case "$1 $2" in
        'remote get-url') printf '%s\n' https://github.com/infecto2014-ai/msuvenirov4.0.git ;;
        'status --porcelain'|'fetch --depth=1'|'reset --hard') ;;
        'rev-parse --short=12') printf '%s\n' abcdef123456 ;;
        'rev-parse HEAD') printf '%s\n' abcdef1234567890abcdef1234567890abcdef12 ;;
        *) return 2 ;;
    esac
}
npm() {
    printf 'npm %s\n' "$*" >> "$base/calls"
    if [[ $* == 'run build' ]]; then
        mkdir -p dist
        printf 'new static page\n' > dist/index.html
        [[ $TEST_MODE != build ]]
    fi
}
bash() {
    export base
    "$TEST_SHELL" -c 'source "$1"; eval "$2"' builder "$base/mocks.sh" "$2"
}
date() { printf '20261201T100000Z\n'; }
df() { printf 'device blocks used 8000000\n'; }
flock() { :; }
chown() { :; }
chmod() { :; }
sleep() { :; }
nginx() { [[ $* == -t ]]; }
ln() {
    node -e 'const fs = require("node:fs"), [flags,target,link] = process.argv.slice(1);
      if (flags.includes("f")) fs.rmSync(link, {force:true});
      fs.symlinkSync(target, link, process.platform === "win32" ? "junction" : "dir");' -- "$@"
}
sha256sum() {
    node -e 'const fs = require("node:fs"), crypto = require("node:crypto");
      console.log(crypto.createHash("sha256").update(fs.readFileSync(process.argv[1] || 0)).digest("hex") + "  -");' -- "$@"
}
systemctl() {
    [[ $* == 'restart msuvenirov-orders.service' ]] || return 2
    printf 'restart %s\n' "$(readlink -f "$base/current")" >> "$base/calls"
}
curl() {
    local active
    active=$(readlink -f "$base/current") || return 2
    case "$*" in
        *https://msuvenirov.ru/api/orders/health)
            if [[ $active == "$base/releases/$TEST_NEW" && $TEST_MODE == health ]]; then return 22; fi
            printf '{"ready":true,"legalVersion":"2026-11-30.1","retentionDays":90}\n' ;;
        *https://msuvenirov.ru/)
            if [[ $active == "$base/releases/$TEST_NEW" && $TEST_MODE == hash ]]; then
                printf 'a different page\n'
            else
                cat "$active/dist/index.html" || return 22
                if [[ $active == "$base/releases/$TEST_NEW" && $TEST_MODE == transport ]]; then return 18; fi
            fi ;;
        *) return 2 ;;
    esac
}
`;

function fixture(initial = 'release') {
  const root = mkdtempSync(join(tmp, 'publish-test-'));
  const base = process.platform === 'win32' ? `/tmp/${basename(root)}` : root;
  const put = (path, content) => {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  };
  const legal = "export const legalVersion = '2026-11-30.1';\n";
  put(`releases/${old}/dist/index.html`, 'old static page\n');
  put(`releases/${old}/src/data/legal-version.mjs`, legal);
  put('repository/src/data/legal-version.mjs', legal);
  put('repository/src/lib/order-files.ts', '');
  put('repository/src/lib/order-contact.ts', '');
  put('repository/server/orders.mjs', '');
  put('bootstrap/src/data/legal-version.mjs', legal);
  put('calls', '');
  const original = initial === 'bootstrap' ? 'bootstrap' : `releases/${old}`;
  symlinkSync(join(root, original), join(root, 'current'), process.platform === 'win32' ? 'junction' : 'dir');

  const replacements = [
    ['/srv/msuvenirov4', base],
    ['/run/lock/msuvenirov4-deploy.lock', `${base}/deploy.lock`],
    ["[[ $EUID == 0 ]] || die 'Run with sudo.'", ':'],
  ];
  let script = source;
  for (const [from, to] of replacements) {
    assert(script.includes(from), `Cannot adapt fixture path or root check: ${from}`);
    script = script.replaceAll(from, to);
  }
  put('publish.sh', script);
  put('mocks.sh', mocks);

  return {
    root, base, original,
    run(mode, ...args) {
      const result = spawnSync(shell, ['-c', 'source "$1/mocks.sh"; shift; source "$@"', 'fixture', base, `${base}/publish.sh`, ...args], {
        encoding: 'utf8', env: { ...process.env, TEST_MODE: mode, TEST_NEW: candidate, TEST_SHELL: shell }, timeout: 45_000,
      });
      if (result.error) throw result.error;
      return result;
    },
    active() { return relative(root, realpathSync(join(root, 'current'))).replaceAll('\\', '/'); },
    calls() { return readFileSync(join(root, 'calls'), 'utf8'); },
  };
}

function check(name, run, initial) {
  const data = fixture(initial);
  try {
    run(data);
    console.log(`PASS ${name}`);
  } finally {
    assert.equal(dirname(realpathSync(data.root)), tmp);
    assert(basename(data.root).startsWith('publish-test-'));
    rmSync(data.root, { recursive: true });
  }
}

check('publish then manual rollback', ({ base, run, active, calls }) => {
  const published = run('ok', 'update');
  assert.equal(published.status, 0, published.stderr);
  assert.match(published.stdout, new RegExp(`Published: ${candidate}`));
  assert.equal(active(), `releases/${candidate}`);
  assert(calls().includes(`restart ${base}/releases/${candidate}`));

  const rolledBack = run('ok', 'rollback', old);
  assert.equal(rolledBack.status, 0, rolledBack.stderr);
  assert.equal(active(), `releases/${old}`);
  assert(calls().includes(`restart ${base}/releases/${old}`));
});

check('failed build leaves active release unchanged', ({ run, active, original, calls }) => {
  const failure = run('build', 'update');
  assert.equal(failure.status, 1, failure.stderr);
  assert.match(failure.stderr, /Build or checks failed/);
  assert.equal(active(), original);
  assert.doesNotMatch(calls(), /restart/);
});

for (const mode of ['health', 'hash', 'transport']) {
  check(`recovery after failed ${mode}`, ({ base, run, active, original, calls }) => {
    const failure = run(mode, 'update');
    assert.equal(failure.status, 1, failure.stderr);
    assert.match(failure.stderr, /Publication failed; previous release restored/);
    assert.equal(active(), original);
    assert.deepEqual(calls().split('\n').filter(line => line.startsWith('restart ')), [
      `restart ${base}/releases/${candidate}`, `restart ${base}/${original}`,
    ]);
  });
}

check('failed first publication restores bootstrap', ({ run, active, original }) => {
  const failure = run('hash', 'update');
  assert.equal(failure.status, 1, failure.stderr);
  assert.match(failure.stderr, /restored the bootstrap backend/);
  assert.equal(active(), original);
}, 'bootstrap');
