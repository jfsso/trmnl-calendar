#!/usr/bin/env bash
# Puts the trmnlp launcher in bin/ and installs the JS packages, all through Docker.
# Everything trmnlp stores (login, caches) stays in .trmnlp-home/ in this folder.
set -euo pipefail
cd "$(dirname "$0")/.."
IMAGE=trmnl/trmnlp:v0.35.5

mkdir -p bin
{
  echo '#!/usr/bin/env bash'
  echo 'TRMNLP_HOME="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/.trmnlp-home"'
  echo 'export XDG_CONFIG_HOME="$TRMNLP_HOME/config" XDG_CACHE_HOME="$TRMNLP_HOME/cache"'
  docker run --rm --entrypoint cat "$IMAGE" /app/templates/init/bin/trmnlp |
    sed -e 1d -e "s|^IMAGE=trmnl/trmnlp$|IMAGE=$IMAGE|"
} > bin/trmnlp
chmod +x bin/trmnlp
bin/trmnlp version | grep . # fails when the launcher runs nothing
scripts/node.sh npm ci --no-fund --no-audit
