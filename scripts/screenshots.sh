#!/usr/bin/env bash
# Draws every test calendar and writes one page per group under report/, to look over:
#   report/<group>.png         every screen of the group in one picture
#   report/<group>/index.html  the same at full size, with outlines and details
# "scripts/screenshots.sh layouts" runs one group. The groups run side by side.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
IMAGE=trmnl/trmnlp:v0.35.5
scripts/node.sh npm run -s build || exit 1

groups=("$@")
[ $# -gt 0 ] || groups=(recipe_x scenarios recipe_og screens layouts strategies) # longest first
mkdir -p report
in_docker=(docker run --rm --init --user "$(id -u):$(id -g)" --tmpfs "/tmp/home:exec,uid=$(id -u),gid=$(id -g)"
  --env HOME=/tmp/home --shm-size 1g --volume "$PWD:/repo")

draw() { # group, project
  local status=0
  "${in_docker[@]}" --env GROUP="$1" --workdir "/repo/$2" "$IMAGE" test --report "/repo/report/$1" || status=1
  "${in_docker[@]}" --workdir /repo --entrypoint ruby "$IMAGE" \
    scripts/contact_sheet.rb "report/$1" "report/$1.png" || status=1
  return $status
}

pids=()
# Three Firefoxes at a time suit a 4-core machine.
limit=${JOBS:-3}
for group in "${groups[@]}"; do
  while [ "$(jobs -rp | wc -l)" -ge "$limit" ]; do wait -n || true; done
  # A project of its own per group, since trmnlp stores each run's data by project.
  project="dist/test-$group"
  mkdir -p "$project/tests"
  cp -r dist/serverless/. "$project/"
  cp tests/*.rb "$project/tests/"
  draw "$group" "$project" > "report/$group.log" 2>&1 &
  pids+=($!)
done

status=0
for i in "${!pids[@]}"; do
  wait "${pids[$i]}" || status=1
  echo "== ${groups[$i]}: $(grep -E '^[0-9]+ examples' "report/${groups[$i]}.log" || echo 'did not finish') -> report/${groups[$i]}.png"
  grep -E '^rspec ' "report/${groups[$i]}.log"
done
exit $status
