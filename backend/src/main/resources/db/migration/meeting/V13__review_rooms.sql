-- Phase 5 E09 T2 (ADR-0083, design E09 §1, §3.4): review rooms. A room is a meeting of kind REVIEW, open for a while
-- (from [starts_at], when it is opened, to [ends_at], when it closes, at most 90 days) for the people the secretary
-- invited: its audience is its invitees (source INVITEE), never the roster. It has no place and no link (mode ONLINE),
-- its own number series per committee and year ("MCC R1/2026"), and none of the meeting-only features (the services guard
-- each). Expand only: older app versions never write REVIEW, a REVIEW series or an INVITEE row, and every existing row
-- keeps its checks.

ALTER TABLE meeting DROP CONSTRAINT meeting_kind_check;
ALTER TABLE meeting ADD CONSTRAINT meeting_kind_check CHECK (kind IN ('ORDINARY', 'SPECIAL', 'CIRCULATION', 'REVIEW'));

-- The kind-aware checks, replacing V12's: 7 days for a meeting, 30 for a circulation, 90 for a room; no place or link
-- for a circulation or a room.
ALTER TABLE meeting DROP CONSTRAINT meeting_length_check;
ALTER TABLE meeting ADD CONSTRAINT meeting_length_check
    CHECK (ends_at <= starts_at + CASE kind WHEN 'CIRCULATION' THEN interval '30 days'
                                            WHEN 'REVIEW' THEN interval '90 days'
                                            ELSE interval '7 days' END);
ALTER TABLE meeting DROP CONSTRAINT meeting_place_check;
ALTER TABLE meeting ADD CONSTRAINT meeting_place_check CHECK (kind IN ('CIRCULATION', 'REVIEW') OR mode = 'ONLINE' OR location IS NOT NULL);
ALTER TABLE meeting DROP CONSTRAINT meeting_link_check;
ALTER TABLE meeting ADD CONSTRAINT meeting_link_check CHECK (kind IN ('CIRCULATION', 'REVIEW') OR mode = 'IN_PERSON' OR join_url IS NOT NULL);
ALTER TABLE meeting ADD CONSTRAINT meeting_room_place_check
    CHECK (kind <> 'REVIEW' OR (mode = 'ONLINE' AND location IS NULL AND join_url IS NULL AND join_details IS NULL));

-- One number per committee, year and series: meetings 1, 2 …; circulations C1 …; rooms R1 … beside them.
DROP INDEX meeting_number_uk;
CREATE UNIQUE INDEX meeting_number_uk ON meeting (tenant_id, forum_id, (CASE kind WHEN 'CIRCULATION' THEN 'C' WHEN 'REVIEW' THEN 'R' ELSE '' END),
                                                  number_year, number)
    WHERE number IS NOT NULL;

ALTER TABLE meeting_counter DROP CONSTRAINT meeting_counter_series_check;
ALTER TABLE meeting_counter ADD CONSTRAINT meeting_counter_series_check CHECK (series IN ('MEETING', 'CIRCULATION', 'REVIEW'));

-- A room's audience is its invitees (design E09 §1.2 invariant 1).
ALTER TABLE meeting_audience DROP CONSTRAINT meeting_audience_source_check;
ALTER TABLE meeting_audience ADD CONSTRAINT meeting_audience_source_check
    CHECK (source IN ('MEMBER', 'GUEST', 'ATTENDEE', 'ALTERNATE', 'INVITEE'));

-- The people a secretary invited to a room (at most 100 current, checked by the service): any active user of the tenant
-- cleared for the room's level. A removal records its time and who removed them, never a deletion; their sign-offs stay.
CREATE TABLE meeting_room_invitee (
    id         uuid        PRIMARY KEY,
    tenant_id  uuid        NOT NULL,
    meeting_id uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    added_by   uuid,
    added_at   timestamptz NOT NULL,
    removed_by uuid,
    removed_at timestamptz,
    CHECK (removed_at IS NULL OR removed_at >= added_at),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, meeting_id) REFERENCES meeting (tenant_id, id)
);
CREATE UNIQUE INDEX meeting_room_invitee_current_uk ON meeting_room_invitee (tenant_id, meeting_id, user_id) WHERE removed_at IS NULL;
CREATE INDEX meeting_room_invitee_meeting_idx ON meeting_room_invitee (tenant_id, meeting_id);
-- "My review rooms": a user's current invitations.
CREATE INDEX meeting_room_invitee_user_idx ON meeting_room_invitee (tenant_id, user_id, meeting_id) WHERE removed_at IS NULL;

ALTER TABLE meeting_room_invitee ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_room_invitee FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON meeting_room_invitee FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

-- Only the removal columns change.
REVOKE UPDATE, DELETE, TRUNCATE ON meeting_room_invitee FROM memo_app;
GRANT UPDATE (removed_by, removed_at) ON meeting_room_invitee TO memo_app;
