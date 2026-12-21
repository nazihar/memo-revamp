-- Phase 5 E05 T2 (ADR-0076; ADR-0062 and ADR-0064 amended; design E05 §6): "stays but does not vote". A declaration gains
-- the intent STAY_NO_VOTE, the chair's ruling STAY_NO_VOTE (inside the ruling's jsonb, which has no check on its outcome)
-- and the state NOT_VOTING: the member keeps the papers and the discussion, does not vote, and counts for the item's
-- quorum as a recused member does. Expand only: the checks widen and the guard learns the new transitions. Older app
-- versions never write the new values. NOT_VOTING is not in the effective (recusing) set, so the partial index
-- meeting_declaration_effective_idx is unchanged; the not-voting reads use meeting_declaration_open_uk.

ALTER TABLE meeting_declaration DROP CONSTRAINT meeting_declaration_intent_check;
ALTER TABLE meeting_declaration ADD CONSTRAINT meeting_declaration_intent_check
    CHECK (intent IN ('LEAVE', 'ASK_CHAIR', 'STAY_NO_VOTE'));

ALTER TABLE meeting_declaration DROP CONSTRAINT meeting_declaration_state_check;
ALTER TABLE meeting_declaration ADD CONSTRAINT meeting_declaration_state_check
    CHECK (state IN ('RECUSED', 'AWAITING_RULING', 'TAKING_PART', 'NOT_VOTING', 'WITHDRAWN'));

ALTER TABLE meeting_declaration_event DROP CONSTRAINT meeting_declaration_event_state_after_check;
ALTER TABLE meeting_declaration_event ADD CONSTRAINT meeting_declaration_event_state_after_check
    CHECK (state_after IN ('RECUSED', 'AWAITING_RULING', 'TAKING_PART', 'NOT_VOTING', 'WITHDRAWN'));

-- The guard of V5 with the transitions of NOT_VOTING (design E05 §1.2 of Phase 5): the chair rules a declaration to it
-- from a pending ruling, a recusal or a taking part; the declarant chooses it while taking part; from it the chair rules
-- LEAVE or TAKE_PART, the declarant chooses to leave, or it is withdrawn.
CREATE OR REPLACE FUNCTION meeting_declaration_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id OR NEW.meeting_id <> OLD.meeting_id OR NEW.item_id <> OLD.item_id
        OR NEW.forum_id <> OLD.forum_id OR NEW.user_id <> OLD.user_id OR NEW.nature <> OLD.nature
        OR NEW.source <> OLD.source OR NEW.source_ref IS DISTINCT FROM OLD.source_ref
        OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by OR NEW.how <> OLD.how
        OR NEW.how_note IS DISTINCT FROM OLD.how_note OR NEW.declared_at <> OLD.declared_at
        OR NEW.at_meeting <> OLD.at_meeting OR NEW.correction <> OLD.correction
        OR NEW.revision IS DISTINCT FROM OLD.revision THEN
        RAISE EXCEPTION 'declaration %: only its state, intent and ruling change', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.version <> OLD.version + 1 THEN
        RAISE EXCEPTION 'declaration %: the version moves by one', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NOT ((OLD.state, NEW.state) IN (
            ('AWAITING_RULING', 'RECUSED'), ('AWAITING_RULING', 'TAKING_PART'), ('RECUSED', 'AWAITING_RULING'),
            ('RECUSED', 'TAKING_PART'), ('TAKING_PART', 'RECUSED'), ('RECUSED', 'WITHDRAWN'),
            ('AWAITING_RULING', 'WITHDRAWN'), ('TAKING_PART', 'WITHDRAWN'),
            ('AWAITING_RULING', 'NOT_VOTING'), ('RECUSED', 'NOT_VOTING'), ('TAKING_PART', 'NOT_VOTING'),
            ('NOT_VOTING', 'RECUSED'), ('NOT_VOTING', 'TAKING_PART'), ('NOT_VOTING', 'WITHDRAWN'))) THEN
        RAISE EXCEPTION 'declaration %: % to % is not a transition', OLD.id, OLD.state, NEW.state USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION meeting_declaration_guard() FROM PUBLIC, memo_app;
