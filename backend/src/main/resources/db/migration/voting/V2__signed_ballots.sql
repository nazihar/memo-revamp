-- Signatures on circular resolutions and written consents (ADR-0084, feature update 12): what a member's answer printed
-- (their saved signature, name and position). Only on an open ballot the member cast themselves, never on a secret one.
-- Expand only; the ballot's guard and grants keep it final once cast.
ALTER TABLE voting_ballot
    ADD COLUMN signed jsonb CHECK (signed IS NULL OR (jsonb_typeof(signed) = 'object' AND octet_length(signed::text) <= 4096)),
    ADD CONSTRAINT voting_ballot_signed_open CHECK (signed IS NULL OR (choice IS NOT NULL AND recorded_by IS NULL));

CREATE OR REPLACE FUNCTION voting_ballot_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF NEW.tenant_id <> OLD.tenant_id OR NEW.vote_id <> OLD.vote_id OR NEW.seat_member_id <> OLD.seat_member_id
        OR NEW.user_id <> OLD.user_id OR NEW.for_user_id IS DISTINCT FROM OLD.for_user_id
        OR NEW.choice IS DISTINCT FROM OLD.choice OR NEW.cast_at <> OLD.cast_at OR NEW.how <> OLD.how
        OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by OR NEW.note IS DISTINCT FROM OLD.note
        OR NEW.step_up_at IS DISTINCT FROM OLD.step_up_at OR NEW.signed IS DISTINCT FROM OLD.signed
        OR (NEW.sealed_choice IS NOT NULL AND NEW.sealed_choice IS DISTINCT FROM OLD.sealed_choice) THEN
        RAISE EXCEPTION 'ballot on vote %: final once cast', OLD.vote_id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
