#!/usr/bin/env bash
# Install only the HTTPS proxy for an ALREADY authenticated cabinet 2.
# Never exposes the demo/staging session to the public Internet.
set -Eeuo pipefail
umask 077
step=preflight
rollback_needed=0
backup=
candidate=
nginx_file=/etc/nginx/sites-enabled/mirlex-core
unit=mirlex-cabinet2-staging.service
root=/opt/mirlex-cabinet2-staging
diag() { printf '[%s] %s\n' "$step" "$*" >&2; }
fail() { diag "ERROR: $*"; exit 1; }
restore() {
 local status=$?
 trap - EXIT ERR INT TERM
 [[ -z "$candidate" ]] || rm -f -- "$candidate"
 if ((status != 0)); then
  diag "FAILED exit=$status"
  if ((rollback_needed)); then
   cp -a -- "$backup/nginx" "$nginx_file" || diag 'NGINX restore failed'
   nginx -t && systemctl reload nginx || diag 'NGINX restore failed'
   diag 'Rollback attempted; verify service and nginx'
  fi
 fi
 [[ -z "$backup" ]] || diag "Backup retained: $backup"
 exit "$status"
}
trap restore EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'diag "command failed line $LINENO: $BASH_COMMAND"' ERR
step=preflight
((EUID==0)) || fail 'Run as root'
for cmd in nginx systemctl curl python3 grep cp mktemp flock cmp mv; do command -v "$cmd" >/dev/null || fail "Missing $cmd"; done
exec 9>/run/lock/mirlex-cabinet2-https.lock
flock -n 9 || fail 'Another HTTPS installation is running'
[[ -f "$nginx_file" ]] || fail 'NGINX site file missing'
nginx_file=$(readlink -f -- "$nginx_file")
[[ "$nginx_file" == /etc/nginx/sites-available/* || "$nginx_file" == /etc/nginx/sites-enabled/* ]] || fail 'Unexpected nginx configuration target'
systemctl is-active --quiet nginx && systemctl is-active --quiet "$unit" || fail 'Services not active'
[[ $(curl -fsS --noproxy '*' http://127.0.0.1:3000/healthz) == '{"status":"ok"}' ]] || fail 'Local backend healthz failed'
[[ $(systemctl show "$unit" -p User --value) == mirlex_cab2_stage ]] || fail 'Unexpected service identity'
[[ $(systemctl show "$unit" -p WorkingDirectory --value) == "$root" || $(systemctl show "$unit" -p WorkingDirectory --value) == "$root/site/rop-cabinet2/staging" ]] || fail 'Unexpected checkout'
# Inspect the running backend contract before any public configuration changes.
step=inspect-auth
local_base=http://127.0.0.1:3000
probe_local() { curl --noproxy '*' -sS -o /dev/null -w '%{http_code}' --max-time 10 "$local_base/$1"; }
[[ $(probe_local 'api/state?scenario=training') == 404 ]] || fail 'Training scenario is not disabled'
[[ $(probe_local 'api/state?scenario=work') == 401 ]] || fail 'Work API is not protected'
[[ $(probe_local auth-entry) == 200 ]] || fail 'Authenticated public login entry is unavailable'
pid=$(systemctl show "$unit" -p MainPID --value)
[[ "$pid" =~ ^[1-9][0-9]*$ ]] || fail 'Backend process not found'
python3 - "$pid" <<'PYRUN'
import sys
with open('/proc/'+sys.argv[1]+'/environ','rb') as stream:
    values=dict(entry.split(b'=',1) for entry in stream.read().split(b'\0') if b'=' in entry)
for key,expected in {
    b'MIRLEX_CABINET2_MODE':b'authenticated',
    b'MIRLEX_STAGING_PUBLIC_URL':b'https://core.mirlex.pro/rop-cabinet2/',
    b'MIRLEX_TILDA_ORIGIN':b'https://mirlex.pro',
}.items():
    if values.get(key)!=expected:
        raise SystemExit(key.decode()+' missing or invalid in the running process')
PYRUN
step=auth-provider
# Send no credentials. Check the same membership route the application uses.
# Node reads the running service's provider URL without logging its value.
/opt/mirlex-node/bin/node --input-type=module - "$pid" <<'JSPROBE'
import {readFileSync} from 'node:fs';
try {
 const env=readFileSync('/proc/'+process.argv[2]+'/environ','utf8').split('\0');
 const key='MIRLEX_CABINET2_AUTH_ORIGIN=';
 const issuer=new URL(env.find(entry=>entry.startsWith(key))?.slice(key.length));
 const result=await fetch(new URL(issuer.origin==='http://127.0.0.1:10001'?'/auth/session':'/api/test/organizations',issuer),{
  redirect:'error',signal:AbortSignal.timeout(6000)
 });
 if(![401,403].includes(result.status)) {
  console.error('Membership route rejected preflight: HTTP '+result.status);
  process.exitCode=1;
 }
 await result.body?.cancel();
} catch {
 console.error('Membership route unavailable from AdminVPS');
 process.exitCode=1;
}
JSPROBE
step=inspect-nginx
nginx -t || fail 'Existing nginx config invalid'
backup=$(mktemp -d /var/tmp/mirlex-cab2-https.XXXXXXXX)
cp -a -- "$nginx_file" "$backup/nginx"
python3 "$root/site/rop-cabinet2/staging/configure-https-route.py" "$nginx_file" > "$backup/candidate"
# Keep the existing file metadata and replace it atomically on the same filesystem.
if ! cmp -s -- "$nginx_file" "$backup/candidate"; then
 step=configure
 candidate=$(mktemp "$(dirname "$nginx_file")/.mirlex-cab2.XXXXXXXX")
 cp -a -- "$nginx_file" "$candidate"
 cat "$backup/candidate" > "$candidate"
 rollback_needed=1
 mv -f -- "$candidate" "$nginx_file"
 step=validate
 nginx -t || fail 'Candidate nginx invalid'
 step=reload
 systemctl reload nginx || fail 'NGINX reload failed'
fi
# Probe the local HTTPS vhost with the real hostname/SNI. Public DNS hairpin routing
# is not guaranteed on AdminVPS and must not cause a false installation failure.
# --resolve keeps TLS certificate and Host verification enabled.
https_local=(--noproxy '*' --resolve core.mirlex.pro:443:127.0.0.1)
step=probe
# NGINX reload is asynchronous: the first request can still reach the old 404 route.
# Keep TLS verification enabled and retry only a bounded number of times.
status=
for attempt in {1..10}; do
 status=$(curl "${https_local[@]}" --silent --show-error --output /dev/null --write-out '%{http_code}' --max-time 10 https://core.mirlex.pro/rop-cabinet2/) || status=curl-error
 [[ "$status" == 200 ]] && break
 [[ "$attempt" == 10 ]] || sleep 1
done
[[ "$status" == 200 ]] || fail "HTTPS route returned $status after 10 attempts"
step=probe-assets
for asset in app.mjs style.css organization-requisites.mjs guide.mjs auth-entry auth-entry.mjs; do
 code=$(curl "${https_local[@]}" -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://core.mirlex.pro/rop-cabinet2/$asset")
 [[ "$code" == 200 ]] || fail "Cabinet asset $asset returned $code"
done
step=probe-isolation
code=$(curl "${https_local[@]}" -sS -o /dev/null -w '%{http_code}' --max-time 10 'https://core.mirlex.pro/rop-cabinet2/api/state?scenario=training&year=2026')
[[ "$code" == 404 ]] || fail "Training scenario exposed: HTTP $code"
code=$(curl "${https_local[@]}" -sS -o /dev/null -w '%{http_code}' --max-time 10 'https://core.mirlex.pro/rop-cabinet2/api/state?scenario=work&year=2026')
[[ "$code" == 401 ]] || fail "Unauthenticated organization state returned $code"
step=probe-headers
# The Node server may intentionally reject HEAD; inspect a GET response instead.
headers=$(curl "${https_local[@]}" -fsS -D - -o /dev/null --max-time 10 https://core.mirlex.pro/rop-cabinet2/)
printf '%s' "$headers" | grep -qi 'frame-ancestors https://mirlex.pro' || fail 'Tilda framing policy missing'

# A 401 is safe only when the existing HTTPS NGINX location retains
# loopback-only allow/deny rules. A backend-generated 401 alone is insufficient.
protected_location() {
 local uri=$1
 nginx -T 2>/dev/null | python3 -c '
import re,sys
uri=sys.argv[1]
config=sys.stdin.read()
# Inspect only the HTTPS core.mirlex.pro server, not a different vhost.
servers=re.finditer(r"\\bserver\\s*\\{",config)
for match in servers:
    depth=1; end=match.end()
    while depth and end<len(config):
        if config[end]=="{": depth+=1
        elif config[end]=="}": depth-=1
        end+=1
    block=config[match.end():end-1]
    if not re.search(r"\\bserver_name\\s+[^;]*\\bcore\\.mirlex\\.pro\\b",block) or not re.search(r"\\blisten\\s+[^;]*\\b443\\b[^;]*\\bssl\\b",block):
        continue
    for loc in re.finditer(r"\\blocation\\s+(?:\\^~\\s+|=\\s+)?(/auth/|/api/test/)\\s*\\{",block):
        if loc.group(1)!=uri: continue
        depth=1; pos=loc.end()
        while depth and pos<len(block):
            if block[pos]=="{": depth+=1
            elif block[pos]=="}": depth-=1
            pos+=1
        body=block[loc.end():pos-1]
        if re.search(r"\\ballow\\s+127\\.0\\.0\\.1\\s*;",body) and re.search(r"\\bdeny\\s+all\\s*;",body):
            sys.exit(0)
sys.exit(1)
' "$uri"
}
# Verify direct API and auth routes have NOT been exposed by the new location.
for uri in /auth/ /api/test/; do
 code=$(curl "${https_local[@]}" -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://core.mirlex.pro$uri")
 if [[ "$code" == 401 ]]; then
  protected_location "$uri" || fail "Protected route $uri returned 401 without verified loopback allow/deny"
 else
  [[ "$code" == 403 || "$code" == 404 ]] || fail "Protected route $uri returned $code"
 fi
done
rollback_needed=0
step=complete
diag 'HTTPS route reachable; authenticated app mode required; no release approval implied'
