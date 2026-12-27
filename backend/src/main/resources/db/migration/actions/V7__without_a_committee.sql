-- Memos and meetings work together, lane 3: actions without a committee. An action belongs either to a committee, as until
-- now, or to its organiser: the organiser of a meeting without a committee, or whoever gave the action from a memo.
-- Expand only: columns become nullable or are added, checks are widened, no existing row is updated. Every existing action
-- has a committee and no organiser, so it satisfies the new checks as it is.

-- [organiser_id]: who gave the action and verifies it, for an action without a committee. It changes only when the meeting
-- is handed over. [memo_id]: the memo an action was given from (source MEMO), or
-- that its agenda item is (set from now on, for committees too), by id only (ADR-0006).
ALTER TABLE actions_item
    ALTER COLUMN forum_id DROP NOT NULL,
    ADD COLUMN organiser_id uuid,
    ADD COLUMN memo_id uuid,
    DROP CONSTRAINT actions_item_source_check,
    ADD CONSTRAINT actions_item_source_check CHECK (source IN ('DECISION', 'ITEM', 'MEETING', 'DIRECT', 'MEMO')),
    -- A committee or an organiser: never both, never neither.
    ADD CONSTRAINT actions_item_belongs_check CHECK ((forum_id IS NULL) <> (organiser_id IS NULL)),
    -- Decisions and direct actions are a committee's; an action from a memo never is.
    ADD CONSTRAINT actions_item_without_forum_check CHECK (CASE WHEN forum_id IS NULL THEN source IN ('ITEM', 'MEETING', 'MEMO')
                                                                ELSE source <> 'MEMO' END),
    -- An action given on an agenda item that is a memo names the memo too, so the memo's page can show it.
    ADD CONSTRAINT actions_item_memo_check CHECK (CASE WHEN source = 'MEMO' THEN memo_id IS NOT NULL
                                                       ELSE memo_id IS NULL OR source IN ('ITEM', 'DECISION') END);

-- "A14/2026": one series for the whole organisation. actions_item_number_uk treats null committees as distinct, so these
-- numbers need an index of their own.
CREATE UNIQUE INDEX actions_item_open_number_uk ON actions_item (tenant_id, number_year, sequence) WHERE forum_id IS NULL;
-- The actions a person gave, by status and due date.
CREATE INDEX actions_item_organiser_idx ON actions_item (tenant_id, organiser_id, status, due_date) WHERE organiser_id IS NOT NULL;
-- A memo's actions, for the memo's page.
CREATE INDEX actions_item_memo_idx ON actions_item (tenant_id, memo_id) WHERE memo_id IS NOT NULL;

-- The counter of actions without a committee: one row per calendar year, taken as actions_counter's is (gapless).
CREATE TABLE actions_open_counter (
    tenant_id   uuid NOT NULL,
    year        int  NOT NULL CHECK (year BETWEEN 2000 AND 9999),
    last_number int  NOT NULL CHECK (last_number >= 1),
    PRIMARY KEY (tenant_id, year)
);

ALTER TABLE actions_open_counter ENABLE ROW LEVEL SECURITY;
ALTER TABLE actions_open_counter FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON actions_open_counter FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

CREATE FUNCTION actions_open_counter_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF NEW.tenant_id <> OLD.tenant_id OR NEW.year <> OLD.year OR NEW.last_number <> OLD.last_number + 1 THEN
        RAISE EXCEPTION 'action counter %: numbers are taken one at a time', OLD.year USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION actions_open_counter_guard() FROM PUBLIC, memo_app;
CREATE TRIGGER actions_open_counter_guard BEFORE UPDATE ON actions_open_counter
    FOR EACH ROW EXECUTE FUNCTION actions_open_counter_guard();

REVOKE UPDATE, DELETE, TRUNCATE ON actions_open_counter FROM memo_app;
GRANT UPDATE (last_number) ON actions_open_counter TO memo_app;

-- The guard as V1 wrote it, with the committee compared null-safe: `NEW.forum_id <> OLD.forum_id` is null, so not true,
-- when either side is null, and would let an action be moved into or out of a committee. An action keeps its memo too.
CREATE OR REPLACE FUNCTION actions_item_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id OR NEW.forum_id IS DISTINCT FROM OLD.forum_id OR NEW.source <> OLD.source
        OR NEW.meeting_id IS DISTINCT FROM OLD.meeting_id OR NEW.item_id IS DISTINCT FROM OLD.item_id
        OR NEW.decision_id IS DISTINCT FROM OLD.decision_id OR NEW.memo_id IS DISTINCT FROM OLD.memo_id
        OR NEW.created_by <> OLD.created_by OR NEW.created_at <> OLD.created_at THEN
        RAISE EXCEPTION 'action %: its committee, source and creation never change', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF (OLD.reference IS NOT NULL AND (NEW.reference IS DISTINCT FROM OLD.reference OR NEW.sequence IS DISTINCT FROM OLD.sequence
            OR NEW.number_year IS DISTINCT FROM OLD.number_year OR NEW.issued_at IS DISTINCT FROM OLD.issued_at
            OR NEW.issued_by IS DISTINCT FROM OLD.issued_by))
        OR (OLD.original_due_date IS NOT NULL AND NEW.original_due_date IS DISTINCT FROM OLD.original_due_date) THEN
        RAISE EXCEPTION 'action %: its reference, issue and original date are set once', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.version <> OLD.version + 1 THEN
        RAISE EXCEPTION 'action %: the version moves by one', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;

-- A meeting handed over takes its open actions with it.
GRANT UPDATE (organiser_id) ON actions_item TO memo_app;
