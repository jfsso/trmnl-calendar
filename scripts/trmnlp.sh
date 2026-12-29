#!/usr/bin/env bash
# Runs trmnlp in the current folder: the copy in bin/ if scripts/setup.sh put one there
# (it is pinned to a tested version), else the one on the PATH.
local_copy="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/bin/trmnlp"
if [ -x "$local_copy" ]; then exec "$local_copy" "$@"; fi
if command -v trmnlp > /dev/null; then exec trmnlp "$@"; fi
echo 'trmnlp not found: run scripts/setup.sh, or install it from https://github.com/usetrmnl/trmnlp' >&2
exit 1
