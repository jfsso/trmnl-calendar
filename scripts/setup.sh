#!/usr/bin/env bash
# Installs the JS packages and, unless trmnlp is on the PATH already, puts its launcher in
# bin/. Both run through Docker, and what that trmnlp stores (login, caches) stays in
# .trmnlp-home/ in this folder.
set -euo pipefail
cd "$(dirname "$0")/.."
IMAGE=trmnl/trmnlp:v0.35.5

if [ ! -e bin/trmnlp ] && command -v trmnlp > /dev/null; then
  echo "Using $(command -v trmnlp)"
else
  mkdir -p bin
  {
    echo '#!/usr/bin/env bash'
    echo 'TRMNLP_HOME="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/.trmnlp-home"'
    echo 'export XDG_CONFIG_HOME="$TRMNLP_HOME/config" XDG_CACHE_HOME="$TRMNLP_HOME/cache"'
    # Without the part that hands over to a trmnlp on the PATH.
    docker run --rm --entrypoint cat "$IMAGE" /app/templates/init/bin/trmnlp |
      sed -e 1d -e '/^# Saved on the PATH/,/^fi$/d' -e "s|^IMAGE=trmnl/trmnlp$|IMAGE=$IMAGE|"
  } > bin/trmnlp
  chmod +x bin/trmnlp
  bin/trmnlp version | grep . # fails when the launcher runs nothing
fi
scripts/node.sh npm ci --no-fund --no-audit
