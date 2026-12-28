# Kima All-in-One Docker Image (Hardened)
# Contains: Backend, Frontend, PostgreSQL, Redis, Audio Analyzer (Essentia AI)
# OxygenGS fork: image is published as ghcr.io/oxygengs/kima-hub only after explicit release approval.
# Published stable as of this Draft: ghcr.io/oxygengs/kima-hub:v1.10.0 (combined v1.11.0 remains unpublished).
# Do not use upstream chevron7locked/kima images as a substitute for the OxygenGS fork.

# ============================================================
# CLAP ONNX BUILDER STAGE
# Exports hf_audio.onnx (sha256 37df17afb9881569c4f50e5b691167aa54586418059701a74a54934514969972)
# from the PUBLIC laion/clap-htsat-unfused checkpoint with a pinned toolchain.
# Same pins give the same bytes on amd64 and arm64.
# The sha gate below fails the build on any drift -- upstream checkpoint
# revision, toolchain version, or export script change.
FROM python:3.11-slim AS clap-onnx-builder
WORKDIR /build
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates

# Toolchain pins that reproduce the shipped export (torch 2.8.0 cpu +
# transformers 4.57.6 + onnx; numpy<2 for the exporter stack).
RUN pip3 install --no-cache-dir \
    --index-url https://download.pytorch.org/whl/cpu \
    --extra-index-url https://pypi.org/simple \
    'torch==2.8.0' 'transformers==4.57.6' 'onnx' 'numpy<2'
COPY services/audio-analyzer-clap/export_onnx.py .
# Public checkpoint (revision 8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a),
# sha-gated so a moved/rewritten upstream file fails the build.
# NOTE: mkdir -p ckpt is required — curl -o does NOT create parent dirs
# (error 23 "Failed to open the file ... No such file or directory").
# All three files must live INSIDE ckpt/ — from_pretrained('ckpt') finds
# weights only in the snapshot dir, not alongside it.
RUN mkdir -p ckpt \
    && curl -fL --retry 5 --retry-delay 5 --retry-all-errors -o ckpt/pytorch_model.bin \
        'https://huggingface.co/laion/clap-htsat-unfused/resolve/8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a/pytorch_model.bin' \
    && echo '1cd3c601bc4afe0fa87be3de4c13dd2cfadd249fac1e29acf74a9b296c3219bb  ckpt/pytorch_model.bin' | sha256sum -c - \
    && curl -fL --retry 5 --retry-delay 5 --retry-all-errors -o ckpt/config.json \
        'https://huggingface.co/laion/clap-htsat-unfused/resolve/8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a/config.json' \
    && echo '9efb9557bc804f2ca6e394486af2e45dfed0b18554909735a99c6220b84e4288  ckpt/config.json' | sha256sum -c - \
    && curl -fL --retry 5 --retry-delay 5 --retry-all-errors -o ckpt/preprocessor_config.json \
        'https://huggingface.co/laion/clap-htsat-unfused/resolve/8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a/preprocessor_config.json' \
    && echo '9739f58296aa6f9ac18008fd0150fb2649bc554985fbde86d0a4041c882ac753  ckpt/preprocessor_config.json' | sha256sum -c -
RUN python3 export_onnx.py --src ckpt --out hf_audio.onnx \
    && echo '37df17afb9881569c4f50e5b691167aa54586418059701a74a54934514969972  hf_audio.onnx' | sha256sum -c - \
    && echo '[builder] hf_audio.onnx exported and sha-verified'

# ============================================================
# MUSICNN MODELS (vendored ONNX + reference answers)
# MusiCNN and its ten heads ship as converted ONNX checked into the repo
# (services/audio-analyzer/models/), together with the reference answers
# recorded from the validated pipeline. The build gate below runs the vendored
# graphs on this image's own ONNX Runtime and fails unless they answer within
# 1e-4 of the reference pass -- a tampered or drifted weights file fails the
# build. The frozen TensorFlow originals (pb/) and the converter
# (convert_musicnn.py) stay in the repo so anyone can re-derive the ONNX and
# re-verify; they are no longer part of any image build.

# Node.js comes from the official Debian 13 image; only the runtime and npm
# are copied into the Python base below.
FROM node:24-trixie-slim AS node-runtime

# Debian 13 (trixie) base. Debian 12 carried hundreds of HIGH advisories
# without a fix (FFmpeg 5.1 and friends); Debian 13 ships current versions.
# The audio analyzer stays on Python 3.11: NumPy 1.24.4, SciPy 1.10.1 and
# pandas 2.0.3 -- the versions Essentia, MusiCNN and CLAP parity were
# validated with -- have no wheels for Debian 13's Python 3.13.
FROM python:3.11-slim-trixie

COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node
COPY --from=node-runtime /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
    && node --version && npm --version

# Point-release the base layer before anything is installed: the base image
# digest on the build cache can predate the current Debian security updates.
# This layer is kept on the build cache for as long as the base image digest stays the same, so a
# Debian security update published since then is not picked up by itself. Set the date below to
# today's when the image scan reports a fix that this layer does not have yet.
ARG DEBIAN_SECURITY_REFRESH=2026-12-28
RUN echo "Debian security updates as of ${DEBIAN_SECURITY_REFRESH}" \
    && apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* && apt-get update

# Add the PostgreSQL 16 repository (Debian 13 ships PostgreSQL 17 by default;
# existing /data volumes are PostgreSQL 16 clusters).
# CI runners occasionally receive truncated HTTP/2 key responses (curl 18).
# Download with HTTP/1.1 and bounded retries, THEN verify the whole response
# before passing it to gpg. Do not mask curl failures behind a shell pipeline.
# The codename comes from /etc/os-release: lsb-release would pull in Debian's
# own Python 3.13 (20 scanner findings) next to the image's Python 3.11.
RUN apt-get install -y --no-install-recommends \
    gnupg curl ca-certificates && \
    . /etc/os-release && \
    echo "deb http://apt.postgresql.org/pub/repos/apt ${VERSION_CODENAME}-pgdg main" > /etc/apt/sources.list.d/pgdg.list && \
    curl --http1.1 --fail --silent --show-error --location \
      --retry 6 --retry-delay 3 --retry-all-errors \
      --connect-timeout 20 --max-time 120 \
      --output /tmp/postgresql-pgdg-key.asc \
      https://www.postgresql.org/media/keys/ACCC4CF8.asc && \
    test -s /tmp/postgresql-pgdg-key.asc && \
    gpg --batch --dearmor -o /etc/apt/trusted.gpg.d/postgresql.gpg /tmp/postgresql-pgdg-key.asc && \
    rm /tmp/postgresql-pgdg-key.asc && \
    apt-get update

