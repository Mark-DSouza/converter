#!/usr/bin/env bash
# Land a pull request: wait for its checks, squash-merge it, then remove its
# worktree and branches. On a PR that is already merged it only cleans up, so
# it is safe to re-run.
#
#   scripts/land.sh <PR number>
#
# - Squash subject: "<PR title> (#<PR>)". PR titles here already end in "(#<issue>)".
# - Squash body: only the trailers (Co-Authored-By, Claude-Session) found on the
#   PR's own commits.
# - Something local is deleted only when it holds nothing the PR didn't merge:
#   a worktree only when `git status` is clean, a branch only when its tip is the
#   PR's head commit. Anything kept is reported with the reason.
set -euo pipefail

pr="${1:?usage: scripts/land.sh <PR number>}"

# Work from the main checkout, wherever this was called from: a worktree can't
# remove itself, and gh can't delete a branch checked out in a worktree.
cd "$(git rev-parse --path-format=absolute --git-common-dir)/.."

IFS=$'\t' read -r state head branch base title < <(
  gh pr view "$pr" --json state,headRefOid,headRefName,baseRefName,title \
    -q '[.state, .headRefOid, .headRefName, .baseRefName, .title] | @tsv'
)

case "$state" in
  OPEN)
    echo "Waiting for checks on #$pr..."
    gh pr checks "$pr" --watch --fail-fast --interval 30 >/dev/null || {
      gh pr checks "$pr" || true
      echo "Not merged: a check failed on #$pr." >&2
      exit 1
    }
    body="$(gh pr view "$pr" --json commits -q '.commits[].messageBody' \
      | grep -E '^(Co-Authored-By|Claude-Session): ' | awk '!seen[$0]++' || true)"
    # --match-head-commit: refuse if someone pushed after the checks we waited for.
    gh pr merge "$pr" --squash --match-head-commit "$head" \
      --subject "$title (#$pr)" --body "$body"
    ;;
  MERGED) echo "#$pr is already merged; cleaning up." ;;
  *) echo "#$pr is $state; nothing to land." >&2; exit 1 ;;
esac

git fetch -q --prune origin
kept=()

# The PR's worktree, plus the base branch Claude Code's worktree isolation
# leaves behind for it (worktree-<directory name>).
wt="$(git worktree list --porcelain | awk -v ref="branch refs/heads/$branch" '
  /^worktree / { path = substr($0, 10) }
  $0 == ref { print path }')"
if [ -n "$wt" ]; then
  if [ -n "$(git -C "$wt" status --porcelain)" ]; then
    kept+=("worktree $wt: it has uncommitted changes")
  else
    git worktree unlock "$wt" 2>/dev/null || true
    git worktree remove "$wt"
    echo "Removed worktree $wt"
    leftover="worktree-$(basename "$wt")"
    if git show-ref -q --verify "refs/heads/$leftover" \
      && git merge-base --is-ancestor "$leftover" "origin/$base"; then
      git branch -q -D "$leftover" && echo "Deleted branch $leftover"
    fi
  fi
fi

if git show-ref -q --verify "refs/heads/$branch"; then
  if [ "$(git rev-parse "refs/heads/$branch")" = "$head" ] \
    && ! git worktree list --porcelain | grep -qFx "branch refs/heads/$branch"; then
    git branch -q -D "$branch" && echo "Deleted branch $branch"
  else
    kept+=("branch $branch: it has commits the PR didn't merge, or is still checked out")
  fi
fi

if remote="$(git rev-parse -q --verify "refs/remotes/origin/$branch")"; then
  if [ "$remote" = "$head" ]; then
    git push -q origin --delete "$branch" && echo "Deleted origin/$branch"
  else
    kept+=("origin/$branch: it has commits the PR didn't merge")
  fi
fi

git worktree prune

# Bring the main checkout up to date when it is on the base branch and clean.
if [ "$(git branch --show-current)" = "$base" ] && [ -z "$(git status --porcelain)" ]; then
  git merge -q --ff-only "origin/$base" && echo "$base is at $(git log --oneline -1)"
fi

for k in ${kept[@]+"${kept[@]}"}; do echo "Kept $k" >&2; done
