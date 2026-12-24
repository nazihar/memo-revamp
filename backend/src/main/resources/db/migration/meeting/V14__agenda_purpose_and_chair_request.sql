-- Feature updates, item 30 (the agenda builder): the purpose a section's new items take, set in the committee's standard
-- agenda and kept on the meeting's section; and when the chair was asked to agree the agenda, with who asked.
-- Expand only: both are nullable. A section started before this has no purpose of its own, and the service answers its
-- usual one (for decision where waiting papers land and in a consent section, for noting elsewhere).

ALTER TABLE meeting_section
    ADD COLUMN purpose text CHECK (purpose IN ('DECISION', 'DISCUSSION', 'INFORMATION'));

-- {of, by, at}: the chair asked, the secretary who asked, and when. Asking again replaces it; the audit log keeps each.
ALTER TABLE meeting_agenda
    ADD COLUMN chair_request jsonb CHECK (chair_request IS NULL OR (jsonb_typeof(chair_request) = 'object'
                                          AND octet_length(chair_request::text) <= 1024));
