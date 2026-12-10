#!/bin/sh
set -eu

repo="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$repo"
out="$1"
trainer=projects/triplet-vocabulary-trainer
explorer=projects/rhythm-explorer
mkdir -p "$out/$trainer" "$out/$explorer" "$out/projects/shared" "$out/vendor"

sed 's#https://cdn.jsdelivr.net/npm/vexflow@4.2.2/build/cjs/vexflow.js#../../vendor/vexflow.js#' \
  "$trainer/index.html" > "$out/$trainer/index.html"
cp styles.css "$out/"
cp "$trainer/app.js" "$trainer/styles.css" "$trainer/trainer-core.js" "$out/$trainer/"
cp "$explorer/drum-sample-kit.js" "$explorer/drum-notation-core.js" "$explorer/reduced-triplet-renderer.js" "$out/$explorer/"
cp projects/shared/audio-output.js projects/shared/screen-wake-lock.js \
  projects/shared/drum-sample-catalog.js projects/shared/drum-sample-orchestration.js "$out/projects/shared/"
cp ios/TripletTrainer/Vendor/vexflow.js ios/TripletTrainer/Vendor/VexFlow-LICENSE "$out/vendor/"
# Auditions are not needed by the trainer; keep the shared catalog, manifests, and runtime samples intact.
rsync -r --delete --delete-excluded --exclude='audition*.m4a' "$explorer/assets/drums-aac/" "$out/$explorer/assets/drums-aac/"
