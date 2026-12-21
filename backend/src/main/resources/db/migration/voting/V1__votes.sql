-- Phase 5 E05 T3 (ADR-0076, design E05 §1.1, §1.4, §6): the voting module's first migration. Votes on an agenda item,
-- one ballot per seat, and the reminders a circulation sends (T7). Expand only: new tables, no data. Rows of other modules
-- (committees, meetings, items, seats, users, decisions) are referred to by id and checked by the services (ADR-0006);
-- inside the module the foreign keys are composite (tenant_id, …). The motion text and a ballot's note are business
-- content, never audited (the audit carries hashes); a ballot's choice is never audited, logged or published.

-- A vote (design §1.1): prepared by a secretary, opened in the meeting, closed with its result set once, or cancelled.
-- The rule is the pinned type version's, copied when it opens. A secret ballot's key (T5) lives only while it is open.
CREATE TABLE voting_vote (
    id              uuid        NOT NULL,
    tenant_id       uuid        NOT NULL,
    kind            text        NOT NULL CHECK (kind IN ('MEETING', 'CIRCULATION')),
    form            text        NOT NULL CHECK (form IN ('MOTION', 'CIRCULAR_RESOLUTION', 'APPROVAL', 'WRITTEN_CONSENT')),
    forum_id        uuid        NOT NULL,
    meeting_id      uuid        NOT NULL,
    item_id         uuid        NOT NULL,
    state           text        NOT NULL CHECK (state IN ('PREPARED', 'OPEN', 'AWAITING_CASTING_VOTE', 'CLOSED', 'CANCELLED')),
    motion_text     text        CHECK (char_length(motion_text) BETWEEN 1 AND 4000),
    -- What a carried motion decides: an outcome kind of the pinned type version.
    carried_outcome text        NOT NULL CHECK (carried_outcome ~ '^[A-Z][A-Z_]{1,39}$'),
    conditions      text[]      NOT NULL DEFAULT '{}' CHECK (cardinality(conditions) <= 20),
    valid_until     date,
    not_carried     text        NOT NULL CHECK (not_carried IN ('REJECT', 'NO_DECISION')),
    secret          boolean     NOT NULL DEFAULT false,
    rule            jsonb       CHECK (rule IS NULL OR (jsonb_typeof(rule) = 'object' AND octet_length(rule::text) <= 2048)),
    deadline_at     timestamptz,
    result          text        CHECK (result IN ('CARRIED', 'NOT_CARRIED', 'NO_QUORUM')),
    votes_for       int         CHECK (votes_for >= 0),
    votes_against   int         CHECK (votes_against >= 0),
    votes_abstain   int         CHECK (votes_abstain >= 0),
    base            int         CHECK (base >= 0),
    needed          int         CHECK (needed >= 1),
    tie             boolean,
    -- The seats eligible at close plus every seat that voted (design §1.2): the E the result was taken with.
    eligible        uuid[]      CHECK (cardinality(eligible) <= 500),
    casting         text        CHECK (casting IN ('FOR', 'AGAINST')),
    decision_id     uuid,
    -- The item's quorum snapshot (ADR-0064) taken when the vote closed for a decision, or tied for the chair's casting
    -- vote: the decision is taken with it (T4).
    snapshot_id     uuid,
    wrapped_key    bytea       CHECK (octet_length(wrapped_key) <= 512),
    kek_id          text        CHECK (char_length(kek_id) BETWEEN 1 AND 200),
    prepared_by     uuid        NOT NULL,
    prepared_at     timestamptz NOT NULL,
    opened_by       uuid,
    opened_at       timestamptz,
    closed_by       uuid,
    closed_at       timestamptz,
    cancelled_by    uuid,
    cancelled_at    timestamptz,
    -- BY_OFFICER with a reason; VOTER_DECLARED names the declarant who had voted (ADR-0076); MEETING_CANCELLED; MEETING_ENDED
    -- (a vote still prepared when its meeting ended: the lead's decision on T4).
    cancel_kind     text        CHECK (cancel_kind IN ('BY_OFFICER', 'VOTER_DECLARED', 'MEETING_CANCELLED', 'MEETING_ENDED')),
    cancel_reason   text        CHECK (char_length(cancel_reason) BETWEEN 1 AND 500),
    cancelled_for   uuid,
    version         bigint      NOT NULL DEFAULT 0 CHECK (version >= 0),
    -- A meeting's votes are motions without a deadline; a circulation's take theirs when circulated (T6, T7).
    CHECK ((kind = 'MEETING') = (form = 'MOTION')),
    CHECK (kind = 'CIRCULATION' OR deadline_at IS NULL),
    -- A circulation's vote opens with the circulation's deadline (T7).
    CHECK (kind = 'MEETING' OR opened_at IS NULL OR deadline_at IS NOT NULL),
    -- Opened: the rule and who opened it; closed: the result, once.
    CHECK ((state IN ('OPEN', 'AWAITING_CASTING_VOTE', 'CLOSED')) <= (opened_at IS NOT NULL AND rule IS NOT NULL)),
    CHECK ((opened_at IS NULL) = (opened_by IS NULL) OR kind = 'CIRCULATION'),
    CHECK ((state = 'CLOSED') = (result IS NOT NULL)),
    CHECK ((result IS NULL) = (closed_at IS NULL)),
    -- The tally (the counts, base, needed, tie and the eligible seats) is set together and once: when the vote closes, or
    -- when it ties and waits for the chair's casting vote (T4). A prepared or open vote has none; a closed one has one.
    CHECK ((votes_for IS NULL) = (votes_against IS NULL) AND (votes_for IS NULL) = (votes_abstain IS NULL)
           AND (votes_for IS NULL) = (base IS NULL) AND (votes_for IS NULL) = (needed IS NULL)
           AND (votes_for IS NULL) = (tie IS NULL) AND (votes_for IS NULL) = (eligible IS NULL)),
    CHECK (result IS NULL OR votes_for IS NOT NULL),
    CHECK (state NOT IN ('PREPARED', 'OPEN') OR votes_for IS NULL),
    CHECK (state <> 'AWAITING_CASTING_VOTE' OR tie IS TRUE),
    CHECK (snapshot_id IS NULL OR votes_for IS NOT NULL),
    CHECK ((state = 'CANCELLED') = (cancel_kind IS NOT NULL) AND (cancel_kind IS NULL) = (cancelled_at IS NULL)),
    CHECK ((cancel_kind = 'BY_OFFICER') = (cancel_reason IS NOT NULL)),
    CHECK ((cancel_kind = 'VOTER_DECLARED') = (cancelled_for IS NOT NULL)),
    CHECK (casting IS NULL OR state = 'CLOSED'),
    CHECK (decision_id IS NULL OR state = 'CLOSED'),
    -- A secret ballot's key exists exactly while it is open (T5): it is made at open and cleared when its ballots are
    -- counted (at close, or on a tie waiting for the chair) or the vote is cancelled.
    CHECK (wrapped_key IS NULL OR (secret AND state = 'OPEN')),
    CHECK (NOT (secret AND state = 'OPEN') OR wrapped_key IS NOT NULL),
    CHECK ((wrapped_key IS NULL) = (kek_id IS NULL)),
    PRIMARY KEY (tenant_id, id)
);
-- A meeting's votes, and an item's.
CREATE INDEX voting_vote_meeting_idx ON voting_vote (tenant_id, meeting_id, item_id);
-- At most one vote per item being prepared, open or waiting for the chair's casting vote (design §1.1).
CREATE UNIQUE INDEX voting_vote_active_uk ON voting_vote (tenant_id, item_id)
    WHERE state IN ('PREPARED', 'OPEN', 'AWAITING_CASTING_VOTE');
-- The open votes ("Votes waiting for you", the circulation sweep by deadline, T7).
CREATE INDEX voting_vote_open_idx ON voting_vote (tenant_id, state, deadline_at) WHERE state = 'OPEN';

-- A ballot (design §1.1): one per seat and one per person, never deleted and never changed (final once cast, the owner's
-- L2); a secret ballot's sealed choice is cleared at close (T5). For an alternate, [user_id] cast it and [for_user_id] is
-- the absent member whose seat it counts for; on behalf, [user_id] is the member and [recorded_by] the secretary.
CREATE TABLE voting_ballot (
    tenant_id      uuid        NOT NULL,
    vote_id        uuid        NOT NULL,
    seat_member_id uuid        NOT NULL,
    user_id        uuid        NOT NULL,
    for_user_id    uuid,
    choice         text        CHECK (choice IN ('FOR', 'AGAINST', 'ABSTAIN')),
    sealed_choice  bytea       CHECK (octet_length(sealed_choice) <= 256),
    cast_at        timestamptz NOT NULL,
    how            text        NOT NULL CHECK (how IN ('IN_APP', 'SHOW_OF_HANDS', 'PHONE', 'EMAIL', 'PAPER')),
    recorded_by    uuid,
    note           text        CHECK (char_length(note) BETWEEN 1 AND 500),
    -- When the caster (or the recorder) last proved their second factor (threat S1).
    step_up_at     timestamptz,
    -- A secret ballot's choice is only ever sealed (T5): see voting_ballot_sealed below.
    CHECK (choice IS NULL OR sealed_choice IS NULL),
    CHECK ((how = 'IN_APP') = (recorded_by IS NULL)),
    CHECK (note IS NULL OR recorded_by IS NOT NULL),
    CHECK (for_user_id IS NULL OR for_user_id <> user_id),
    PRIMARY KEY (tenant_id, vote_id, seat_member_id),
    CONSTRAINT voting_ballot_user_uk UNIQUE (tenant_id, vote_id, user_id),
    FOREIGN KEY (tenant_id, vote_id) REFERENCES voting_vote (tenant_id, id)
);
-- A person's ballots.
CREATE INDEX voting_ballot_user_idx ON voting_ballot (tenant_id, user_id);

-- The reminders a circulation sends (design §8, T7): the sweep's before the deadline (DEADLINE) once per vote and person; the
-- secretary's "remind now" (NUDGE) at most once an hour per circulation, so a person may have several of those.
CREATE TABLE voting_reminder (
    tenant_id uuid        NOT NULL,
    vote_id   uuid        NOT NULL,
    user_id   uuid        NOT NULL,
    kind      text        NOT NULL CHECK (kind IN ('DEADLINE', 'NUDGE')),
    sent_at   timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, vote_id, user_id, kind, sent_at),
    FOREIGN KEY (tenant_id, vote_id) REFERENCES voting_vote (tenant_id, id)
);
CREATE UNIQUE INDEX voting_reminder_deadline_uk ON voting_reminder (tenant_id, vote_id, user_id) WHERE kind = 'DEADLINE';

