#!/usr/bin/env bash
# Rebuilds design-system/ from scratch with Open DS 0.4.2, the way it was first made:
#   1. take content-first as a full design system project,
#   2. give the project its own scheme `rerunix`, with rerunix-overlay.json (the scheme answers),
#   3. port what an overlay cannot hold (schemes/port-rerunix.mjs: new primitives, records, picks),
#   4. build the tokens.
# Run from the repo root. It overwrites design-system/.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
keep="$(mktemp -d)"
cp "$here/design-system/rerunix-overlay.json" "$here/design-system/schemes/port-rerunix.mjs" "$keep/"
rm -rf "$here/design-system"
cd "$here"
npx open-ds@0.4.2 create design-system --scheme content-first
cp "$keep/rerunix-overlay.json" design-system/
cd design-system
npx open-ds@0.4.2 scheme new rerunix --from content-first --overlay rerunix-overlay.json
cp "$keep/port-rerunix.mjs" schemes/
node schemes/port-rerunix.mjs
npx open-ds@0.4.2 build
node tokens/build.mjs
