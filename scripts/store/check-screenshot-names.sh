#!/usr/bin/env bash
# Validates that a directory contains exactly the 6 expected composed screenshot
# filenames — no more, no less. Exits non-zero on any mismatch.
set -euo pipefail

EXPECTED=(
  01-question.png
  02-share.png
  03-match.png
  04-categories.png
  05-kids.png
  06-paywall.png
)

DIR="${1:-store/ios/screenshots/iphone-6.9}"

if [ ! -d "$DIR" ]; then
  echo "ERROR: directory not found: $DIR"
  exit 1
fi

# Collect PNGs at depth 1 (skips raw/ subdirectory)
mapfile -d '' actual_paths < <(find "$DIR" -maxdepth 1 -name "*.png" -print0 | sort -z)
actual=()
for p in "${actual_paths[@]}"; do
  actual+=("$(basename "$p")")
done

if [ "${#actual[@]}" -ne 6 ]; then
  echo "ERROR: expected exactly 6 PNGs in $DIR, got ${#actual[@]}"
  printf '  found: %s\n' "${actual[@]+"${actual[@]}"}"
  exit 1
fi

for name in "${EXPECTED[@]}"; do
  if [ ! -f "$DIR/$name" ]; then
    echo "ERROR: required file missing: $DIR/$name"
    printf '  found: %s\n' "${actual[@]+"${actual[@]}"}"
    exit 1
  fi
done

for f in "${actual[@]}"; do
  found=false
  for exp in "${EXPECTED[@]}"; do
    [[ "$f" == "$exp" ]] && found=true && break
  done
  if ! $found; then
    echo "ERROR: unexpected file in $DIR: $f"
    printf '  expected only: %s\n' "${EXPECTED[@]}"
    exit 1
  fi
done

echo "OK: $DIR contains exactly the 6 expected files:"
printf '  %s\n' "${EXPECTED[@]}"