ALTER TABLE voting_vote ENABLE ROW LEVEL SECURITY;
ALTER TABLE voting_vote FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON voting_vote FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

ALTER TABLE voting_ballot ENABLE ROW LEVEL SECURITY;
ALTER TABLE voting_ballot FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON voting_ballot FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

ALTER TABLE voting_reminder ENABLE ROW LEVEL SECURITY;
ALTER TABLE voting_reminder FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON voting_reminder FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

-- The second line of defence behind the guarded updates (design §6): a vote keeps its place and who prepared it; its state
-- only moves forward (§1.4); the motion changes only while prepared; the rule is set once, at open; the tally once, at
-- close or on a tie, and the result at close; a secret ballot's key is set at open and only cleared after; the version
-- moves by one.
CREATE FUNCTION voting_vote_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id OR NEW.kind <> OLD.kind OR NEW.form <> OLD.form
        OR NEW.forum_id <> OLD.forum_id OR NEW.meeting_id <> OLD.meeting_id OR NEW.item_id <> OLD.item_id
        OR NEW.prepared_by <> OLD.prepared_by OR NEW.prepared_at <> OLD.prepared_at THEN
        RAISE EXCEPTION 'vote %: its place and preparation never change', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NOT ((OLD.state = 'PREPARED' AND NEW.state IN ('PREPARED', 'OPEN', 'CANCELLED'))
        OR (OLD.state = 'OPEN' AND NEW.state IN ('CLOSED', 'AWAITING_CASTING_VOTE', 'CANCELLED'))
        OR (OLD.state = 'AWAITING_CASTING_VOTE' AND NEW.state IN ('CLOSED', 'CANCELLED'))
        OR (OLD.state = 'CLOSED' AND NEW.state = 'CLOSED' AND OLD.decision_id IS NULL AND NEW.decision_id IS NOT NULL)) THEN
        RAISE EXCEPTION 'vote %: % to % is not a transition', OLD.id, OLD.state, NEW.state USING ERRCODE = 'check_violation';
    END IF;
    IF NOT (OLD.state = 'PREPARED' AND NEW.state = 'PREPARED')
        AND (NEW.motion_text IS DISTINCT FROM OLD.motion_text OR NEW.carried_outcome <> OLD.carried_outcome
            OR NEW.conditions <> OLD.conditions OR NEW.valid_until IS DISTINCT FROM OLD.valid_until
            OR NEW.not_carried <> OLD.not_carried OR NEW.secret <> OLD.secret) THEN
        RAISE EXCEPTION 'vote %: the motion changes only while prepared', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF (OLD.rule IS NOT NULL AND NEW.rule IS DISTINCT FROM OLD.rule)
        OR (OLD.opened_at IS NOT NULL AND (NEW.opened_at IS DISTINCT FROM OLD.opened_at OR NEW.opened_by IS DISTINCT FROM OLD.opened_by))
        OR (OLD.deadline_at IS NOT NULL AND NEW.deadline_at IS DISTINCT FROM OLD.deadline_at) THEN
        RAISE EXCEPTION 'vote %: the rule, the opening and the deadline are set once', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.votes_for IS NOT NULL AND (NEW.votes_for IS DISTINCT FROM OLD.votes_for
            OR NEW.votes_against IS DISTINCT FROM OLD.votes_against OR NEW.votes_abstain IS DISTINCT FROM OLD.votes_abstain
            OR NEW.base IS DISTINCT FROM OLD.base OR NEW.needed IS DISTINCT FROM OLD.needed OR NEW.tie IS DISTINCT FROM OLD.tie
            OR NEW.eligible IS DISTINCT FROM OLD.eligible) THEN
        RAISE EXCEPTION 'vote %: the tally is set once', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF (OLD.result IS NOT NULL AND (NEW.result IS DISTINCT FROM OLD.result OR NEW.casting IS DISTINCT FROM OLD.casting
            OR NEW.closed_at IS DISTINCT FROM OLD.closed_at OR NEW.closed_by IS DISTINCT FROM OLD.closed_by))
        OR (OLD.snapshot_id IS NOT NULL AND NEW.snapshot_id IS DISTINCT FROM OLD.snapshot_id) THEN
        RAISE EXCEPTION 'vote %: the result is set once', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.cancel_kind IS NOT NULL THEN
        RAISE EXCEPTION 'vote %: a cancelled vote never changes', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF (OLD.wrapped_key IS NOT NULL AND NEW.wrapped_key IS NOT NULL AND NEW.wrapped_key <> OLD.wrapped_key)
        OR (OLD.wrapped_key IS NULL AND NEW.wrapped_key IS NOT NULL AND NOT (OLD.state = 'PREPARED' AND NEW.state = 'OPEN')) THEN
        RAISE EXCEPTION 'vote %: the ballot key is set at open and only cleared after', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.version <> OLD.version + 1 THEN
        RAISE EXCEPTION 'vote %: the version moves by one', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION voting_vote_guard() FROM PUBLIC, memo_app;
