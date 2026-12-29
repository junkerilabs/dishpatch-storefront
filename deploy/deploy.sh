#!/bin/sh
# Builds and starts the storefront on this server, or puts the previous one
# back.
#
#   sh deploy/deploy.sh            build the checked-out commit and start it
#   sh deploy/deploy.sh rollback   start the image that ran before
#
# Run it in a checkout of this repository on the server, with deploy/.env
# filled in from deploy/.env.example. If the new storefront does not come up
# healthy, the previous image is started again.
set -eu
cd "$(dirname "$0")"
[ -f .env ] || { echo "Copy .env.example to .env and fill it in first." >&2; exit 1; }

setting() { sed -n "s/^$1=//p" .env | tail -n 1; }
set_setting() {
  grep -v "^$1=" .env > .env.next || true
  echo "$1=$2" >> .env.next
  mv .env.next .env
}
start() { docker compose -f compose.yaml up -d --wait; }

current="$(setting STOREFRONT_IMAGE)"
previous="$(setting STOREFRONT_PREVIOUS_IMAGE)"

if [ "${1:-}" = "rollback" ]; then
  [ -n "$previous" ] || { echo "There is no previous image to go back to." >&2; exit 1; }
  set_setting STOREFRONT_IMAGE "$previous"
  set_setting STOREFRONT_PREVIOUS_IMAGE "$current"
  start
  echo "$(date -u +%FT%TZ) rollback to $previous" >> deploys.log
  echo "Back on $previous"
  exit 0
fi

[ -z "$(git status --porcelain --untracked-files=no)" ] || {
  echo "The checkout has changes. Deploy a clean commit." >&2; exit 1; }
image="dishpatch-storefront:$(git rev-parse --short=12 HEAD)"
# The photo settings are built into the image: a change to them takes a deploy.
docker build --pull=false \
  --build-arg PHOTO_RESIZE="$(setting PHOTO_RESIZE)" \
  --build-arg MEDIA_PUBLIC_ORIGIN="$(setting MEDIA_PUBLIC_ORIGIN)" \
  --build-arg MEDIA_UPLOAD_ORIGIN="$(setting MEDIA_UPLOAD_ORIGIN)" \
  -t "$image" ..
if [ "$image" != "$current" ]; then
  set_setting STOREFRONT_PREVIOUS_IMAGE "$current"
  set_setting STOREFRONT_IMAGE "$image"
fi
if start; then
  echo "$(date -u +%FT%TZ) deployed $image" >> deploys.log
  echo "Running $image"
elif [ -n "$current" ] && [ "$image" != "$current" ]; then
  echo "The new storefront did not come up. Going back to $current." >&2
  set_setting STOREFRONT_IMAGE "$current"
  set_setting STOREFRONT_PREVIOUS_IMAGE "$previous"
  start
  echo "$(date -u +%FT%TZ) failed $image, back to $current" >> deploys.log
  exit 1
else
  echo "The storefront did not come up: docker compose -f compose.yaml logs" >&2
  exit 1
fi
