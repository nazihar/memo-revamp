-- Phase 5 E10 (the close review's N3): the book purge sweep reads the versions stored in its window (30 days to 6 hours
-- ago) that are not purged yet (`FileStore.storedBetween`, daily per tenant). Without this index the plan read every
-- version of the tenant (a sequential scan of files_version, which only grows); with it, the window's range. Expand
-- only: an index, no column or constraint changes.
CREATE INDEX files_version_tenant_unpurged_idx ON files_version (tenant_id, uploaded_at) WHERE purged_at IS NULL;
