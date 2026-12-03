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

# Collect PNGs at depth 1 (skips raw/ subdirectory).
# while+read loop is bash 3.2 compatible (avoids mapfile -d which requires 4.4+).
actual=()
while IFS= read -r -d '' f; do
  actual+=("$(basename "$f")")
done < <(find "$DIR" -maxdepth 1 -name "*.png" -print0 | sort -z)

if [ "${#actual[@]}" -ne 6 ]; then
  echo "ERROR: expected exactly 6 PNGs in $DIR, got ${#actual[@]}"
  printf '  found: %s\n' "${actual[@]+"${actual[@]}"}"
  exit 1
fi

# After the count check passes, confirming all 6 expected names are present is
# sufficient: 6 files total and all 6 expected names present implies no stale
# or unexpected files can exist.
for name in "${EXPECTED[@]}"; do
  if [ ! -f "$DIR/$name" ]; then
    echo "ERROR: required file missing: $DIR/$name"
    printf '  found: %s\n' "${actual[@]+"${actual[@]}"}"
    exit 1
  fi
done

echo "OK: $DIR contains exactly the 6 expected files:"
printf '  %s\n' "${EXPECTED[@]}"
