#!/usr/bin/env bash
set -euo pipefail

# A fresh generation timestamp alone does not warrant a commit.
for file in data/playoffs/{current_playoff_data,historical_playoff_data,historical_sleeper_snapshot}.json; do
  [[ -f "$file" ]] || continue
  if git cat-file -e "HEAD:$file" 2>/dev/null; then
    if jq -e -s 'map(del(.generated_at)) | .[0] == .[1]' <(git show "HEAD:$file") "$file" >/dev/null; then
      continue
    fi
  fi
  git add -- "$file"
done

if git diff --cached --quiet; then
  echo "No playoff data changes." >> "$GITHUB_STEP_SUMMARY"
  exit 0
fi

git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git commit -m "Update playoff data ($1)"
# Protected main requires a pull request.
branch="playoff-data/$1-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
git push origin "HEAD:refs/heads/$branch"
echo "[Open a pull request]($GITHUB_SERVER_URL/$GITHUB_REPOSITORY/compare/main...$branch?expand=1)" >> "$GITHUB_STEP_SUMMARY"
