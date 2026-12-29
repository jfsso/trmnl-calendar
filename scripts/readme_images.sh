#!/usr/bin/env bash
# Redraws the README's pictures in docs/ from the made-up calendars in test/scenarios.js.
cd "$(dirname "$0")/.." || exit 1
scripts/screenshots.sh readme || exit 1
exec docker run --rm --user "$(id -u):$(id -g)" --env HOME=/tmp --volume "$PWD:/repo" --workdir /repo \
  --entrypoint ruby trmnl/trmnlp:v0.35.5 scripts/readme_images.rb
