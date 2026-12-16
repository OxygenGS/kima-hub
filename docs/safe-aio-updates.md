# Safe AIO updates and rollback — Docker Compose / Dockge

This guide covers OxygenGS Kima Hub **all-in-one (AIO)** installs with a Docker **named volume** mounted at /data. It is not a ready-made procedure for multi-container stacks or custom host-directory bind mounts. Backups can contain user data, account credentials and encryption/session secrets: protect them accordingly.

**Warning:** upgrading the image can migrate the database automatically. Changing back to the old Docker image does NOT undo a database migration. Never point an old image at a migrated /data volume.

## Before touching the installation

1. Read the [published release notes](https://github.com/OxygenGS/kima-hub/releases) and choose an explicit image tag (not :latest).
2. Save the existing Compose/Dockge configuration, environment settings, original image version and **Compose project / Dockge stack name** somewhere private.
3. Inspect the existing running container while using the **same Compose project directory**:

```bash
docker compose config
cid="$(docker compose ps -q kima)"
test -n "$cid" || { echo "No running kima service in this Compose project"; exit 1; }
docker inspect "$cid" --format '{{range .Mounts}}{{if eq .Destination "/data"}}type={{.Type}} source={{.Source}} name={{.Name}}{{println}}{{end}}{{end}}'
```

Confirm the /data mount is **type=volume**; note the exact volume name, for example oldstack_kima_data. If /data is **type=bind**, do not use the named-volume examples below. Use a filesystem backup procedure that preserves ownership, permissions and the original directory instead. Renaming a Dockge stack or Compose project can create a *new empty volume*, even if the Compose file still says kima_data.

## Cold backup of the complete /data volume

Run in the same Compose project and ensure *all writers* to /data are stopped. Pull the backup helper image **before** the downtime: `docker image pull alpine:3.20`. Backups are written **outside** the Compose/source directory to prevent accidental Git commits. For a one-container AIO stack, stopping the Kima service stops its embedded PostgreSQL and Redis.

```bash
cid="$(docker compose ps -q kima)"
test -n "$cid" || exit 1
kind="$(docker inspect "$cid" --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Type}}{{end}}{{end}}')"
volume="$(docker inspect "$cid" --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}')"
test "$kind" = volume && test -n "$volume" || { echo "Expected a named /data volume"; exit 1; }

backup_dir="$HOME/kima-backups"
mkdir -p "$backup_dir"
chmod 700 "$backup_dir"
backup_file="kima-data-$(date -u +%Y%m%dT%H%M%SZ).tar.gz"
docker compose stop kima
docker run --rm \
  --mount "type=volume,source=$volume,destination=/source,readonly" \
  --mount "type=bind,source=$backup_dir,destination=/backup" \
  alpine:3.20 tar -C /source -czpf "/backup/$backup_file" .
test -s "$backup_dir/$backup_file" && tar -tzf "$backup_dir/$backup_file" >/dev/null
sha256sum "$backup_dir/$backup_file" > "$backup_dir/$backup_file.sha256"
echo "Saved: $backup_dir/$backup_file; original volume: $volume"
```

**Keep this archive separately from the Docker volume**, preferably on another machine. Check available storage first. The archive contains the database and persistent secrets, and requires restricted access. Listing a tarball checks archive integrity only; a **restore to a separate volume** is needed to prove recoverability. If not upgrading immediately, use docker compose start kima to bring the original container back online.

## Update the existing stack

Only after verifying the backup: change the image version (or VERSION variable) in the **same Dockge/Compose stack**. Keep the original music mount, /data volume and project name. In Dockge, save your stack, pull the image and redeploy. In the Compose directory:

```bash
docker compose config
docker compose pull kima
docker compose up -d --no-deps kima
docker compose ps
```

Verify the health check, login, existing library, playlists, integration settings and permissions. The fork's permission migration defaults existing non-admin users to **no album requests** and **no track downloads** until an admin re-enables them. Do not mistake these intentionally restrictive defaults for lost data.

## Independent rollback after a migration

An image with this guard refuses to run on a database that a newer release has migrated: it stops at start with "This database was migrated by a newer Kima Hub release than this image", lists the migrations it does not know, and changes nothing. Setting the image tag back to the version you were running (or a newer one) starts it again. This is also what happens when a tag moves backwards by accident, for instance `:latest` when it points at an older release. Images published before the guard do not check this, so the rule below still stands.

**Never start an older version against a migrated volume.** Stop Kima and keep the upgraded volume for investigation. Restore the *pre-upgrade* tar archive into a **new Docker volume**, not into the original or running database.

```bash
recovery_volume="kima_rollback_$(date -u +%Y%m%dT%H%M%SZ)"
backup_file="REPLACE_WITH_VERIFIED_BACKUP.tar.gz"
backup_dir="$HOME/kima-backups"
test -s "$backup_dir/$backup_file" || { echo "Backup missing"; exit 1; }
(cd "$backup_dir" && sha256sum -c "$backup_file.sha256") || exit 1
docker volume create "$recovery_volume"
docker run --rm -e "BACKUP_FILE=$backup_file" \
  --mount "type=volume,source=$recovery_volume,destination=/restore" \
  --mount "type=bind,source=$backup_dir,destination=/backup,readonly" \
  alpine:3.20 sh -c 'tar -xzpf "/backup/$BACKUP_FILE" -C /restore'
echo "Restored to: $recovery_volume"
```

In your **original Compose/Dockge project**, pin the **old known-good image version** and point the existing `kima_data:/data` mount at this *newly restored* volume by changing its top-level declaration to:

```yaml
volumes:
  kima_data:
    external: true
    name: REPLACE_WITH_RECOVERY_VOLUME_NAME
```

Review docker compose config to confirm that the /data mount resolves to the restored volume; then start the old image and validate users, saved settings and media. Preserve the original backup and migrated volume until recovery has been verified.

**Never run docker compose down -v, Docker volume prune, or a restore into a running PostgreSQL database.** A backup is only reliable if it was made while database writers were stopped and independently verified.

## What we have tested

GitHub CI successfully (commit 7129428) took a cold full-volume snapshot of a **synthetic pre-fork PostgreSQL** /data directory, upgraded a copy to the new AIO container, then restored the untouched snapshot into an independent PostgreSQL 16 container. Accounts, settings, library, playback state and an ordinary file outside the database survived the restore.

The published v1.27.0 source also passed the actual historical upstream `chevron7locked/kima:v1.10.0` AIO upgrade and independent original-image rollback rehearsal in [PR CI](https://github.com/OxygenGS/kima-hub/actions/runs/44609091390). That test uses synthetic accounts, a test WAV, playlist, track and persistent secrets with separate full `/data` copies. It does not demonstrate recovery of a particular real library, external service or custom mount. Before a production upgrade, rehearse restoration of your own pre-upgrade cold backup into an independent volume.


## Upgrading to v1.28.x through v1.44.0

v1.28.0 adds the additive `PlaylistCustomCover` and `TrackDjCue` tables; v1.28.1 and v1.28.2 add no further migration. v1.29.0 adds two more additive migrations (smart-playlist columns and party tables); the same cold backup and independent restore apply. v1.30.0 adds three more migrations: blank metadata overrides become NULL, Postgres JIT is disabled for the Kima database (falling back to the Kima role when it does not own the database), and two indexes. v1.31.0 through v1.37.0 add no Prisma migration; v1.38.0 adds one additive migration (a nullable `UserSettings.language` column); v1.39.0, v1.39.1 and v1.40.0 add no migration; v1.41.0 adds one additive migration (the `CastDevice` table) and v1.41.1, v1.41.2 and v1.42.0 add none; v1.43.0 adds one additive migration (two nullable columns, `clientType` and `clientVersion`, on `ApiKey`) and v1.44.0 adds none; v1.35.0 rebuilds text indexes once on its first start (see the Debian 13 section below). Keep the complete cold pre-upgrade data snapshot, the existing Compose/Dockge identity and media mounts. Both releases passed fresh-migration and actual-image upgrade/independent-rollback rehearsals on synthetic data in CI; that does not establish recovery of a particular real library, so verify your own restore before upgrading. Rolling back from v1.28.x to v1.27.0 requires restoring the pre-upgrade `/data` copy.

## Debian 13 base image (v1.35.0)

The next image moves from Debian 12 to Debian 13. Its C library sorts text in a
slightly different order, so on the first start PostgreSQL's text indexes must
be rebuilt once. The start script does this automatically, before migrations,
only for databases whose recorded sort-order version differs from the system:

```
C library sort order changed for database 'kima'; rebuilding its indexes once...
✓ Indexes of 'kima' rebuilt for the current C library
```

This can take a few minutes on large libraries; ordinary restarts skip it. Table
data is not rewritten. If the rebuild fails, the container stops with a FATAL
message instead of starting on inconsistent indexes.

After this first start, rolling back to a Debian 12 image (v1.34.1 or older)
must use the **pre-upgrade `/data` copy**, as for any migration: the older
image would otherwise warn about a newer collation version and use indexes
built for the new order.

## Login failure after disk exhaustion

When Redis stops loading its append-only file, **do not** delete `/data/redis`
or use a broad Redis flush merely to make login succeed. PostgreSQL may still
contain pending work, and overwriting Redis can create inconsistent import
and download queues. Read [Redis AOF diagnosis and recovery](redis-recovery.md)
first; all recovery requires an independently verified full `/data` backup.
