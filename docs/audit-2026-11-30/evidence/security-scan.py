"""Read a Git history and build directories. Print only counts, rule names, and paths.

Usage: python security-scan.py HISTORY_REPO REV CHECKOUT PRODUCTION_DIST
A complete HISTORY_REPO is preferable. Missing text blobs are listed explicitly.
"""
import collections
import json
import os
import pathlib
import re
import subprocess
import sys

history, revision, checkout_arg, dist_arg = sys.argv[1:]
checkout = pathlib.Path(checkout_arg)
git_env = dict(os.environ, GIT_NO_LAZY_FETCH="1")
patterns = {k:re.compile(v,re.I) for k,v in {
'private_key':rb'-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----',
'aws_id':rb'\b(?:AKIA|ASIA)[A-Z2-7]{16}\b',
'github_token':rb'(?:gh[pousr]_[A-Za-z0-9]{34,}|github_pat_[A-Za-z0-9_]{50,})',
'npm_key':rb'npm_[A-Za-z0-9]{35,}',
'telegram_bot':rb'\b\d{8,13}:[A-Za-z0-9_-]{30,}\b',
'cloud_key':rb'\b(?:AIza[0-9A-Za-z_-]{35}|sk-(?:proj-)?[A-Za-z0-9_-]{36,}|xox[baprs]-[0-9A-Za-z-]{16,}|sk_live_[A-Za-z0-9]{16,})',
'basic_uri':rb'\b(?:https?|postgres(?:ql)?|mongodb(?:\+srv)?|redis|mysql)://[^/\s:"<>]+:[^/\s@<>"{}$]{5,}@',
'assignment':rb'''(?i)\b(?:password|passwd|api[_-]?key|access[_-]?token|secret[_-]?key|client[_-]?secret|authorization)\b["']?\s*[:=]\s*["'](?:bearer\s+)?(?!\$\{)[a-zA-Z0-9_./+!=-]{12,}["']''',
}.items()}
privatepath=re.compile(r'(?i)(?:^|/)(?:\.env(?:\.|$)|credentials(?:\.|$)|\.npmrc$|id_(?:rsa|dsa|ed25519)$|order\.json$|[^/]+\.(?:key|pem|pfx|p12|jks|sqlite3?|log|har|pcap)$)')
textsuffix=set('astro css js mjs cjs json md ts tsx jsx py sh yml yaml html htm svg xml txt ini cfg toml csv tsv env log map har sql conf lock jsconfig jsonl scss vue tf properties service ps1 bat cmd webmanifest'.split())
mail=re.compile(rb'(?<![a-z\d+._%-])[a-z\d+._%-]{1,64}@[a-z\d.-]{1,200}\.[a-z]{2,16}\b',re.I)
pii_re=re.compile(rb'["\x27](?:contact|phone|email|passport|snils)["\x27]\s*:\s*["\x27][^"\x27\n]{5,}["\x27]',re.I)

def matches(content):
    hits = []
    for name, pattern in patterns.items():
        match = pattern.search(content)
        if match:
            hits.append((name, content.count(b"\n", 0, match.start()) + 1))
    return hits


def git(*args):
    return subprocess.check_output(["git", "-C", history, *args], env=git_env)


def object_reader(repository):
    return subprocess.Popen(["git", "-C", repository, "cat-file", "--batch"],
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=git_env)


def read_blob(object_id, readers):
    for reader in readers:
        reader.stdin.write((object_id + "\n").encode("ascii"))
        reader.stdin.flush()
        header = reader.stdout.readline().split()
        if header[-1] == b"missing":
            continue
        content = reader.stdout.read(int(header[-1]))
        reader.stdout.read(1)
        return content
    return None


def scan_history():
    commits = git("rev-list", revision).splitlines()
    all_paths = set()
    blobs = collections.defaultdict(set)
    for commit in commits:
        for entry in git("ls-tree", "-rz", commit.decode("ascii")).split(b"\0"):
            if not entry:
                continue
            info, path_bytes = entry.split(b"\t", 1)
            _, kind, object_id = info.split()
            if kind != b"blob":
                continue
            path = path_bytes.decode("utf-8", errors="replace")
            all_paths.add(path)
            name = pathlib.PurePosixPath(path)
            if name.suffix[1:].lower() in textsuffix or "." not in name.name or privatepath.search(path):
                blobs[object_id.decode("ascii")].add(path)

    readers = [object_reader(history), object_reader(checkout)]
    missing, private_records, address_assignments = set(), set(), set()
    credentials = collections.defaultdict(set)
    address_key = re.compile(rb'''(?i)OPERATOR_POSTAL_ADDRESS["']?\s*[:=]\s*[^\r\n]{4,140}''')
    text_count = 0
    try:
        for object_id, paths in blobs.items():
            content = read_blob(object_id, readers)
            if content is None:
                missing.update(paths)
                continue
            if b"\0" in content[:8192]:
                continue
            text_count += 1
            for rule, line in matches(content):
                credentials[rule].add((min(paths), line))
            if pii_re.search(content):
                private_records.update(paths)
            for assignment in address_key.finditer(content):
                if re.search(rb"\d{6}|[\x80-\xff]", assignment.group()):
                    address_assignments.update(paths)
    finally:
        for reader in readers:
            reader.stdin.close()
            reader.wait()
    messages = git("log", "--format=%B%x00", revision).split(b"\0")
    message_hits = collections.Counter(rule for msg in messages for rule, _ in matches(msg))
    return dict(commits=len(commits), historical_paths=len(all_paths), text_blobs=text_count,
                commit_messages_with_credentials_by_rule=dict(message_hits),
                missing_text_paths=sorted(missing),
                credentials={key:sorted(locations) for key, locations in credentials.items()},
                private_paths=sorted(p for p in all_paths if privatepath.search(p)),
                PII_record_paths=sorted(private_records),
                operator_address_assignment_paths=sorted(address_assignments))


def scan_artifact(directory):
    public_sources = ["src/data/site.ts", "server/order-mail.mjs", "src/data/legal.ts"]
    allowed_mail = {addr.lower() for name in public_sources for addr in mail.findall((checkout/name).read_bytes())}
    unknown_mail = set()
    private_paths, credentials = [], []
    text_count = file_count = contact_record_count = email_files = 0
    for name in directory.rglob("*"):
        if not name.is_file():
            continue
        file_count += 1
        rel = name.relative_to(directory).as_posix()
        if privatepath.search(rel):
            private_paths.append(rel)
        if name.suffix[1:].lower() not in textsuffix:
            continue
        content = name.read_bytes()
        if b"\0" in content[:8192]:
            continue
        text_count += 1
        credentials.extend((rel, rule, line) for rule, line in matches(content))
        contact_record_count += bool(pii_re.search(content))
        addresses = {m.lower() for m in mail.findall(content)}
        email_files += bool(addresses)
        if name.suffix.lower() == ".html":
            unknown_mail.update(addresses - allowed_mail)
    return dict(files=file_count, text=text_count, credential_hits=credentials,
                private_paths=private_paths, contact_like_record_file_count=contact_record_count,
                files_with_emails=email_files, unrecognized_distinct_html_email_count=len(unknown_mail))


result = scan_history()
result["artifact"] = scan_artifact(pathlib.Path(dist_arg))
for name, directory in (("preview", checkout/"preview-dist"), ("output_qa", checkout/"output")):
    if directory.is_dir():
        result[name] = scan_artifact(directory)
print(json.dumps(result, ensure_ascii=True, indent=2))
