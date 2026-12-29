#!/usr/bin/env bash
# Runs a command in the Node image, e.g. scripts/node.sh npm test. NODE=20 picks another version.
# TRMNL runs transforms on 26, though its help page says 20.
cd "$(dirname "$0")/.." || exit 1
exec docker run --rm --init --user "$(id -u):$(id -g)" --env HOME=/tmp \
  --volume "$PWD:/app" --workdir /app "node:${NODE:-26}-alpine" "$@"
