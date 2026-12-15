#!/usr/bin/env bash
# Run the Playwright suite inside the official Playwright Docker image, so
# screenshots render identically locally (WSL, macOS, ...) and in CI, which
# uses the same image. Extra arguments are passed to `playwright test`,
# e.g. `--update-snapshots` or a test file filter. BASE_PATH is passed
# through, so `BASE_PATH=/converter/ ./scripts/e2e-docker.sh` builds and tests
# the GitHub Pages variant; unset, it tests the "/" build.
set -euo pipefail

cd "$(dirname "$0")/.."

# The image tag must match the installed @playwright/test version exactly.
VERSION="$(node -p "require('./package.json').devDependencies['@playwright/test']")"
IMAGE="mcr.microsoft.com/playwright:v${VERSION}-noble"

# node_modules lives in a volume named after the lockfile and Node pin, so it
# is installed once per dependency set and shared by every worktree on it.
DEPS_KEY="$(cat package-lock.json .nvmrc | sha256sum | cut -c1-12)"
DEPS_VOLUME="converter-node-modules-${DEPS_KEY}"

# - The repo is mounted at /work; the deps volume shadows node_modules so the
#   container never touches the host's. `npm ci` runs only when the volume is
#   new, under a lock so parallel runs from several worktrees install once.
# - The image ships its own Node, which may not match the project's pin, so
#   the Node major from .nvmrc is installed (latest patch, like setup-node in
#   CI) and cached per exact version in the converter-node-cache volume. The
#   latest patch is looked up at most once a day.
# - The container runs as root, so files it writes (screenshots, reports,
#   dist) are handed back to the host user on exit, and node_modules is
#   created up front so its mount point belongs to the host user, not root
#   (a root-owned one makes a host `npm ci` fail with EACCES).
mkdir -p node_modules
status=0
docker run --rm --init --ipc=host \
  -v "$PWD":/work \
  -v "$DEPS_VOLUME":/work/node_modules \
  -v converter-node-cache:/opt/node \
  -w /work \
  -e CI \
  -e BASE_PATH \
  -e HOST_UID="$(id -u)" \
  -e HOST_GID="$(id -g)" \
  -e DEPS_KEY="$DEPS_KEY" \
  "$IMAGE" \
  bash -c '
    set -euo pipefail
    trap "chown -R \$HOST_UID:\$HOST_GID e2e dist test-results playwright-report 2>/dev/null || true" EXIT

    major="$(tr -d "[:space:]v" < .nvmrc)"
    case "$(uname -m)" in
      x86_64) arch=x64 ;;
      aarch64) arch=arm64 ;;
      *) echo "Unsupported architecture: $(uname -m)" >&2; exit 1 ;;
    esac

    exec 9>/opt/node/.lock
    flock 9
    dist="https://nodejs.org/dist/latest-v${major}.x"
    latest="/opt/node/.latest-v${major}-${arch}"
    if [ -n "$(find "$latest" -mmin -1440 2>/dev/null)" ]; then
      file="$(cat "$latest")"
    elif sums="$(curl -fsSL "$dist/SHASUMS256.txt")"; then
      file="$(grep -oE "node-v[0-9.]+-linux-${arch}\.tar\.gz" <<<"$sums" | head -n1)"
    elif [ -f "$latest" ]; then
      echo "nodejs.org unreachable; using the cached Node." >&2
      file="$(cat "$latest")"
    else
      echo "nodejs.org unreachable and no Node cached." >&2; exit 1
    fi
    node_dir="/opt/node/${file%.tar.gz}"
    if [ ! -x "$node_dir/bin/node" ]; then
      echo "Installing ${file%.tar.gz}..."
      sums="${sums:-$(curl -fsSL "$dist/SHASUMS256.txt")}"
      tmp="$(mktemp -d)"
      curl -fsSL "$dist/$file" -o "$tmp/$file"
      (cd "$tmp" && grep " $file\$" <<<"$sums" | sha256sum -c --quiet -)
      mkdir -p "$node_dir"
      tar -xzf "$tmp/$file" -C "$node_dir" --strip-components=1
      rm -rf "$tmp"
    fi
    [ -n "$(find "$latest" -mmin -1440 2>/dev/null)" ] || echo "$file" > "$latest"
    export PATH="$node_dir/bin:$PATH"
    echo "Using Node $(node --version), npm $(npm --version)"

    stamp="node_modules/.installed-$DEPS_KEY"
    if [ ! -f "$stamp" ]; then
      npm ci --no-audit --no-fund
      touch "$stamp"
    fi
    flock -u 9

    npm run build
    npx playwright test "$@"
  ' bash "$@" || status=$?

# Drop deps volumes for older lockfiles. A volume another run is using can't
# be removed, so a parallel run on other dependencies keeps its own.
docker volume ls -q --filter name=converter-node-modules- | grep -vx "$DEPS_VOLUME" \
  | xargs -r docker volume rm >/dev/null 2>&1 || true
exit "$status"
