-- Phase 5 E05 T4 (ADR-0065 amended for ADR-0076): a decision written by an electronic vote is indexed with its mode,
-- ELECTRONIC, which E08's register shows ("By electronic vote"). Expand only: the check is widened.
ALTER TABLE search_decision DROP CONSTRAINT search_decision_vote_mode_check;
ALTER TABLE search_decision
    ADD CONSTRAINT search_decision_vote_mode_check CHECK (vote_mode IN ('CONSENSUS', 'VOTE', 'ELECTRONIC'));
