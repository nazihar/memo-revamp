-- 2026-12-14 (the `Memo` board's follow-up): a memo's authors always follow it. The initiator from creation, each
-- co-author from being named; they cannot stop, whatever their automatic-following setting, and their memos stay off the
-- Watching list. Co-authors get a reason of their own, and every author of a native memo gets the watch they lacked, or
-- has the one they had (followed by hand, acted, mentioned) marked as theirs.

ALTER TABLE memo_watch DROP CONSTRAINT memo_watch_reason_check;
ALTER TABLE memo_watch ADD CONSTRAINT memo_watch_reason_check
    CHECK (reason IN ('MANUAL', 'INITIATED', 'ACTED', 'MENTIONED', 'COAUTHORED'));

-- The backfill reads and writes every tenant's rows, as V8 and V9 did.
ALTER TABLE memo NO FORCE ROW LEVEL SECURITY;
ALTER TABLE memo_participant NO FORCE ROW LEVEL SECURITY;
ALTER TABLE memo_watch NO FORCE ROW LEVEL SECURITY;

INSERT INTO memo_watch (tenant_id, memo_id, user_id, reason, created_at)
SELECT m.tenant_id, m.id, m.initiator_id, 'INITIATED', m.created_at
FROM memo m
WHERE m.origin = 'NATIVE' AND m.initiator_id IS NOT NULL
ON CONFLICT (tenant_id, memo_id, user_id) DO UPDATE SET reason = 'INITIATED';

INSERT INTO memo_watch (tenant_id, memo_id, user_id, reason, created_at)
SELECT p.tenant_id, p.memo_id, p.user_id, 'COAUTHORED', p.created_at
FROM memo_participant p
JOIN memo m ON m.tenant_id = p.tenant_id AND m.id = p.memo_id
WHERE p.kind = 'COAUTHOR' AND p.revoked_at IS NULL AND m.origin = 'NATIVE'
ON CONFLICT (tenant_id, memo_id, user_id) DO UPDATE SET reason = 'COAUTHORED'
WHERE memo_watch.reason <> 'INITIATED';

ALTER TABLE memo FORCE ROW LEVEL SECURITY;
ALTER TABLE memo_participant FORCE ROW LEVEL SECURITY;
ALTER TABLE memo_watch FORCE ROW LEVEL SECURITY;
