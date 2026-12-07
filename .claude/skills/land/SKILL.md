---
name: land
description: Merge a pull request and clean up its worktree and branches. Use when asked to merge a PR, or to clean up after one.
---

Run `scripts/land.sh <PR number>` from anywhere in the repo. It:

1. waits for the PR's checks, and stops without merging if one fails
2. squash-merges with the subject `<PR title> (#<PR>)` and a body of only the trailers on the PR's commits
3. removes the PR's worktree, its local and remote branches, and the `worktree-*` branch left by worktree isolation
4. fast-forwards the main checkout when it is on the base branch and clean

On a PR that's already merged it runs only the cleanup, so "clean up" after a merge means running it for each merged PR whose worktree or branch is still around (`git worktree list`, `git branch -a`).

The script deletes only what the PR merged. Relay every `Kept ...` line to the user with its reason, and leave those for them to decide. When it stops on a failed check, report which check failed.
