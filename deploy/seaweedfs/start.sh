#!/bin/sh
# Single-process SeaweedFS for local development (ADR-0005): master + volume + filer + S3 gateway.
# Writes the S3 identities file from env so that no credential is committed.
# After changing the identities, bump S3_IDENTITIES_REVISION in deploy/compose/compose.yaml and onprem/compose.yaml.
set -eu
: "${S3_ADMIN_ACCESS_KEY:?}" "${S3_ADMIN_SECRET_KEY:?}" "${S3_APP_ACCESS_KEY:?}" "${S3_APP_SECRET_KEY:?}"

umask 077
cat > /tmp/s3.json <<EOF
{
  "identities": [
    {
      "name": "admin",
      "credentials": [{ "accessKey": "${S3_ADMIN_ACCESS_KEY}", "secretKey": "${S3_ADMIN_SECRET_KEY}" }],
      "actions": ["Admin", "Read", "Write", "List", "Tagging"]
    },
    {
      "name": "app",
      "credentials": [{ "accessKey": "${S3_APP_ACCESS_KEY}", "secretKey": "${S3_APP_SECRET_KEY}" }],
      "actions": ["Read:records", "Write:records", "List:records", "PutObjectRetention:records", "GetObjectRetention:records", "Read:work", "Write:work", "List:work"]
    }
  ]
}
EOF

# Volumes: -volume.max=0 sizes the volume slots from free disk (about one per GiB free, the volume size limit), and by
# default the master grows 7 volumes at once for a collection (a bucket) on its first write. On a disk with only a few
# GiB free the first bucket took every slot and the other got none: its PUTs failed with S3 500 "No writable volumes and
# no free volumes left" (CI runners from 2026-12-20, master and #404; reproduced on a 3 GiB disk). One volume per growth
# keeps both buckets writable on a small disk; more are grown as volumes fill. SeaweedFS reads master.toml keys from WEED_*.
export WEED_MASTER_VOLUME_GROWTH_COPY_1="${WEED_MASTER_VOLUME_GROWTH_COPY_1:-1}"
exec weed server -dir=/data -ip.bind=0.0.0.0 -s3 -s3.port=8333 -s3.config=/tmp/s3.json -volume.max=0 -master.volumeSizeLimitMB=1024
