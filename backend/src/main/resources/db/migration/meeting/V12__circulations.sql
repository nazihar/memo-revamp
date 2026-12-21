-- Phase 5 E05 T6 (ADR-0076; ADR-0060 amended; design E05 §1.4, §6; the lead's L1, L5): circulations. A circulation is a
-- meeting of kind CIRCULATION, decided in writing between meetings: it reuses the agenda, papers, declarations, decisions,
-- resolution numbers and their release, and none of the meeting-only features (the services guard each). Its [form] is
-- the kind of written decision; it runs from when it is circulated ([starts_at]) to its deadline ([ends_at]), at most 30
-- days; it has no place and no link (its mode is ONLINE: it happens in the app). Circulations have their own number series
-- per committee and year ("BRC C1/2026"): [meeting_counter] gains its series, and the meeting's number is unique per
-- series. Expand only: older app versions never write CIRCULATION or a series, and every existing row keeps its checks.

ALTER TABLE meeting DROP CONSTRAINT meeting_kind_check;
ALTER TABLE meeting ADD CONSTRAINT meeting_kind_check CHECK (kind IN ('ORDINARY', 'SPECIAL', 'CIRCULATION'));

ALTER TABLE meeting ADD COLUMN form text CHECK (form IN ('CIRCULAR_RESOLUTION', 'APPROVAL', 'WRITTEN_CONSENT'));
ALTER TABLE meeting ADD CONSTRAINT meeting_form_kind_check CHECK ((kind = 'CIRCULATION') = (form IS NOT NULL));

-- The kind-aware checks, replacing V1's: at most 7 days for a meeting and 30 for a circulation; a place and a link by mode
-- for a meeting, none for a circulation.
ALTER TABLE meeting DROP CONSTRAINT meeting_check1;
ALTER TABLE meeting ADD CONSTRAINT meeting_length_check
    CHECK (ends_at <= starts_at + CASE WHEN kind = 'CIRCULATION' THEN interval '30 days' ELSE interval '7 days' END);
ALTER TABLE meeting DROP CONSTRAINT meeting_check2;
ALTER TABLE meeting ADD CONSTRAINT meeting_place_check CHECK (kind = 'CIRCULATION' OR mode = 'ONLINE' OR location IS NOT NULL);
ALTER TABLE meeting DROP CONSTRAINT meeting_check3;
ALTER TABLE meeting ADD CONSTRAINT meeting_link_check CHECK (kind = 'CIRCULATION' OR mode = 'IN_PERSON' OR join_url IS NOT NULL);
ALTER TABLE meeting ADD CONSTRAINT meeting_circulation_place_check
    CHECK (kind <> 'CIRCULATION' OR (mode = 'ONLINE' AND location IS NULL AND join_url IS NULL AND join_details IS NULL));

-- One number per committee, year and series: meetings 1, 2, 3 …; circulations C1, C2 … beside them.
ALTER TABLE meeting DROP CONSTRAINT meeting_tenant_id_forum_id_number_year_number_key;
CREATE UNIQUE INDEX meeting_number_uk ON meeting (tenant_id, forum_id, (kind = 'CIRCULATION'), number_year, number)
    WHERE number IS NOT NULL;

-- The counter per committee, year and series (the table is small: its key is rebuilt in place).
ALTER TABLE meeting_counter ADD COLUMN series text NOT NULL DEFAULT 'MEETING' CHECK (series IN ('MEETING', 'CIRCULATION'));
ALTER TABLE meeting_counter DROP CONSTRAINT meeting_counter_pkey;
ALTER TABLE meeting_counter ADD PRIMARY KEY (tenant_id, forum_id, series, year);
