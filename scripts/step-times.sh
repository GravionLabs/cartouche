# shellcheck shell=bash
# Sourced by verify.sh: names each step of the gate and measures how long it takes. `step <name>` starts one and ends the
# step before it; `report_step_times` ends the last one, also the one that failed, and lists them all.
step_name=
step_started=0
step_times=

step() {
  end_step
  step_name=$1
  step_started=$SECONDS
  printf '\n== %s\n' "$1"
}

# Seconds as "4m 05s".
duration() {
  if [ "$1" -lt 60 ]; then printf '%ds' "$1"; else printf '%dm %02ds' $(($1 / 60)) $(($1 % 60)); fi
}

end_step() {
  [ -n "$step_name" ] || return 0
  local took=$((SECONDS - step_started))
  printf -- '-- %s took %s\n' "$step_name" "$(duration "$took")"
  step_times+="$took"$'\t'"$step_name"$'\n'
  step_name=
}

# The list is printed, and on GitHub also shown on the page of the run.
report_step_times() {
  end_step
  [ -n "$step_times" ] || return 0
  local took name total=0 rows=
  while IFS=$'\t' read -r took name; do
    [ -n "$name" ] || continue
    total=$((total + took))
    rows+="$(duration "$took")"$'\t'"$name"$'\n'
  done < <(printf '%s' "$step_times")
  rows+="$(duration "$total")"$'\t'"total"$'\n'
  printf '\n== time of each step\n'
  printf '%s' "$rows" | awk -F '\t' '{ printf "%8s  %s\n", $1, $2 }'
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    {
      printf '| Step of verify.sh | Time |\n| :-- | --: |\n'
      printf '%s' "$rows" | awk -F '\t' '{ printf "| %s | %s |\n", $2, $1 }'
    } >>"$GITHUB_STEP_SUMMARY"
  fi
}
