#!/usr/bin/env bash
# Give Docker enough disk for the full AIO image (PyTorch, Essentia, ONNX models).
#
# Hosted x64 runners normally have a large, empty second disk on /mnt. Moving
# Docker's data root there takes seconds, while deleting preinstalled SDKs from
# the root disk takes minutes. When /mnt is missing, shares the root filesystem
# or is too small (for example on ARM runners), fall back to the previous
# deletion of unused SDKs. Run this BEFORE docker/setup-buildx-action so the
# BuildKit container and its cache live on the selected disk.
set -euo pipefail

MIN_FREE_GB="${MIN_FREE_GB:-50}"

free_gb() { df -BG --output=avail "$1" | tail -1 | tr -dc '0-9'; }

use_mnt=false
if mountpoint -q /mnt 2>/dev/null \
    && [ "$(stat -c %d /mnt)" != "$(stat -c %d /)" ] \
    && [ "$(free_gb /mnt)" -ge "$MIN_FREE_GB" ]; then
    use_mnt=true
fi

if [ "$use_mnt" = true ]; then
    echo "Using /mnt for Docker data ($(free_gb /mnt) GB free)"
    sudo systemctl stop docker.socket docker.service
    sudo mkdir -p /mnt/docker /etc/docker
    # Preserve any runner-provided daemon settings and only set data-root.
    sudo python3 - <<'PY'
import json, os
path = "/etc/docker/daemon.json"
config = {}
if os.path.exists(path) and os.path.getsize(path) > 0:
    with open(path, encoding="utf-8") as handle:
        config = json.load(handle)
config["data-root"] = "/mnt/docker"
with open(path, "w", encoding="utf-8") as handle:
    json.dump(config, handle, indent=2)
PY
    sudo systemctl start docker.service
    docker info --format 'Docker root: {{.DockerRootDir}}' | tee /dev/stderr | grep -q '/mnt/docker'
else
    echo "No suitable /mnt disk; removing unused preinstalled SDKs from /"
    sudo rm -rf /usr/share/dotnet /opt/ghc /usr/local/share/boost /usr/local/lib/android "${AGENT_TOOLSDIRECTORY:-/opt/hostedtoolcache}"
fi

df -h / /mnt 2>/dev/null || df -h /
free -h