CREATE TRIGGER voting_vote_guard BEFORE UPDATE ON voting_vote FOR EACH ROW EXECUTE FUNCTION voting_vote_guard();

-- A ballot is stored as its vote is held (T5): an open ballot with its choice and nothing sealed; a secret ballot with its
-- choice sealed (AES-256-GCM: a 12-byte nonce, one byte, a 16-byte tag, so every choice seals to one length) and none in
-- the open.
CREATE FUNCTION voting_ballot_sealed() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
DECLARE
    is_secret boolean;
BEGIN
    SELECT v.secret INTO is_secret FROM voting_vote v WHERE v.tenant_id = NEW.tenant_id AND v.id = NEW.vote_id;
    IF is_secret IS NULL THEN
        RAISE EXCEPTION 'ballot on vote %: no such vote', NEW.vote_id USING ERRCODE = 'foreign_key_violation';
    END IF;
    IF is_secret AND NOT (NEW.choice IS NULL AND octet_length(NEW.sealed_choice) = 29 AND NEW.how = 'IN_APP') THEN
        RAISE EXCEPTION 'ballot on vote %: a secret ballot is sealed, and cast in the app', NEW.vote_id USING ERRCODE = 'check_violation';
    END IF;
    IF NOT is_secret AND NOT (NEW.choice IS NOT NULL AND NEW.sealed_choice IS NULL) THEN
        RAISE EXCEPTION 'ballot on vote %: an open ballot keeps its choice', NEW.vote_id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION voting_ballot_sealed() FROM PUBLIC, memo_app;
