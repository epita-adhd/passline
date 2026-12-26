#!/bin/sh
# Creates the key pair identity signs access tokens with (ES256, P-256).
#
#   secrets/jwt-private.pem   only identity reads it (a Compose secret)
#   secrets/jwt-public.pem    the gateway verifies tokens with it (a Compose config)
#
# Run it once before the first `docker compose up`. It never overwrites keys that exist, because
# new keys sign out everyone: pass --force to replace them on purpose.
set -eu

cd "$(dirname "$0")/.."
dir=secrets
private="$dir/jwt-private.pem"
public="$dir/jwt-public.pem"

if [ "${1:-}" != "--force" ] && { [ -e "$private" ] || [ -e "$public" ]; }; then
  echo "$dir already has JWT keys. Pass --force to replace them (this signs everyone out)." >&2
  exit 1
fi

mkdir -p "$dir"
chmod 700 "$dir"
umask 077

openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -out "$private"
openssl pkey -in "$private" -pubout -out "$public"

# Compose bind-mounts both files and ignores a secret's own mode, so the container user has to be
# able to read them. The 700 folder keeps other users of this machine out.
chmod 644 "$private" "$public"

echo "Wrote $private and $public"
