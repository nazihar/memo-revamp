-- Phase 5 E09 T4 (ADR-0083, design E09 §1.1, §1.4, §3.4): the room module's first migration. Sign-offs on a review
-- room's matters and the reminders a room sends (T5). Expand only: new tables, no data. Rows of other modules (rooms,
-- items, users) are referred to by id and checked by the services (ADR-0006); inside the module the foreign keys are
-- composite (tenant_id, …). A sign-off's comment is business content: never audited (the audit carries its SHA-256),
-- logged, notified or put in a job's payload.

-- A sign-off (design §1.1): an invitee's position on one matter, insert-only. A later one supersedes the earlier one
-- ([supersedes_id]); the current one per (room, item, invitee) is the latest. Two sign-offs cannot supersede the same one,
-- so two at once on the same earlier one answer a conflict.
CREATE TABLE room_signoff (
    id              uuid        NOT NULL,
    tenant_id       uuid        NOT NULL,
    meeting_id      uuid        NOT NULL,
    item_id         uuid        NOT NULL,
    user_id         uuid        NOT NULL,
    -- The agenda revision the invitee read when they signed off.
    revision        int         NOT NULL CHECK (revision >= 1),
    choice          text        NOT NULL CHECK (choice IN ('APPROVE', 'COMMENT', 'DECLINE')),
    comment         text        CHECK (char_length(comment) BETWEEN 1 AND 4000),
    supersedes_id   uuid,
    -- When the invitee last proved their second factor (null when the committee's type asks for none).
    step_up_at      timestamptz,
    idempotency_key text        CHECK (char_length(idempotency_key) BETWEEN 1 AND 200),
    created_at      timestamptz NOT NULL,
    CHECK (choice = 'APPROVE' OR comment IS NOT NULL),
    CHECK (supersedes_id IS NULL OR supersedes_id <> id),
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, supersedes_id) REFERENCES room_signoff (tenant_id, id)
);
-- The latest per matter and invitee (the summary, the tracker, the eligibility check).
CREATE INDEX room_signoff_latest_idx ON room_signoff (tenant_id, meeting_id, item_id, user_id, created_at DESC);
-- A person's sign-offs ("My review rooms": what is pending).
CREATE INDEX room_signoff_user_idx ON room_signoff (tenant_id, user_id, meeting_id);
-- At most one sign-off supersedes a given one.
CREATE UNIQUE INDEX room_signoff_supersedes_uk ON room_signoff (tenant_id, supersedes_id) WHERE supersedes_id IS NOT NULL;
-- At most one first sign-off per matter and invitee: two at once without an earlier one answer a conflict too.
CREATE UNIQUE INDEX room_signoff_first_uk ON room_signoff (tenant_id, meeting_id, item_id, user_id) WHERE supersedes_id IS NULL;
-- The same request twice is one sign-off.
CREATE UNIQUE INDEX room_signoff_idempotency_uk ON room_signoff (tenant_id, user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

-- The reminders a room sends (design §3.3, T5): the timer's before the close (DEADLINE) once per room and person; the
-- secretary's "Remind now" (BY_HAND) at most once an hour per room, so a person may have several of those.
CREATE TABLE room_reminder (
    tenant_id  uuid        NOT NULL,
    meeting_id uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    kind       text        NOT NULL CHECK (kind IN ('DEADLINE', 'BY_HAND')),
    sent_at    timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, meeting_id, user_id, kind, sent_at)
);
CREATE UNIQUE INDEX room_reminder_deadline_uk ON room_reminder (tenant_id, meeting_id, user_id) WHERE kind = 'DEADLINE';
-- The latest reminder by hand of a room (the hourly limit).
CREATE INDEX room_reminder_room_idx ON room_reminder (tenant_id, meeting_id, kind, sent_at DESC);

ALTER TABLE room_signoff ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_signoff FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON room_signoff FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

ALTER TABLE room_reminder ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_reminder FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON room_reminder FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

-- Sign-offs and reminders are never changed or deleted (AGENTS.md §3.3).
REVOKE UPDATE, DELETE, TRUNCATE ON room_signoff, room_reminder FROM memo_app;