CREATE TRIGGER voting_ballot_sealed BEFORE INSERT ON voting_ballot FOR EACH ROW EXECUTE FUNCTION voting_ballot_sealed();

-- A ballot is final once cast: the only change is clearing a secret ballot's sealed choice (T5).
CREATE FUNCTION voting_ballot_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF NEW.tenant_id <> OLD.tenant_id OR NEW.vote_id <> OLD.vote_id OR NEW.seat_member_id <> OLD.seat_member_id
        OR NEW.user_id <> OLD.user_id OR NEW.for_user_id IS DISTINCT FROM OLD.for_user_id
        OR NEW.choice IS DISTINCT FROM OLD.choice OR NEW.cast_at <> OLD.cast_at OR NEW.how <> OLD.how
        OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by OR NEW.note IS DISTINCT FROM OLD.note
        OR NEW.step_up_at IS DISTINCT FROM OLD.step_up_at
        OR (NEW.sealed_choice IS NOT NULL AND NEW.sealed_choice IS DISTINCT FROM OLD.sealed_choice) THEN
        RAISE EXCEPTION 'ballot on vote %: final once cast', OLD.vote_id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION voting_ballot_guard() FROM PUBLIC, memo_app;
CREATE TRIGGER voting_ballot_guard BEFORE UPDATE ON voting_ballot FOR EACH ROW EXECUTE FUNCTION voting_ballot_guard();

-- The record is sacred (AGENTS.md §3.3): nothing is deleted or truncated; ballots and reminders are insert only (but a
-- sealed choice cleared); a vote changes only its state, motion, opening (with a circulation's deadline), result, key,
-- cancellation and version.
REVOKE UPDATE, DELETE, TRUNCATE ON voting_vote, voting_ballot, voting_reminder FROM memo_app;
GRANT UPDATE (sealed_choice) ON voting_ballot TO memo_app;
GRANT UPDATE (state, motion_text, carried_outcome, conditions, valid_until, not_carried, secret, rule, result, votes_for,
              votes_against, votes_abstain, base, needed, tie, eligible, casting, decision_id, snapshot_id, wrapped_key, kek_id,
              opened_by, opened_at, deadline_at, closed_by, closed_at, cancelled_by, cancelled_at, cancel_kind, cancel_reason,
              cancelled_for, version)
    ON voting_vote TO memo_app;
