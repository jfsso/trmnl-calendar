#!/usr/bin/env bash
# Runs a command in the Node image, e.g. scripts/node.sh npm test. NODE=24 picks another version.
# 20 is what TRMNL runs transforms on.
cd "$(dirname "$0")/.." || exit 1
exec docker run --rm --init --user "$(id -u):$(id -g)" --env HOME=/tmp \
  --volume "$PWD:/app" --workdir /app "node:${NODE:-20}-alpine" "$@"
