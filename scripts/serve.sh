#!/usr/bin/env bash
# Live preview of the serverless plugin on http://localhost:4567 (this computer only).
#   make preview ICS="https://..."
cd "$(dirname "$0")/.." || exit 1
if [ -z "${TRMNL_ICS_URL:-}" ]; then echo 'Give it a calendar link: make preview ICS="https://..."' >&2; exit 1; fi
export TRMNL_ICS_URL
# trmnlp needs a .trmnlp.yml and saves the preview's form in it, so it gets a throwaway one.
config=$(mktemp) || exit 1
trap 'rm -f "$config"' EXIT
cat > "$config" <<'YAML'
watch: [src]
time_zone: America/Los_Angeles
custom_fields:
  ics_url: "{{ env.TRMNL_ICS_URL }}"
YAML
docker run --rm --init --name trmnl-calendar-preview --user "$(id -u):$(id -g)" \
  --env HOME=/tmp/home --tmpfs "/tmp/home:exec,uid=$(id -u),gid=$(id -g)" \
  --env TRMNL_ICS_URL --publish 127.0.0.1:4567:4567 \
  --tmpfs "/plugin:uid=$(id -u),gid=$(id -g)" \
  --volume "$PWD/src:/plugin/src:ro" --volume "$config:/plugin/.trmnlp.yml" \
  trmnl/trmnlp:v0.35.5 serve
