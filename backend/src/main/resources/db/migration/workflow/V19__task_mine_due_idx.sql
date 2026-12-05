-- Redesign E04 T2 (design §9.2): My tasks due first, the "inbox by due" index Phase 3 E05 design §9 named. A person's open
-- tasks in due order, those without a due time last; the expression is TaskQueryStore's (the same inlined constant), so
-- the planner serves the order, the keyset and the due filter's range from it. Partial, as small as the open tasks.
-- Expand only: a plain CREATE INDEX in its own migration, as V2 and V12 were; on the load stage's V2 volume it builds in
-- seconds (upgrade runbook).
CREATE INDEX workflow_task_mine_due_idx
    ON workflow_task (tenant_id, assignee_id, (coalesce(due_at, '9999-12-31 00:00:00+00'::timestamptz)), id)
    WHERE state = 'OPEN';
