-- Phase 5 E05 T1 (ADR-0076, design E05 §1.3, §6): a committee type's voting policy, part of each type version and reviewed
-- with it like the rest (maker-checker): the pass rule for votes in meetings and for circulations, the quorum of votes a
-- circulation needs, which circulations are allowed, the default and longest deadline, the reminder, step-up, on-behalf
-- ballots and the secret ballot. Null reads as the defaults. Each vote copies its rule from the version its meeting
-- pinned when it opens. Expand only: existing versions keep null, and old app versions ignore the column.
ALTER TABLE forum_type_version
    ADD COLUMN voting jsonb CHECK (voting IS NULL OR (jsonb_typeof(voting) = 'object' AND octet_length(voting::text) <= 8192));
