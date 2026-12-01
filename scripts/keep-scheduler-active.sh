#!/usr/bin/env bash
set -euo pipefail

branch="${KEEPALIVE_BRANCH:?The default branch is required.}"
force="${KEEPALIVE_FORCE:-false}"
git check-ref-format "refs/heads/$branch" >/dev/null
if [[ "$force" != "true" && "$force" != "false" ]]; then
  echo "KEEPALIVE_FORCE must be true or false." >&2
  exit 1
fi
if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "Keepalive requires a clean checkout; application changes must not be committed." >&2
  exit 1
fi

head="$(git rev-parse HEAD)"
remote_head="$(git ls-remote --exit-code origin "refs/heads/$branch" | cut -f1)"
if [[ "$head" != "$remote_head" ]]; then
  echo "The default branch has newer activity; no keepalive is needed."
  exit 0
fi

last_commit="$(git log -1 --format=%ct)"
age=$(( $(date +%s) - last_commit ))
if [[ "$force" != "true" && "$age" -lt 2592000 ]]; then
  echo "The default branch was updated within 30 days; no keepalive is needed."
  exit 0
fi

git -c user.name='github-actions[bot]' \
  -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit --allow-empty -m "chore: keep scheduled timer maintenance active"

# A normal push refuses to replace a release that arrived after the age check.
if git push origin "HEAD:refs/heads/$branch"; then
  echo "Created an empty maintenance commit to keep scheduled workflows active."
else
  remote_head="$(git ls-remote --exit-code origin "refs/heads/$branch" | cut -f1)"
  if [[ "$head" != "$remote_head" ]]; then
    echo "New repository activity made the keepalive unnecessary."
  else
    echo "Could not push the maintenance commit." >&2
    exit 1
  fi
fi
