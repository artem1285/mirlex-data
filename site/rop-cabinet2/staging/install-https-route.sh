#!/usr/bin/env bash
# Install only the HTTPS proxy for an ALREADY authenticated cabinet 2.
# Never exposes the demo/staging session to the public Internet.
set -Eeuo pipefail
umask 077
step=preflight
rollback_needed=0
backup=
nginx_file=/etc/nginx/sites-enabled/mirlex-core
unit=mirlex-cabinet2-staging.service
dropdir=/etc/systemd/system/${unit}.d
dropfile=${dropdir}/70-cabinet2-https.conf
root=/opt/mirlex-cabinet2-staging
diag() { printf '[%s] %s\n' "$step" "$*" >&2; }
fail() { diag "ERROR: $*"; exit 1; }
restore() {
 local status=$?
 trap - EXIT ERR
 if ((status != 0)); then
  diag "FAILED exit=$status"
  if ((rollback_needed)); then
   cp -a -- "$backup/nginx" "$nginx_file" || diag 'NGINX restore failed'
   if [[ -e "$backup/dropin" ]]; then cp -a -- "$backup/dropin" "$dropfile"; else rm -f -- "$dropfile"; fi
   systemctl daemon-reload || diag 'daemon-reload restore failed'
   nginx -t && systemctl reload nginx || diag 'NGINX restore failed'
   systemctl restart "$unit" || diag 'service restore failed'
   diag 'Rollback attempted; verify service and nginx'
  fi
 fi
 [[ -z "$backup" ]] || diag "Backup retained: $backup"
 exit "$status"
}
trap restore EXIT
trap 'diag "command failed line $LINENO: $BASH_COMMAND"' ERR
step=preflight
((EUID==0)) || fail 'Run as root'
for cmd in nginx systemctl curl python3 grep awk cp mktemp install; do command -v "$cmd" >/dev/null || fail "Missing $cmd"; done
[[ -f "$nginx_file" ]] || fail 'NGINX site file missing'
nginx_file=$(readlink -f -- "$nginx_file")
[[ "$nginx_file" == /etc/nginx/sites-available/* || "$nginx_file" == /etc/nginx/sites-enabled/* ]] || fail 'Unexpected nginx configuration target'
systemctl is-active --quiet nginx && systemctl is-active --quiet "$unit" || fail 'Services not active'
[[ $(curl -fsS --noproxy '*' http://127.0.0.1:3000/healthz) == '{"status":"ok"}' ]] || fail 'Local backend healthz failed'
[[ $(systemctl show "$unit" -p User --value) == mirlex_cab2_stage ]] || fail 'Unexpected service identity'
[[ $(systemctl show "$unit" -p WorkingDirectory --value) == "$root" || $(systemctl show "$unit" -p WorkingDirectory --value) == "$root/site/rop-cabinet2/staging" ]] || fail 'Unexpected checkout'
# The current service must already have real auth, and an allowlist.
# systemctl show Environment does not include variables loaded from EnvironmentFile.
# Inspect both sources without printing credentials or executing shell content.
step=inspect-auth
envs=$(systemctl show "$unit" -p Environment --value)
envfiles=$(systemctl show "$unit" -p EnvironmentFiles --value)
python3 - "$envs" "$envfiles" <<'PY'
import os,re,sys,shlex
values={}
for item in shlex.split(sys.argv[1]):
    if '=' in item:
        k,v=item.split('=',1)
        values[k]=v
# systemd exposes EnvironmentFiles as "/path (ignore_errors=no)" entries.
# Only inspect absolute regular files; never source shell code or log values.
for path in re.findall(r'(/[^\s]+)\s+\(ignore_errors=(?:yes|no)\)',sys.argv[2]):
    if not os.path.isfile(path):
        raise SystemExit('Configured EnvironmentFile is missing')
    with open(path,encoding='utf-8') as stream:
        for line in stream:
            line=line.strip()
            if not line or line.startswith('#'): continue
            if line.startswith('export '): line=line[7:].lstrip()
            if '=' not in line: continue
            key,value=line.split('=',1)
            key=key.strip()
            if not re.fullmatch(r'[A-Za-z_][A-Za-z_0-9]*',key): continue
            value=value.strip()
            if value and value[0] in ('"',"'"):
                try: value=shlex.split(value)[0]
                except (ValueError,IndexError): raise SystemExit('Invalid EnvironmentFile quoting')
            values[key]=value
required={
    'MIRLEX_CABINET2_MODE':'authenticated',
    'MIRLEX_STAGING_PUBLIC_URL':'https://core.mirlex.pro/rop-cabinet2/',
    'MIRLEX_TILDA_ORIGIN':'https://mirlex.pro',
}
for key,expected in required.items():
    if values.get(key)!=expected: raise SystemExit(key+' missing or invalid; refusing public exposure')
if not values.get('MIRLEX_CABINET2_AUTH_ORIGIN') or not values.get('MIRLEX_CABINET2_AUTH_ORGANIZATIONS'):
    raise SystemExit('Real authentication origin and organization allowlist required')
PY
step=inspect-nginx
nginx -t || fail 'Existing nginx config invalid'
# Guard against unexpected layout, multiple vhosts, or existing conflicting route.
managed=$(python3 - "$nginx_file" <<'PY'
import sys,re
s=open(sys.argv[1]).read()
if len(re.findall(r'(?m)^\s*server\s*\{',s))!=1: raise SystemExit('Expected exactly one server block')
if 'core.mirlex.pro' not in s or 'ssl' not in s: raise SystemExit('Expected HTTPS core vhost')
if not re.search(r'(?m)^\s*location\s+/auth/\s*\{',s): raise SystemExit('Missing /auth/ guard')
if not re.search(r'(?m)^\s*location\s+/api/test/\s*\{',s): raise SystemExit('Missing /api/test/ guard')
marker=s.count('# MIRLEX CABINET2 HTTPS - managed, isolated')
routes=len(re.findall(r'(?m)^\s*location\s+(?:(?:=|\^~)\s*)?/rop-cabinet2(?:/|\s|\{)',s))
if marker==0 and routes==0: print('no')
elif marker==1 and routes==2 and 'proxy_pass http://127.0.0.1:3000/;' in s:
 print('yes')
else: raise SystemExit('Existing or inconsistent cabinet2 route requires review')
PY
)
step=backup
backup=$(mktemp -d /var/tmp/mirlex-cab2-https.XXXXXXXX)
cp -a -- "$nginx_file" "$backup/nginx"
if [[ -f "$dropfile" ]]; then cp -a -- "$dropfile" "$backup/dropin"; fi
if [[ "$managed" == no ]]; then
step=configure
rollback_needed=1
# No Basic Auth and no public demo fallback. Application enforces MIRLEX identity.
# Proxy strips prefix, including for relative /api/... and /app.mjs requests.
python3 - "$nginx_file" <<'PY'
import sys
p=sys.argv[1];s=open(p).read()
marker='    # MIRLEX CABINET2 HTTPS - managed, isolated\n'
routes="""    location = /rop-cabinet2 { return 308 /rop-cabinet2/; }
    location ^~ /rop-cabinet2/ {
        proxy_pass http://127.0.0.1:3000/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        # Preserve __Host- session cookie Path=/; rewriting breaks browser validation.
        proxy_hide_header X-Frame-Options;
        # Do not set add_header here: it would suppress inherited HTTPS security headers
        # (including HSTS). The upstream already supplies X-Content-Type-Options.
    }
"""
# Insert after opening server block, preserving existing auth and test routes.
import re
m=re.search(r'(?m)^\s*server\s*\{',s)
assert m
s=s[:m.end()]+'\n'+marker+routes+s[m.end():]
open(p,'w').write(s)
PY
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
status=$(curl "${https_local[@]}" --silent --show-error --output /dev/null --write-out '%{http_code}' --max-time 10 https://core.mirlex.pro/rop-cabinet2/)
[[ "$status" == 200 ]] || fail "HTTPS route returned $status"
step=probe-assets
for asset in app.mjs style.css organization-requisites.mjs guide.mjs; do
 code=$(curl "${https_local[@]}" -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://core.mirlex.pro/rop-cabinet2/$asset")
 [[ "$code" == 200 ]] || fail "Cabinet asset $asset returned $code"
done
step=probe-isolation
code=$(curl "${https_local[@]}" -sS -o /dev/null -w '%{http_code}' --max-time 10 'https://core.mirlex.pro/rop-cabinet2/api/state?scenario=training&year=2026')
[[ "$code" == 404 ]] || fail "Training scenario exposed: HTTP $code"
code=$(curl "${https_local[@]}" -sS -o /dev/null -w '%{http_code}' --max-time 10 'https://core.mirlex.pro/rop-cabinet2/api/state?scenario=work&year=2026')
[[ "$code" == 401 ]] || fail "Unauthenticated organization state returned $code"
step=probe-headers
headers=$(curl "${https_local[@]}" -fsSI --max-time 10 https://core.mirlex.pro/rop-cabinet2/ || true)
# The Node server may intentionally reject HEAD; inspect a GET response instead.
headers=$(curl "${https_local[@]}" -fsS -D - -o /dev/null --max-time 10 https://core.mirlex.pro/rop-cabinet2/)
printf '%s' "$headers" | grep -qi 'frame-ancestors https://mirlex.pro' || fail 'Tilda framing policy missing'

# Verify direct API and auth routes have NOT been exposed by the new location.
for uri in /auth/ /api/test/; do
 code=$(curl "${https_local[@]}" -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://core.mirlex.pro$uri")
 [[ "$code" == 403 || "$code" == 404 ]] || fail "Protected route $uri returned $code"
done
rollback_needed=0
step=complete
diag 'HTTPS route reachable; authenticated app mode required; no release approval implied'
