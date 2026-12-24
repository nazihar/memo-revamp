-- Feature updates, Memos group (2026-12-24, item 25): the initiator reminds the people a memo waits for, at most once a
-- calendar day of the organisation, and a memo type may give each approval step a time limit. Expand only.

-- One row per memo and day a reminder was sent; the key is what allows only one, however often the button is pressed.
-- Append-only: who, when, in which round, and how many people were told (who they were is the audit entry's).
CREATE TABLE memo_reminder (
    tenant_id  uuid        NOT NULL,
    memo_id    uuid        NOT NULL,
    day        date        NOT NULL,
    round      int         NOT NULL CHECK (round >= 1),
    sent_by    uuid        NOT NULL,
    sent_at    timestamptz NOT NULL,
    recipients int         NOT NULL CHECK (recipients >= 1),
    PRIMARY KEY (tenant_id, memo_id, day),
    FOREIGN KEY (tenant_id, memo_id) REFERENCES memo (tenant_id, id)
);
REVOKE UPDATE, DELETE, TRUNCATE ON memo_reminder FROM memo_app;

ALTER TABLE memo_reminder ENABLE ROW LEVEL SECURITY;
ALTER TABLE memo_reminder FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON memo_reminder FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

-- Working days each approval step has, for steps whose workflow sets no time limit of its own; null: no limit.
ALTER TABLE memo_type_version
    ADD COLUMN step_due_days int CHECK (step_due_days BETWEEN 1 AND 60);
