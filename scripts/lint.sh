#!/usr/bin/env bash
# Checks the three plugins against TRMNL's guidelines with "trmnlp lint".
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
scripts/node.sh npm run -s build || exit 1
status=0
for strategy in serverless polling webhook; do
  if output=$(docker run --rm --volume "$PWD/dist/$strategy:/plugin:ro" trmnl/trmnlp:v0.35.5 lint 2>&1); then
    echo "ok $strategy"
  else
    echo "not ok $strategy"
    echo "$output"
    status=1
  fi
done
echo "lint finished"
exit $status