# Install system dependencies including Python for audio analysis
# pgvector pinned to the 0.8.x series (0.8.6 verified running): ef_search /
# iterative_scan behaviour is version-sensitive and an unpinned PGDG package
# floats across releases on rebuild.
RUN apt-get install -y --no-install-recommends \
    postgresql-16 \
    postgresql-contrib-16 \
    postgresql-16-pgvector=0.8.* \
    redis-server \
    ffmpeg \
    libchromaprint-tools \
    tini \
    openssl \
    bash \
    gosu \
    # Existing PostgreSQL 16 /data volumes may have been initialized with
    # en_US.utf8. The runtime must provide that exact libc locale before
    # starting the migrated database, not silently change database collations.
    locales \
    # Node.js runtime library (the official node binary links libstdc++)
    libstdc++6 \
    # Build tools (needed for some Python packages). The audio analyzer uses
    # the image's own Python 3.11 in /usr/local, which includes its headers.
    build-essential \
    pkg-config \
    # Essentia source build: headers for the build, runtime libs kept after purge
    libeigen3-dev \
    libfftw3-dev \
    libyaml-dev \
    libsamplerate0-dev \
    libfftw3-single3 \
    libsamplerate0 \
    libyaml-0-2 \
    && sed -i 's/^# *en_US.UTF-8 UTF-8/en_US.UTF-8 UTF-8/' /etc/locale.gen \
    && locale-gen en_US.UTF-8 \
    && locale -a | grep -Fxq 'en_US.utf8' \
    && rm -rf /var/lib/apt/lists/*

# Supervisor from PyPI on the image's Python 3.11, pinned by hash. Debian's
# package depends on Debian's Python 3.13, a second interpreter the image
# does not otherwise need. 4.3.0 loads its plugins through importlib, so the
# runtime stays free of setuptools. The layout matches Debian's package:
# /etc/supervisor/supervisord.conf including conf.d/*.conf, and the commands
# at /usr/bin.
RUN printf 'supervisor==4.3.0 --hash=sha256:0bcb763fddafba410f35cbde226aa7f8514b9fb82eb05a0c85f6588d1c13f8db\n' > /tmp/supervisor-requirements.txt \
    && pip3 install --no-cache-dir --break-system-packages --no-deps --require-hashes -r /tmp/supervisor-requirements.txt \
    && rm /tmp/supervisor-requirements.txt \
    && ln -s /usr/local/bin/supervisord /usr/bin/supervisord \
    && ln -s /usr/local/bin/supervisorctl /usr/bin/supervisorctl \
    && mkdir -p /etc/supervisor/conf.d /var/log/supervisor \
    && printf '%s\n' \
        '[unix_http_server]' \
        'file=/var/run/supervisor.sock' \
        'chmod=0700' \
        '' \
        '[supervisord]' \
        'logfile=/var/log/supervisor/supervisord.log' \
        'pidfile=/var/run/supervisord.pid' \
        'childlogdir=/var/log/supervisor' \
        '' \
        '[rpcinterface:supervisor]' \
        'supervisor.rpcinterface_factory = supervisor.rpcinterface:make_main_rpcinterface' \
        '' \
        '[supervisorctl]' \
        'serverurl=unix:///var/run/supervisor.sock' \
        '' \
        '[include]' \
        'files = /etc/supervisor/conf.d/*.conf' \
        > /etc/supervisor/supervisord.conf \
    && supervisord --version \
    && if dpkg-query -W -f='${Status}' python3.13 2>/dev/null | grep -q 'install ok installed'; then \
        echo "Debian Python 3.13 is installed again; find what pulled it in" >&2; exit 1; fi

# Create directories
RUN groupadd --system kimaweb && useradd --system --gid kimaweb --home-dir /app/frontend --shell /usr/sbin/nologin kimaweb \
    && mkdir -p /app/backend /app/frontend /app/audio-analyzer /app/models \
    /data/postgres /data/redis /run/postgresql /var/log/supervisor \
    && chown -R postgres:postgres /data/postgres /run/postgresql

# ============================================
# AUDIO ANALYZER SETUP (Essentia AI)
# ============================================
WORKDIR /app/audio-analyzer

# Core Python dependencies -- must succeed on all architectures (AMD64 + ARM64)
RUN pip3 install --no-cache-dir --break-system-packages \
    redis \
    psycopg2-binary \
    'pgvector>=0.2.0' \
    'requests>=2.31.0' \
    # BullMQ 3.2.8 pins patched msgpack 1.2.3 (CVE-2026-114613).
    # Keep this aligned with the standalone CLAP service requirements.
    'bullmq==3.2.8' \
    'yt-dlp>=2024.12.0' \
    'msgpack==1.2.3'

# BullMQ pins semver==3.1.0 (CVE-2026-140095); install the patched 3.1.3 without
# letting pip downgrade it. Keep aligned with services/audio-analyzer-clap/requirements-overrides.txt.
RUN pip3 install --no-cache-dir --break-system-packages --no-deps 'semver==3.1.3'

# Check the pins and the Worker import before shipping either architecture.
RUN python3 -c "import importlib.metadata as m; from bullmq import Worker; assert m.version('msgpack') == '1.2.3'; assert m.version('semver') == '3.1.3'"

# ML dependencies -- ONNX Runtime for CLAP (audio + text) and MusiCNN.
# Exact versions: the sound vectors and the MusiCNN parity were validated on these, and a
# rebuild must not drift onto others (onnxruntime 1.30.0, librosa 0.11.0, soundfile 0.14.0).
# The PyTorch stack (torch/torchaudio/torchvision/laion-clap) is NOT installed:
# since v1.11.0 the shipped images run the ONNX CLAP backend (CLAP_BACKEND=onnx,
# the analyzer default) and are torch-free. The legacy torch backend remains
# available in code; restore it with services/audio-analyzer-clap/requirements-torch.txt.
# The runtime no longer installs transformers. An Apache-licensed subset
# of the validated NumPy mel functions lives in audio_features_numpy.py;
# tokenizers==0.22.1 loads the hash-pinned offline RoBERTa JSON.
# The ONNX fixture/parity build gate rejects altered audio outputs.
# Build-stage ONNX export remains pinned independently (not copied to runtime).
RUN pip3 install --no-cache-dir --break-system-packages \
    'onnxruntime==1.30.0' \
    'tokenizers==0.22.1' \
    'librosa==0.11.0' \
    'soundfile==0.14.0'

# Essentia for the signal analysis and MusiCNN's input features; MusiCNN itself runs on
# ONNX Runtime, so no TensorFlow is installed. Essentia publishes Linux wheels for
# x86_64 only: it is built from source at the dev1389 pin (upstream commit 36ec3d92)
# on every architecture, so amd64 and arm64 run the same build. The source build
# matches the wheel's answers to 1e-6 on library tracks; the gate below proves it
# works on this image before anything ships. A failed build here fails the image.
RUN pip3 install --no-cache-dir --break-system-packages 'numpy==1.24.4' 'six' 'pyyaml' \
    && curl -fsSL --retry 5 -o /tmp/essentia.tar.gz \
        'https://github.com/MTG/essentia/archive/36ec3d929402d491cbbb1120c54631e8c205b0ff.tar.gz' \
    && mkdir /tmp/essentia-src && tar xzf /tmp/essentia.tar.gz -C /tmp/essentia-src --strip-components=1 \
    && cd /tmp/essentia-src \
    && python3 waf configure --mode=release --with-python \
    && python3 waf -j"$(nproc)" \
    && python3 waf install \
    && ldconfig \
    && LIB="$(python3 -c 'import sysconfig; print(sysconfig.get_path("purelib"))')" \
    && if [ -d /usr/local/lib/python3/dist-packages/essentia ] && [ ! -e "$LIB/essentia" ]; then \
        mv /usr/local/lib/python3/dist-packages/essentia "$LIB/"; fi \
    && python3 -c 'import essentia; print("essentia importable:", essentia.__version__)' \
    && cd / && rm -rf /tmp/essentia-src /tmp/essentia.tar.gz

# numpy 1.24.4 is what Essentia, the MusiCNN gate and the CLAP parity were validated with.
# Force exact wheel versions to avoid resolver drift leaving incompatible pandas/scipy.
RUN pip3 uninstall --break-system-packages -y pandas scipy numpy || true \
    && pip3 install --no-cache-dir --break-system-packages --force-reinstall \
    'numpy==1.24.4' \
    'scipy==1.10.1' \
    'pandas==2.0.3'

# Fail fast during build if the CLAP ONNX runtime stack imports cleanly.
RUN python3 -c "import numpy, scipy, pandas, onnxruntime, librosa, tokenizers; print(f'CLAP ONNX deps OK: ort={onnxruntime.__version__} tokenizers={tokenizers.__version__} numpy={numpy.__version__}')" 

# Cleanup. setuptools and wheel are build tools from the Python base image
# (setuptools vendors an old jaraco.context); nothing imports them at run time,
# and the MusiCNN and CLAP gates below run without them.
RUN pip3 uninstall --break-system-packages -y setuptools wheel \
    && if python3 -c "import setuptools" 2>/dev/null; then echo "setuptools still importable" >&2; exit 1; fi
RUN pip cache purge \
    && find /usr -name "*.pyc" -delete \
    && find /usr -name "__pycache__" -type d -exec rm -rf {} + 2>/dev/null || true

# MusiCNN and its heads as vendored ONNX, checked on this image's own ONNX
# Runtime against the vendored reference answers. The answers stay in the image:
# the analyzer checks its GPU session against them at every start.
COPY services/audio-analyzer/models/ /app/models/
COPY services/audio-analyzer/convert_musicnn.py services/audio-analyzer/musicnn_onnx.py /tmp/musicnn-gate/
RUN cd /tmp/musicnn-gate && python3 convert_musicnn.py gate /app/models /app/models/musicnn-answers.npz \
    && rm -rf /tmp/musicnn-gate

# analyzer.py imports classifier and musicnn_onnx at load.
COPY services/audio-analyzer/analyzer.py services/audio-analyzer/classifier.py services/audio-analyzer/musicnn_onnx.py services/audio-analyzer/dj_cues.py services/audio-analyzer-clap/gpu_switch.py /app/audio-analyzer/

# ============================================
# CLAP ANALYZER SETUP (Vibe Similarity)
# ============================================
WORKDIR /app/audio-analyzer-clap

# Copy the CLAP analyzer -- BOTH runtime modules. analyzer.py imports
# onnx_backend at module load (unconditional), so an image that copies only
# analyzer.py cannot start its CLAP analyzer at all: it dies with
# "ModuleNotFoundError: No module named 'onnx_backend'" before doing any work.
# verify_runtime.py + test_fixtures ride along for the build-time parity gate.
COPY services/audio-analyzer-clap/analyzer.py /app/audio-analyzer-clap/
COPY services/audio-analyzer-clap/onnx_backend.py /app/audio-analyzer-clap/
COPY services/audio-analyzer-clap/clap_mel.py services/audio-analyzer-clap/audio_features_numpy.py /app/audio-analyzer-clap/
# Preserve the upstream Apache-2.0 license alongside shipped vendored code.
COPY services/audio-analyzer-clap/LICENSE.huggingface-transformers-apache-2.0 /app/audio-analyzer-clap/
COPY services/audio-analyzer-clap/verify_runtime.py /app/audio-analyzer-clap/
COPY services/audio-analyzer-clap/gpu_runtime.py services/audio-analyzer-clap/gpu_switch.py /app/audio-analyzer-clap/
COPY services/audio-analyzer-clap/gpu_env.sh /app/audio-analyzer-clap/
RUN chmod +x /app/audio-analyzer-clap/gpu_env.sh
COPY services/audio-analyzer-clap/test_fixtures/ /app/audio-analyzer-clap/test_fixtures/

# Prove the analyzer is importable in the image, so a missing file fails the
# build instead of shipping a dead analyzer. Needs no model weights.
RUN cd /app/audio-analyzer-clap &&     python3 -c "import onnx_backend; print('[CLAP] onnx_backend importable')"

# ============================================================
# CLAP ONNX WEIGHTS -- PUBLIC SOURCES ONLY, SHA-GATED
#
# hf_audio.onnx comes from the builder stage (deterministic export of the
# public laion/clap-htsat-unfused checkpoint, revision 8fa0f1c6..., sha-gated
# there). text_model.onnx is byte-identical to Xenova/clap-htsat-unfused's
# public ONNX text export (sha 6df7c51f...). The graph has no attention-mask
# input, so onnx_backend encodes each prompt unpadded; that matches the masked
# HF text embedding (test_text_parity.py).
# A tampered or moved upstream file FAILS THE BUILD on checksum mismatch.
RUN mkdir -p /app/audio-analyzer-clap/models \
    && curl -fL --retry 5 --retry-delay 5 --retry-all-errors --connect-timeout 30 --speed-limit 1024 --speed-time 60 \
        -o /app/audio-analyzer-clap/models/text_model.onnx \
        'https://huggingface.co/Xenova/clap-htsat-unfused/resolve/main/onnx/text_model.onnx' \
    && echo '6df7c51f2d78e236a03f2b816e613d538c815639d13644fe7c2124f439da9648  /app/audio-analyzer-clap/models/text_model.onnx' | sha256sum -c - \
    && ls -lh /app/audio-analyzer-clap/models/
COPY --from=clap-onnx-builder /build/hf_audio.onnx /app/audio-analyzer-clap/models/hf_audio.onnx

# ============================================================
# OFFLINE HUGGINGFACE CACHE (boot without network)
# The runtime lazily loads two HF artifacts at first use:
#   clap_mel.ClapMelExtractor (reads the laion preprocessor_config.json only)
#   RobertaTokenizer.from_pretrained('roberta-base')  (text tokenizer)
# Without a baked cache the first embedding requires huggingface.co to be up.
# Pin the exact revisions; sha-gate every file. Store the cache directly at
# its final non-root-readable path to avoid copying it into an additional layer.
RUN LAION='https://huggingface.co/laion/clap-htsat-unfused/resolve/8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a' \
    && ROB='https://huggingface.co/roberta-base/resolve/e2da8e2f811d1448a5b465c236feacd80ffbac7b' \
    && LDIR='/app/nonroot-hf/hub/models--laion--clap-htsat-unfused' \
    && RDIR='/app/nonroot-hf/hub/models--roberta-base' \
    && mkdir -p "$LDIR/snapshots/8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a" "$LDIR/refs" \
              "$RDIR/snapshots/e2da8e2f811d1448a5b465c236feacd80ffbac7b" "$RDIR/refs" \
    && printf '%s' '8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a' > "$LDIR/refs/main" \
    && printf '%s' 'e2da8e2f811d1448a5b465c236feacd80ffbac7b' > "$RDIR/refs/main" \
    && curl -fsSL --retry 5 --retry-all-errors -o "$LDIR/snapshots/8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a/preprocessor_config.json" "$LAION/preprocessor_config.json" \
    && echo '9739f58296aa6f9ac18008fd0150fb2649bc554985fbde86d0a4041c882ac753  '"$LDIR"'/snapshots/8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a/preprocessor_config.json' | sha256sum -c - \
    && LS="$LDIR/snapshots/8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a" RS="$RDIR/snapshots/e2da8e2f811d1448a5b465c236feacd80ffbac7b" \
    && curl -fsSL --retry 5 --retry-all-errors -o "$RS/vocab.json" "$ROB/vocab.json" \
    && echo '9e7f63c2d15d666b52e21d250d2e513b87c9b713cfa6987a82ed89e5e6e50655  '"$RS"'/vocab.json' | sha256sum -c - \
    && curl -fsSL --retry 5 --retry-all-errors -o "$RS/merges.txt" "$ROB/merges.txt" \
    && echo '1ce1664773c50f3e0cc8842619a93edc4624525b728b188a9e0be33b7726adc5  '"$RS"'/merges.txt' | sha256sum -c - \
    && curl -fsSL --retry 5 --retry-all-errors -o "$RS/tokenizer.json" "$ROB/tokenizer.json" \
    && echo '847bbeab6174d66a88898f729d52fa8d355fafe1bea101cf960dd404581df70e  '"$RS"'/tokenizer.json' | sha256sum -c - \
    && curl -fsSL --retry 5 --retry-all-errors -o "$RS/tokenizer_config.json" "$ROB/tokenizer_config.json" \
    && echo '994f46754c5bf4014f1aa92d34b1374319c3a6b3f702105cd5b742beaecd18ce  '"$RS"'/tokenizer_config.json' | sha256sum -c -

# ============================================================
# BUILD-TIME PARITY GATE
# Embed the tracked fixtures through the image's own runtime stack (offline --
# HF_HUB_OFFLINE=1 proves the baked cache suffices) and require cosine
# >= 0.999 against expected_onnx_embeddings.npy, which was produced by the
# VALIDATED pipeline. Any preprocessing/toolchain drift fails the build.
# Also exercises the text encoder end to end.
RUN cd /app/audio-analyzer-clap \
    && HF_HOME=/app/nonroot-hf HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 \
       CLAP_ROBERTA_TOKENIZER_JSON=/app/nonroot-hf/hub/models--roberta-base/snapshots/e2da8e2f811d1448a5b465c236feacd80ffbac7b/tokenizer.json \
       python3 verify_runtime.py

# Create database readiness check script
RUN cat > /app/wait-for-db.sh << 'EOF'
#!/bin/bash
TIMEOUT=${1:-120}
COUNTER=0

echo "[wait-for-db] Waiting for Redis and database schema (timeout: ${TIMEOUT}s)..."

# Wait for Redis to finish loading
echo "[wait-for-db] Checking Redis readiness..."
REDIS_COUNTER=0
while [ $REDIS_COUNTER -lt $TIMEOUT ]; do
    if redis-cli -h localhost ping 2>/dev/null | grep -q PONG; then
        echo "[wait-for-db] ✓ Redis is ready!"
        break
    fi
    sleep 1
    REDIS_COUNTER=$((REDIS_COUNTER + 1))
done

if [ $REDIS_COUNTER -ge $TIMEOUT ]; then
    echo "[wait-for-db] ERROR: Redis not ready after ${TIMEOUT}s"
    echo "[wait-for-db] Possible causes include disk full, unreadable /data/redis, or corrupt AOF."
    echo "[wait-for-db] Read-only AOF diagnostic (never modifies persistent files):"
    if [ "$(id -u)" -eq 0 ]; then
        gosu redis /bin/sh /app/redis-aof-diagnostics.sh || true
    else
        /bin/sh /app/redis-aof-diagnostics.sh || true
    fi
    echo "[wait-for-db] Check Redis logs and docs/redis-recovery.md; never auto-repair AOF."
    exit 1
fi

# Quick check for schema ready flag
if [ -f /data/.schema_ready ]; then
    echo "[wait-for-db] Schema ready flag found, verifying connection..."
fi

while [ $COUNTER -lt $TIMEOUT ]; do
    if PGPASSWORD="$(cat /data/secrets/database_password)" psql -h localhost -U kima -d kima -c "SELECT 1 FROM \"Track\" LIMIT 1" > /dev/null 2>&1; then
        echo "[wait-for-db] ✓ Database is ready and schema exists!"
        exit 0
    fi
    
    if [ $((COUNTER % 15)) -eq 0 ]; then
        echo "[wait-for-db] Still waiting... (${COUNTER}s elapsed)"
    fi
    
    sleep 1
    COUNTER=$((COUNTER + 1))
done

echo "[wait-for-db] ERROR: Database schema not ready after ${TIMEOUT}s"
echo "[wait-for-db] Listing available tables:"
PGPASSWORD="$(cat /data/secrets/database_password)" psql -h localhost -U kima -d kima -c "\dt" 2>&1 || echo "Could not list tables"
exit 1
EOF

COPY backend/redis-aof-diagnostics.sh /app/redis-aof-diagnostics.sh
RUN chmod 755 /app/redis-aof-diagnostics.sh
RUN chmod +x /app/wait-for-db.sh && \
    sed -i 's/\r$//' /app/wait-for-db.sh

# ============================================
# BACKEND BUILD
# ============================================
WORKDIR /app/backend

# Install, generate Prisma client, build and prune in one layer. Otherwise
# development dependencies remain in earlier layers after npm prune.
COPY backend/package*.json ./
COPY backend/prisma ./prisma/
COPY backend/src ./src
COPY backend/tsconfig.json ./
RUN npm ci \
    && npx prisma generate \
    && npm run build \
    && npm prune --production \
    && npm cache clean --force \
    && rm -rf src tests __tests__ tsconfig*.json

COPY backend/docker-entrypoint.sh ./

# Create log directory (cache will be in /data volume)
RUN mkdir -p /app/backend/logs

# ============================================
# FRONTEND BUILD
# ============================================
WORKDIR /app/frontend

# Copy frontend package files and install dependencies
COPY frontend/package*.json ./

# Copy frontend source and build
COPY frontend/ ./

# Build Next.js (production)
# MALLOC_ARENA_MAX=1 reduces mmap arena churn during build.
# Build needs 2GB for tsc; runtime stays at 512MB (set in supervisor config).
ENV NEXT_PUBLIC_BACKEND_URL=http://127.0.0.1:3006

# Marks a non-release build in the UI, so a screenshot or a bug report says
# which channel the image came from. The pre-release workflow passes "preview";
# a tagged release passes nothing and renders a bare version number.
ARG NEXT_PUBLIC_BUILD_TYPE=""
ENV NEXT_PUBLIC_BUILD_TYPE=${NEXT_PUBLIC_BUILD_TYPE}

# Drop dev dependencies after the build: the runtime needs only next + react,
# and the dev tree ships advisories the app never executes (the braces chain).
# Install, build and prune in a single layer so build-only npm packages
# never persist in an earlier layer of the final all-in-one image.
# This intentionally trades some Docker dependency-cache reuse for smaller images.
RUN npm ci \
    && MALLOC_ARENA_MAX=1 NODE_OPTIONS="--max-old-space-size=2048" npm run build \
    && npm prune --omit=dev && npm cache clean --force \
    && chown -R kimaweb:kimaweb /app/frontend/.next

# ============================================
# SECURITY HARDENING
# ============================================
# Remove dangerous tools and build dependencies AFTER all builds are complete
# Keep: bash (supervisor), gosu (postgres user switching), python3 (audio analyzer)
# npm/npx are build-time tools: the node image ships its own copy at
# /usr/local/lib/node_modules/npm, and trivy scored that tree CRITICAL (tar,
# undici, ip-address). Nothing in the running app may invoke npm — the
# supervisor launches node/next/prisma directly — so the tree is deleted.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
        /usr/local/bin/yarn /usr/local/bin/yarnpkg 2>/dev/null || true && \
    # curl and gnupg were only needed to fetch and unpack the PostgreSQL repository key. Deleting the
    # curl binary left both packages, and everything they pull in (libcurl, gpg, dirmngr, gpgsm,
    # keyboxd, pinentry and their libraries), installed and reported by every image scan. Purged as
    # packages, and without "|| true": a purge that fails must fail the build, not ship compilers.
    apt-get purge -y --auto-remove build-essential pkg-config \
        libeigen3-dev libfftw3-dev libyaml-dev libsamplerate0-dev curl gnupg && \
    for left in gcc g++ make curl gnupg gpg dirmngr; do \
        if dpkg-query -W -f='${Status}' "$left" 2>/dev/null | grep -q "install ok installed"; then \
            echo "FATAL: $left is still installed in the final image"; exit 1; \
        fi; \
    done && \
    rm -f /usr/bin/wget /bin/wget 2>/dev/null || true && \
    rm -f /usr/bin/curl /bin/curl 2>/dev/null || true && \
    rm -f /usr/bin/nc /bin/nc /usr/bin/ncat /usr/bin/netcat 2>/dev/null || true && \
    rm -f /usr/bin/ftp /usr/bin/tftp /usr/bin/telnet 2>/dev/null || true && \
    rm -rf /var/lib/apt/lists/*

# Application processes use private, non-root identities. The initial
# database bootstrap and root Supervisor remain privileged. Root-generated
# credentials are read by the launcher before dropping the service UID.
RUN groupadd --system kimabackend \
    && useradd --system --gid kimabackend --create-home --home-dir /home/kimabackend --shell /usr/sbin/nologin kimabackend \
    && groupadd --system kimaaudio \
    && useradd --system --gid kimaaudio --create-home --home-dir /home/kimaaudio --shell /usr/sbin/nologin kimaaudio \
    && groupadd --system kimaruntime \
    && usermod -a -G kimaruntime kimabackend \
    && usermod -a -G kimaruntime kimaaudio \
    && mkdir -p /home/kimaaudio/.cache/numba /home/kimabackend/.cache/numba \
    && chown -R root:root /app/nonroot-hf \
    && chmod -R a+rX,go-w /app/nonroot-hf \
    && chown -R kimaaudio:kimaaudio /home/kimaaudio \
    && chown -R kimabackend:kimabackend /home/kimabackend \
    && chmod 750 /home/kimaaudio /home/kimabackend
# The tokenizer cache is public, pinned and read-only; never widen /root.
ENV HF_HOME=/app/nonroot-hf \
    HF_HUB_OFFLINE=1 \
    TRANSFORMERS_OFFLINE=1 \
    CLAP_ROBERTA_TOKENIZER_JSON=/app/nonroot-hf/hub/models--roberta-base/snapshots/e2da8e2f811d1448a5b465c236feacd80ffbac7b/tokenizer.json
COPY runtime/nonroot_services.py /app/nonroot-services.py
RUN chmod 644 /app/nonroot-services.py \
    && gosu kimaaudio test -r "$CLAP_ROBERTA_TOKENIZER_JSON" \
    && gosu kimabackend test -r "$CLAP_ROBERTA_TOKENIZER_JSON" \
    && gosu kimaaudio test -w /home/kimaaudio/.cache/numba \
    && gosu kimabackend test -w /home/kimabackend/.cache/numba

# ============================================
# CONFIGURATION
# ============================================
WORKDIR /app

# Copy healthcheck script
COPY backend/healthcheck-stack.js /app/healthcheck.js

# The AIO supervisor needs database/session credentials for backend startup.
# Do not pass those inherited values into postgres, redis, frontend, or the
# audio analyzers (the analyzers need DATABASE_URL only).
RUN cat > /app/strip-aio-service-secrets.sh << 'EOF'
#!/bin/sh
set -eu
case "${1:-}" in
    --no-db) unset DATABASE_URL; shift ;;
    --keep-db) shift ;;
    *) echo "Invalid AIO service environment mode" >&2; exit 64 ;;
esac
unset SESSION_SECRET SETTINGS_ENCRYPTION_KEY ADMIN_RESET_PASSWORD DB_PASSWORD
exec "$@"
EOF
RUN chmod 755 /app/strip-aio-service-secrets.sh

# Create supervisord config - logs to stdout/stderr for Docker visibility
RUN cat > /etc/supervisor/conf.d/kima.conf << 'EOF'
[supervisord]
nodaemon=true
logfile=/dev/null
logfile_maxbytes=0
pidfile=/var/run/supervisord.pid
user=root

[program:postgres]
command=/app/strip-aio-service-secrets.sh --no-db /usr/lib/postgresql/16/bin/postgres -D /data/postgres -c listen_addresses=localhost
user=postgres
autostart=true
autorestart=true
stdout_logfile=/dev/stdout
stdout_logfile_maxbytes=0
stderr_logfile=/dev/stderr
stderr_logfile_maxbytes=0
priority=10
# Fast shutdown: end the sessions, write everything, stop. The default (TERM) waits for every client to
# leave by itself, and the container was killed before that, so each stop ended in crash recovery.
stopsignal=INT
stopwaitsecs=30

[program:redis]
command=/app/strip-aio-service-secrets.sh --no-db /usr/bin/redis-server --bind 127.0.0.1 -::1 --protected-mode yes --dir /data/redis --appendonly yes
user=redis
autostart=true
autorestart=true
stdout_logfile=/dev/stdout
stdout_logfile_maxbytes=0
stderr_logfile=/dev/stderr
stderr_logfile_maxbytes=0
priority=20
stopwaitsecs=20

[program:backend]
command=/bin/bash -c "/app/wait-for-db.sh 120 && cd /app/backend && node dist/index.js"
environment=TZ="UTC"
autostart=true
autorestart=true
startretries=3
startsecs=10
stdout_logfile=/dev/stdout
stdout_logfile_maxbytes=0
stderr_logfile=/dev/stderr
stderr_logfile_maxbytes=0
directory=/app/backend
priority=30
# The command is a shell that starts node: signal the whole group, or only the shell hears the stop.
stopasgroup=true
killasgroup=true
stopwaitsecs=10

[program:frontend]
# Web UI serves port 3030 but does not require root. Its generated Next cache is owned by kimaweb.
user=kimaweb
command=/app/strip-aio-service-secrets.sh --no-db /bin/bash -c "sleep 10 && cd /app/frontend && exec node node_modules/next/dist/bin/next start -H 0.0.0.0 -p 3030"
autostart=true
autorestart=true
stdout_logfile=/dev/stdout
stdout_logfile_maxbytes=0
stderr_logfile=/dev/stderr
stderr_logfile_maxbytes=0
environment=NODE_ENV="production",BACKEND_URL="http://localhost:3006",PORT="3030",MALLOC_ARENA_MAX="1",NODE_OPTIONS="--max-old-space-size=512",TZ="UTC"
priority=40

[program:audio-analyzer]
command=/app/strip-aio-service-secrets.sh --keep-db /bin/bash -c "/app/wait-for-db.sh 120 && cd /app/audio-analyzer && KIMA_GPU_FOR=analysis /app/audio-analyzer-clap/gpu_env.sh python3 analyzer.py"
autostart=true
autorestart=true
startretries=3
startsecs=10
stdout_logfile=/dev/stdout
stdout_logfile_maxbytes=0
stderr_logfile=/dev/stderr
stderr_logfile_maxbytes=0
environment=REDIS_URL="redis://localhost:6379",MUSIC_PATH="/music",MAX_ANALYZE_SECONDS="90",BRPOP_TIMEOUT="5",MODEL_IDLE_TIMEOUT="300",NUM_WORKERS="2",THREADS_PER_WORKER="1"
priority=50
stopasgroup=true
killasgroup=true
stopwaitsecs=8

[program:audio-analyzer-clap]
command=/app/strip-aio-service-secrets.sh --keep-db /bin/bash -c "/app/wait-for-db.sh 120 && cd /app/audio-analyzer-clap && ./gpu_env.sh python3 analyzer.py"
autostart=true
autorestart=true
startretries=3
startsecs=30
stdout_logfile=/dev/stdout
stdout_logfile_maxbytes=0
stderr_logfile=/dev/stderr
stderr_logfile_maxbytes=0
environment=REDIS_URL="redis://localhost:6379",MUSIC_PATH="/music",BACKEND_URL="http://localhost:3006",MODEL_IDLE_TIMEOUT="300"
priority=60
stopasgroup=true
killasgroup=true
stopwaitsecs=8
EOF

# Fix Windows line endings in supervisor config
RUN sed -i 's/\r$//' /etc/supervisor/conf.d/kima.conf

# Create startup script with root check
RUN cat > /app/start.sh << 'EOF'
#!/bin/bash
set -e

# AIO startup requires root for persistent volume preparation and the initial
# PostgreSQL role/migration bootstrap. Supervisord drops privileges for the
# frontend, PostgreSQL and Redis. This build also drops backend/analyzer UIDs.

echo ""
echo "============================================================"
echo "  Kima - Premium Self-Hosted Music Server"
echo ""
echo "  Features:"
echo "    - AI-Powered Vibe Matching (Essentia ML)"
echo "    - Smart Playlists & Mood Detection"
echo "    - High-Quality Audio Streaming"
echo ""
echo "  Security:"
echo "    - Hardened container (no wget/curl/nc)"
echo "    - Auto-generated encryption keys"
echo "============================================================"
echo ""

# Find PostgreSQL binaries (version may vary)
PG_BIN=$(find /usr/lib/postgresql -name "bin" -type d | head -1)
if [ -z "$PG_BIN" ]; then
    echo "ERROR: PostgreSQL binaries not found!"
    exit 1
fi
echo "Using PostgreSQL from: $PG_BIN"

# Prepare data directories (bind-mount safe)
echo "Preparing data directories..."
mkdir -p /data/postgres /data/redis /run/postgresql

if id postgres >/dev/null 2>&1; then
    chown -R postgres:postgres /data/postgres /run/postgresql 2>/dev/null || true
    chmod 700 /data/postgres 2>/dev/null || true
    if ! gosu postgres test -w /data/postgres; then
        POSTGRES_UID=$(id -u postgres)
        POSTGRES_GID=$(id -g postgres)
        echo "ERROR: /data/postgres is not writable by postgres (${POSTGRES_UID}:${POSTGRES_GID})."
        echo "If you bind-mount /data, ensure the host path is writable by that UID/GID."
        exit 1
    fi
fi

if id redis >/dev/null 2>&1; then
    chown -R redis:redis /data/redis 2>/dev/null || true
    chmod 700 /data/redis 2>/dev/null || true
    if ! gosu redis test -w /data/redis; then
        REDIS_UID=$(id -u redis)
        REDIS_GID=$(id -g redis)
        echo "ERROR: /data/redis is not writable by redis (${REDIS_UID}:${REDIS_GID})."
        echo "If you bind-mount /data, ensure the host path is writable by that UID/GID."
        exit 1
    fi
fi

# Clean up stale PID file if exists
rm -f /data/postgres/postmaster.pid 2>/dev/null || true

# Initialize PostgreSQL if not already done
if [ ! -f /data/postgres/PG_VERSION ]; then
    echo "Initializing PostgreSQL database..."
    gosu postgres $PG_BIN/initdb -D /data/postgres

    # Configure PostgreSQL
    echo "host all all 127.0.0.1/32 scram-sha-256" >> /data/postgres/pg_hba.conf
    echo "host all all ::1/128 scram-sha-256" >> /data/postgres/pg_hba.conf
    echo "listen_addresses='localhost'" >> /data/postgres/postgresql.conf
fi

# Preserve a unique AIO database credential alongside the full /data backup.
# Never regenerate it on an ordinary restart. A pre-fork volume receives one
# on first upgrade; PostgreSQL's role is then updated before Prisma starts.
mkdir -p /data/secrets
chmod 700 /data/secrets
if [ ! -f /data/secrets/database_password ]; then
    secret_tmp="$(mktemp /data/secrets/.database_password.XXXXXXXX)"
    if ! openssl rand -hex 32 > "$secret_tmp"; then
        rm -f "$secret_tmp"
        echo "FATAL: Cannot generate the database credential" >&2
        exit 1
    fi
    chmod 600 "$secret_tmp"
    mv "$secret_tmp" /data/secrets/database_password
fi
chmod 600 /data/secrets/database_password
DB_PASSWORD="$(cat /data/secrets/database_password)"
if [[ ! "$DB_PASSWORD" =~ ^[0-9a-f]{64}$ ]]; then
    echo "FATAL: Invalid persisted AIO database credential; refusing to change the database role" >&2
    exit 1
fi

# Enforce authenticated localhost PostgreSQL access ahead of legacy trust
# rules, including on restored upstream volumes. Preserve original HBA rules
# below this managed preface for diagnosis; reject all non-loopback TCP.
if ! grep -Fq '# oxygen-aio-pg-hba-guard-v1' /data/postgres/pg_hba.conf; then
    hba_tmp="$(mktemp /data/postgres/.pg_hba.conf.XXXXXXXX)"
    cat > "$hba_tmp" <<'HBA'
# oxygen-aio-pg-hba-guard-v1
local all postgres peer
local all all peer
host all all 127.0.0.1/32 scram-sha-256
host all all ::1/128 scram-sha-256
host all all 0.0.0.0/0 reject
host all all ::0/0 reject
host replication all 0.0.0.0/0 reject
host replication all ::0/0 reject
HBA
    cat /data/postgres/pg_hba.conf >> "$hba_tmp"
    chown postgres:postgres "$hba_tmp"
    chmod 600 "$hba_tmp"
    mv "$hba_tmp" /data/postgres/pg_hba.conf
fi

# Start PostgreSQL temporarily to create database and user
gosu postgres $PG_BIN/pg_ctl -D /data/postgres -o "-c listen_addresses=localhost" -w start

# Refuse to run on a database that a newer release has already migrated. Older
# code on a newer schema starts, then fails on columns that are gone, and its
# "not authenticated" answers make linked apps drop their link. This runs
# before anything below writes to the database. An image tag that moves
# backwards (a stale :latest, a typo in the version) is the usual cause.
if [ "${KIMA_ALLOW_NEWER_DATABASE:-}" != "true" ] \
    && gosu postgres psql -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'kima'" | grep -q 1 \
    && gosu postgres psql -d kima -tAc "SELECT to_regclass('public._prisma_migrations') IS NOT NULL" | grep -q t; then
    if ! applied_migrations="$(gosu postgres psql -d kima -tA -v ON_ERROR_STOP=1 -c "SELECT migration_name FROM \"_prisma_migrations\" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name")"; then
        echo "FATAL: Cannot read the database's migration history." >&2
        gosu postgres $PG_BIN/pg_ctl -D /data/postgres -w stop || true
        exit 1
    fi
    unknown_migrations=""
    while IFS= read -r applied_migration; do
        [ -n "$applied_migration" ] || continue
        [ -d "/app/backend/prisma/migrations/$applied_migration" ] || unknown_migrations="$unknown_migrations $applied_migration"
    done <<< "$applied_migrations"
    if [ -n "$unknown_migrations" ]; then
        echo "FATAL: This database was migrated by a newer Kima Hub release than this image." >&2
        echo "Migrations this image does not know:$unknown_migrations" >&2
        echo "Nothing was changed. Set the image tag back to the version you were running, or to a newer one." >&2
        echo "To go back to an older release, restore the /data backup made before the upgrade; see docs/safe-aio-updates.md." >&2
        gosu postgres $PG_BIN/pg_ctl -D /data/postgres -w stop || true
        exit 1
    fi
fi

# The C library's sort order is part of every text index. When the image's
# glibc changes (Debian 12 -> 13 moved glibc 2.36 -> 2.41), PostgreSQL records
# the old collation version and warns on every connection; indexes built under
# the old order must be rebuilt before the new version is recorded. Only
# databases whose recorded version differs are touched, so ordinary restarts
# do nothing. The data itself is never rewritten; a failure stops the start.
if ! collation_dbs="$(gosu postgres psql -d postgres -tA -v ON_ERROR_STOP=1 -c "SELECT datname FROM pg_database WHERE datallowconn AND datlocprovider = 'c' AND datcollversion IS DISTINCT FROM pg_database_collation_actual_version(oid) AND pg_database_collation_actual_version(oid) IS NOT NULL ORDER BY datname")"; then
    echo "FATAL: Cannot compare the database sort order with the C library." >&2
    exit 1
fi
while IFS= read -r collation_db; do
    [ -n "$collation_db" ] || continue
    echo "C library sort order changed for database '$collation_db'; rebuilding its indexes once..."
    if ! printf '%s\n' 'REINDEX DATABASE;' 'ALTER DATABASE :"db" REFRESH COLLATION VERSION;' \
        | gosu postgres psql -d "$collation_db" -v ON_ERROR_STOP=1 -v db="$collation_db"; then
        echo "FATAL: Rebuilding the indexes of '$collation_db' after the C library update failed." >&2
        echo "Restore the pre-upgrade /data backup or run REINDEX manually; see docs/safe-aio-updates.md." >&2
        exit 1
    fi
    echo "✓ Indexes of '$collation_db' rebuilt for the current C library"
done <<< "$collation_dbs"

# Migrate from Lidify -> Kima: rename old database and user if they exist
if gosu postgres psql -tc "SELECT 1 FROM pg_database WHERE datname = 'lidify'" | grep -q 1; then
    echo "Found legacy 'lidify' database, migrating to 'kima'..."
    # Terminate any connections to the old database
    gosu postgres psql -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'lidify' AND pid <> pg_backend_pid();" 2>/dev/null || true
    # Rename the database
    gosu postgres psql -c "ALTER DATABASE lidify RENAME TO kima;"
    echo "✓ Database renamed: lidify -> kima"
    # Rename the user if it exists
    if gosu postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname = 'lidify'" | grep -q 1; then
        gosu postgres psql -c "ALTER USER lidify RENAME TO kima;"
        echo "✓ User renamed: lidify -> kima"
    fi
fi

# Create user and database if they don't exist (fresh install)
gosu postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname = 'kima'" | grep -q 1 || \
    gosu postgres psql -c "CREATE USER kima;"
gosu postgres psql -tc "SELECT 1 FROM pg_database WHERE datname = 'kima'" | grep -q 1 || \
    gosu postgres psql -c "CREATE DATABASE kima OWNER kima;"

# Pass the generated 64-character hex value over stdin (never as a psql
# command-line argument). Reapplying the same password is restart-safe.
gosu postgres psql -d postgres -v ON_ERROR_STOP=1 >/dev/null <<SQL
ALTER ROLE kima WITH PASSWORD '$DB_PASSWORD';
SQL

# Create pgvector extension as superuser (required before migrations)
echo "Creating pgvector extension..."
gosu postgres psql -d kima -c "CREATE EXTENSION IF NOT EXISTS vector;"

# Run Prisma migrations
cd /app/backend
export DATABASE_URL="postgresql://kima:${DB_PASSWORD}@localhost:5432/kima"
echo "Running Prisma migrations..."
ls -la prisma/migrations/ || echo "No migrations directory!"

# Check if _prisma_migrations table exists (indicates previous Prisma setup)
MIGRATIONS_EXIST=$(gosu postgres psql -d kima -tAc "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = '_prisma_migrations')" 2>/dev/null || echo "f")

# Check if User table exists (indicates existing data)
USER_TABLE_EXIST=$(gosu postgres psql -d kima -tAc "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'User')" 2>/dev/null || echo "f")

# Resolve the soulseekFallback column split before migrate deploy, idempotent:
# on databases carrying legacy fake _prisma_migrations rows, deploy alone would
# skip the corrective migration. `|| true` keeps this compat step off the
# boot-critical path; the migration itself logs via RAISE NOTICE.
echo "Resolving soulseekFallback column split (idempotent)..."
gosu postgres psql -d kima -f /app/backend/prisma/migrations/20260916000000_resolve_soulseek_fallback_split/migration.sql 2>&1 || true

if [ "$MIGRATIONS_EXIST" = "t" ]; then
    # Normal migration flow - migrations table exists
    echo "Migration history found, running migrate deploy..."
    if ! node node_modules/prisma/build/index.js migrate deploy 2>&1; then
        echo "FATAL: Database migration failed! Check logs above."
        exit 1
    fi
elif [ "$USER_TABLE_EXIST" = "t" ]; then
    # Database has data but no migrations table - needs baseline
    echo "Existing database detected without migration history."
    echo "Creating baseline from current schema..."
    # Mark the init migration as already applied (baseline)
    node node_modules/prisma/build/index.js migrate resolve --applied 20251130000000_init 2>&1 || true
    # Now run any subsequent migrations
    if ! node node_modules/prisma/build/index.js migrate deploy 2>&1; then
        echo "FATAL: Migration after baseline failed!"
        exit 1
    fi
else
    # Fresh database - run migrations normally
    echo "Fresh database detected, running initial migrations..."
    if ! node node_modules/prisma/build/index.js migrate deploy 2>&1; then
        echo "FATAL: Initial migration failed. Check database connection and schema."
        exit 1
    fi
fi
echo "✓ Migrations completed successfully"

# Verify schema exists before starting services
echo "Verifying database schema..."
if ! gosu postgres psql -d kima -c "SELECT 1 FROM \"Track\" LIMIT 1" >/dev/null 2>&1; then
    echo "FATAL: Track table does not exist after migration!"
    echo "Database schema verification failed. Container will exit."
    exit 1
fi
echo "✓ Schema verification passed"

# Create flag file for wait-for-db.sh
touch /data/.schema_ready
echo "✓ Schema ready flag created"

# Stop PostgreSQL (supervisord will start it)
gosu postgres $PG_BIN/pg_ctl -D /data/postgres -w stop

# Create persistent cache directories in /data volume
mkdir -p /data/cache/covers /data/cache/transcodes /data/secrets

# Load or generate persistent secrets
if [ -f /data/secrets/session_secret ]; then
    SESSION_SECRET=$(cat /data/secrets/session_secret)
    echo "Loaded existing SESSION_SECRET"
else
    SESSION_SECRET=$(openssl rand -hex 32)
    echo "$SESSION_SECRET" > /data/secrets/session_secret
    chmod 600 /data/secrets/session_secret
    echo "Generated and saved new SESSION_SECRET"
fi

if [ -f /data/secrets/encryption_key ]; then
    SETTINGS_ENCRYPTION_KEY=$(cat /data/secrets/encryption_key)
    echo "Loaded existing SETTINGS_ENCRYPTION_KEY"
else
    SETTINGS_ENCRYPTION_KEY=$(openssl rand -hex 32)
    echo "$SETTINGS_ENCRYPTION_KEY" > /data/secrets/encryption_key
    chmod 600 /data/secrets/encryption_key
    echo "Generated and saved new SETTINGS_ENCRYPTION_KEY"
fi

# Write environment file for backend
cat > /app/backend/.env << ENVEOF
NODE_ENV=production
DATABASE_URL=postgresql://kima:${DB_PASSWORD}@localhost:5432/kima
REDIS_URL=redis://localhost:6379
# The AIO frontend proxies API requests to loopback; do not expose the backend on container networks.
HOST=127.0.0.1
PORT=3006
MUSIC_PATH=/music
TRANSCODE_CACHE_PATH=/data/cache/transcodes
SESSION_SECRET=$SESSION_SECRET
SETTINGS_ENCRYPTION_KEY=$SETTINGS_ENCRYPTION_KEY
DISABLE_CLAP=${DISABLE_CLAP:-}
ENVEOF
chmod 600 /app/backend/.env

# Optionally disable CLAP audio analyzer (for low-memory deployments)
if [ "${DISABLE_CLAP:-false}" = "true" ] || [ "${DISABLE_CLAP:-0}" = "1" ]; then
    python3 -c "
import re
conf = open('/etc/supervisor/conf.d/kima.conf').read()
conf = re.sub(
    r'(\[program:audio-analyzer-clap\][^\[]*autostart=)true',
    r'\g<1>false',
    conf,
    flags=re.DOTALL
)
open('/etc/supervisor/conf.d/kima.conf', 'w').write(conf)
"
    echo "CLAP audio analyzer disabled (DISABLE_CLAP=${DISABLE_CLAP})"
fi

python3 /app/nonroot-services.py configure
echo "Starting Kima..."
exec env \
    NODE_ENV=production \
    DATABASE_URL="$DATABASE_URL" \
    SESSION_SECRET="$SESSION_SECRET" \
    SETTINGS_ENCRYPTION_KEY="$SETTINGS_ENCRYPTION_KEY" \
    /usr/bin/supervisord -c /etc/supervisor/supervisord.conf
EOF

# Fix Windows line endings (CRLF -> LF) and make executable
RUN sed -i 's/\r$//' /app/start.sh && chmod +x /app/start.sh

# Expose ports
EXPOSE 3030

# Health check using Node.js (no wget)
HEALTHCHECK --interval=30s --timeout=10s --start-period=300s --retries=3 \
    CMD ["node", "/app/healthcheck.js"]

# Volumes
VOLUME ["/music", "/data"]

# Use tini for proper signal handling
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["/app/start.sh"]
