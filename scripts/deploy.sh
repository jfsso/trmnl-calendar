#!/usr/bin/env bash
# Builds dist/<strategy> and uploads it to TRMNL: scripts/deploy.sh serverless|polling|webhook, or login.
#   PLUGIN_ID    the plugin to update, or "new" to make one; default: TRMNL_ID_<STRATEGY> in .env.dev
#   PLUGIN_NAME  its name; default: TRMNL_NAME_<STRATEGY> if the id is the one in .env.dev
set -euo pipefail
cd "$(dirname "$0")/.."
fail() { echo "$1" >&2; exit 1; }

strategy=${1:-}
case "$strategy" in
  serverless | polling | webhook)
    suffix=$(tr '[:lower:]' '[:upper:]' <<< "$strategy")
    saved() { [ ! -f .env.dev ] || sed -nE "s/^TRMNL_$1_$suffix=[\"']?([^\"']*)[\"']?\$/\1/p" .env.dev | tail -1; }
    saved_id=$(saved ID)
    id=${PLUGIN_ID:-$saved_id}
    [[ "$id" =~ ^([0-9]+|new)$ ]] || fail "Which plugin? Add PLUGIN_ID=<number> to update one or PLUGIN_ID=new to make one, or set TRMNL_ID_$suffix in .env.dev"
    name=${PLUGIN_NAME:-}
    if [ -z "$name" ] && [ "$id" = "$saved_id" ]; then name=$(saved NAME); fi ;;
  login) ;;
  *) fail 'Which strategy? Add STRATEGY=serverless, polling or webhook' ;;
esac

[ -x bin/trmnlp ] || command -v trmnlp > /dev/null || scripts/setup.sh
if [ -x bin/trmnlp ]; then config=.trmnlp-home/config; else config=${XDG_CONFIG_HOME:-$HOME/.config}; fi
if [ "$strategy" = login ] || { [ -z "${TRMNL_API_KEY:-}" ] && [ ! -s "$config/trmnlp/config.yml" ]; }; then
  echo 'The API key needs the permissions read, content and profile.'
  scripts/trmnlp.sh login
fi
[ "$strategy" != login ] || exit 0

scripts/node.sh npm run -s build
settings="dist/$strategy/src/settings.yml"
if [ -n "$name" ]; then
  text=$(grep -v '^name:' "$settings")
  quoted=${name//\\/\\\\}
  printf '%s\nname: "%s"\n' "$text" "${quoted//\"/\\\"}" > "$settings"
fi
shown=${name:-$(sed -n 's/^name: //p' "$settings")}
cd "dist/$strategy"

if [ "$id" != new ]; then
  echo "id: $id" >> src/settings.yml
  echo "Updating plugin $id, named \"$shown\""
  exec ../../scripts/trmnlp.sh push
fi

echo "Making a new plugin, named \"$shown\""
output=$(mktemp)
trap 'rm -f "$output"' EXIT
../../scripts/trmnlp.sh push 2>&1 | tee "$output"
id=$(grep -oE 'plugin_settings/[0-9]+' "$output" | head -1 | cut -d/ -f2 || true)
[ -n "$id" ] || fail 'Could not read the new plugin number; see the address above'
cd ../..
if [ -n "$saved_id" ]; then
  echo "Update it with PLUGIN_ID=$id. .env.dev still names plugin $saved_id."
else
  # On a line of its own, even when the file does not end in a newline.
  if [ -s .env.dev ] && [ -n "$(tail -c 1 .env.dev)" ]; then echo >> .env.dev; fi
  echo "TRMNL_ID_$suffix=$id" >> .env.dev
  echo "Saved in .env.dev: without PLUGIN_ID, \"make deploy\" now updates plugin $id."
fi
