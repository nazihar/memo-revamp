-- Phase 5 E05 T4 (ADR-0065 amended for ADR-0076, design E05 §6): electronic votes write the decision. An entry written by
-- a vote is ELECTRONIC with the vote's id, whether the ballot was secret and the chair's casting vote, if any; the counts
-- and the people named come from the vote, never from the secretary. Expand only: new columns with defaults, wider checks,
-- and a trigger on new entries. Old application versions never write ELECTRONIC.

ALTER TABLE minutes_decision_entry
    ADD COLUMN vote_id       uuid,
    ADD COLUMN secret_ballot boolean NOT NULL DEFAULT false,
    ADD COLUMN casting       text    CHECK (casting IN ('FOR', 'AGAINST'));

-- The vote mode's checks of minutes/V1 (the column's values, and no counts by consensus) are replaced by wider ones. They
-- were created without names, so they are found by what they say.
DO $$
DECLARE
    c record;
BEGIN
    FOR c IN SELECT conname FROM pg_constraint
             WHERE conrelid = 'minutes_decision_entry'::regclass AND contype = 'c'
               AND pg_get_constraintdef(oid) LIKE '%vote_mode%'
    LOOP
        EXECUTE format('ALTER TABLE minutes_decision_entry DROP CONSTRAINT %I', c.conname);
    END LOOP;
END $$;

ALTER TABLE minutes_decision_entry
    ADD CONSTRAINT minutes_decision_entry_vote_mode_check CHECK (vote_mode IN ('CONSENSUS', 'VOTE', 'ELECTRONIC')),
    -- No counts by consensus; an electronic vote has all three.
    ADD CONSTRAINT minutes_decision_entry_counts_check
        CHECK (vote_mode <> 'CONSENSUS' OR (votes_for IS NULL AND votes_against IS NULL AND votes_abstain IS NULL)),
    ADD CONSTRAINT minutes_decision_entry_electronic_check
        CHECK ((vote_mode = 'ELECTRONIC') = (vote_id IS NOT NULL)
               AND (vote_mode <> 'ELECTRONIC' OR (votes_for IS NOT NULL AND votes_against IS NOT NULL AND votes_abstain IS NOT NULL))),
    -- A secret ballot names nobody (ADR-0076).
    ADD CONSTRAINT minutes_decision_entry_secret_check
        CHECK (NOT secret_ballot OR (vote_id IS NOT NULL AND dissent = '[]'::jsonb AND cardinality(abstentions) = 0)),
    ADD CONSTRAINT minutes_decision_entry_casting_vote_check CHECK (casting IS NULL OR vote_id IS NOT NULL);

-- A circulation's vote (T7) is taken outside a room: its decision has no quorum snapshot, so only an entry written by a vote
-- goes without one (design E05 §6).
ALTER TABLE minutes_decision_entry
    ALTER COLUMN snapshot_id DROP NOT NULL,
    ADD CONSTRAINT minutes_decision_entry_snapshot_check CHECK (snapshot_id IS NOT NULL OR vote_id IS NOT NULL);

-- The entries of a vote's decision (design E06 §1.1 as amended): the decision's other entries.
CREATE INDEX minutes_decision_entry_vote_idx ON minutes_decision_entry (tenant_id, vote_id) WHERE vote_id IS NOT NULL;

-- The second line of defence behind the correction lock (ADR-0065 amended, threat T2 of E05): a correction of a decision
-- written by a vote keeps the vote's result: the vote, its outcome kind, mode, counts, secrecy and casting vote, the people
-- named (a dissent's reason may change), who took no part, the quorum snapshot and the time. A decision recorded by hand
-- never becomes a vote's.
CREATE FUNCTION minutes_decision_entry_vote_lock() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
DECLARE
    prev minutes_decision_entry%ROWTYPE;
BEGIN
    IF NEW.seq = 1 THEN
        RETURN NEW;
    END IF;
    SELECT * INTO prev FROM minutes_decision_entry
    WHERE tenant_id = NEW.tenant_id AND decision_id = NEW.decision_id AND seq = NEW.seq - 1;
    IF prev.vote_id IS NULL THEN
        IF NEW.vote_id IS NOT NULL THEN
            RAISE EXCEPTION 'decision %: a decision recorded by hand never becomes a vote''s', NEW.decision_id
                USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.vote_id IS DISTINCT FROM prev.vote_id OR NEW.outcome_kind <> prev.outcome_kind OR NEW.vote_mode <> prev.vote_mode
        OR NEW.votes_for IS DISTINCT FROM prev.votes_for OR NEW.votes_against IS DISTINCT FROM prev.votes_against
        OR NEW.votes_abstain IS DISTINCT FROM prev.votes_abstain OR NEW.secret_ballot <> prev.secret_ballot
        OR NEW.casting IS DISTINCT FROM prev.casting OR NEW.snapshot_id IS DISTINCT FROM prev.snapshot_id OR NEW.decided_at <> prev.decided_at
        OR NEW.ratification_required <> prev.ratification_required
        OR (SELECT coalesce(array_agg(a ORDER BY a), '{}') FROM unnest(NEW.abstentions) a)
            <> (SELECT coalesce(array_agg(a ORDER BY a), '{}') FROM unnest(prev.abstentions) a)
        OR (SELECT coalesce(array_agg(t ORDER BY t), '{}') FROM unnest(NEW.took_no_part) t)
            <> (SELECT coalesce(array_agg(t ORDER BY t), '{}') FROM unnest(prev.took_no_part) t)
        OR (SELECT coalesce(array_agg(d ->> 'userId' ORDER BY d ->> 'userId'), '{}') FROM jsonb_array_elements(NEW.dissent) d)
            <> (SELECT coalesce(array_agg(d ->> 'userId' ORDER BY d ->> 'userId'), '{}') FROM jsonb_array_elements(prev.dissent) d) THEN
        RAISE EXCEPTION 'decision %: a decision from a vote keeps the vote''s result', NEW.decision_id
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION minutes_decision_entry_vote_lock() FROM PUBLIC, memo_app;
CREATE TRIGGER minutes_decision_entry_vote_lock BEFORE INSERT ON minutes_decision_entry
    FOR EACH ROW EXECUTE FUNCTION minutes_decision_entry_vote_lock();
