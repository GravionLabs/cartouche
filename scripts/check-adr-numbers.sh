#!/usr/bin/env bash
# Every ADR has its own number: fails when two files of docs/adr/, or of the directory given, start with the same one.
set -euo pipefail
dir=${1:-"$(dirname "$0")/../docs/adr"}
[ -d "$dir" ] || { echo "error: no directory of ADRs at $dir" >&2; exit 1; }
# One line "<number> <file>" for each file that starts with a number; 16-a.md and 0016-b.md share one.
numbered=$(for path in "$dir"/[0-9]*; do
  [ -e "$path" ] || continue
  file=${path##*/}
  number=${file%%[!0-9]*}
  printf '%d %s\n' "$((10#$number))" "$file"
done)
duplicates=$(printf '%s\n' "$numbered" | awk '
  NF { number = $1; sub(/^[0-9]+ /, ""); count[number]++; files[number] = files[number] "\n  " $0 }
  END { for (number in count) if (count[number] > 1) printf "ADR number %04d is used more than once:%s\n", number, files[number] }
')
if [ -n "$duplicates" ]; then
  printf 'error: %s\nGive the new one the number of the issue that brings it, and change its heading and the references to it.\n' "$duplicates" >&2
  exit 1
fi
