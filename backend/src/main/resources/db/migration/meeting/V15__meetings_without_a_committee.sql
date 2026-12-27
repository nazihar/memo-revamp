-- Meetings without a committee (ADR-0085). A meeting is held either by a committee (its forum and that forum's type
-- version) or by one person, its organiser: exactly one of the two, never both. Without a committee it has a title in
-- place of a number, and it is always an ordinary or special meeting: circulations and review rooms stay with committees.
-- The people invited to it are its guests ([meeting_guest]); there is no second list.
-- Expand only: every existing row has a forum and keeps its checks, no row is changed, and older app versions never write
-- an organiser.

ALTER TABLE meeting ALTER COLUMN forum_id DROP NOT NULL;
ALTER TABLE meeting ALTER COLUMN forum_type_version DROP NOT NULL;
ALTER TABLE meeting ADD COLUMN organiser_id uuid;
ALTER TABLE meeting ADD CONSTRAINT meeting_host_check
    CHECK ((forum_id IS NULL) = (forum_type_version IS NULL) AND (forum_id IS NULL) = (organiser_id IS NOT NULL));
ALTER TABLE meeting ADD CONSTRAINT meeting_open_check
    CHECK (forum_id IS NOT NULL OR (kind IN ('ORDINARY', 'SPECIAL') AND title IS NOT NULL AND number IS NULL));
-- When the organiser shared what was agreed with everyone invited; until then only the organiser reads it.
ALTER TABLE meeting ADD COLUMN agreed_shared_at timestamptz;
ALTER TABLE meeting ADD CONSTRAINT meeting_agreed_shared_check CHECK (agreed_shared_at IS NULL OR organiser_id IS NOT NULL);
-- "My meetings" of an organiser, their drafts included.
CREATE INDEX meeting_organiser_idx ON meeting (tenant_id, organiser_id, starts_at) WHERE organiser_id IS NOT NULL;

-- The organiser is in the audience of their own meeting.
ALTER TABLE meeting_audience DROP CONSTRAINT meeting_audience_source_check;
ALTER TABLE meeting_audience ADD CONSTRAINT meeting_audience_source_check
    CHECK (source IN ('MEMBER', 'GUEST', 'ATTENDEE', 'ALTERNATE', 'INVITEE', 'ORGANISER'));

-- A memo on an agenda without a submission: who put it there, who confirmed that the people invited may read it, when, and
-- the people that confirmation covered. No confirmation is recorded while everyone invited can already read the memo.
ALTER TABLE meeting_item DROP CONSTRAINT meeting_item_check2;
ALTER TABLE meeting_item ADD CONSTRAINT meeting_item_memo_check CHECK (kind IN ('SUBMISSION', 'ITEM') OR memo_id IS NULL);
ALTER TABLE meeting_item
    ADD COLUMN memo_added_by      uuid,
    ADD COLUMN memo_confirmed_by  uuid,
    ADD COLUMN memo_confirmed_at  timestamptz,
    ADD COLUMN memo_confirmed_for uuid[] CHECK (cardinality(memo_confirmed_for) BETWEEN 1 AND 500);
ALTER TABLE meeting_item ADD CONSTRAINT meeting_item_memo_added_check
    CHECK ((kind = 'ITEM' AND memo_id IS NOT NULL) = (memo_added_by IS NOT NULL));
ALTER TABLE meeting_item ADD CONSTRAINT meeting_item_memo_confirmed_check
    CHECK ((memo_confirmed_by IS NULL) = (memo_confirmed_at IS NULL) AND (memo_confirmed_by IS NULL) = (memo_confirmed_for IS NULL)
        AND (memo_confirmed_by IS NULL OR memo_added_by IS NOT NULL));
-- The memo page: the meetings a memo is on.
CREATE INDEX meeting_item_memo_idx ON meeting_item (tenant_id, memo_id) WHERE memo_id IS NOT NULL AND removed_at IS NULL;

-- Who handed the meeting to whom, and when (append-only): the organiser themselves, or an administrator once the
-- organiser's account is closed or they are not cleared for it any more (it may be the administrator's own meeting).
CREATE TABLE meeting_organiser_change (
    id           uuid        PRIMARY KEY,
    tenant_id    uuid        NOT NULL,
    meeting_id   uuid        NOT NULL,
    from_user_id uuid        NOT NULL,
    to_user_id   uuid        NOT NULL,
    changed_by   uuid        NOT NULL,
    how          text        NOT NULL CHECK (how IN ('ORGANISER', 'ADMINISTRATOR')),
    changed_at   timestamptz NOT NULL,
    CHECK (from_user_id <> to_user_id),
    CHECK (how = 'ADMINISTRATOR' OR changed_by = from_user_id),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, meeting_id) REFERENCES meeting (tenant_id, id)
);
CREATE INDEX meeting_organiser_change_idx ON meeting_organiser_change (tenant_id, meeting_id, changed_at);

-- What was agreed on an item, in plain words, as the organiser wrote it: a record of the discussion, never a decision
-- ([minutes_decision] is a committee's). Until it is shared an edit replaces the text; from then on an edit is a new entry
-- naming the one it corrects, and the earlier wording stays. The current entry is the one no other corrects; an empty text
-- is an item where nothing was agreed.
CREATE TABLE meeting_agreed (
    id           uuid        PRIMARY KEY,
    tenant_id    uuid        NOT NULL,
    meeting_id   uuid        NOT NULL,
    item_id      uuid        NOT NULL,
    corrects_id  uuid,
    text         text        CHECK (length(text) BETWEEN 1 AND 2000),
    show_on_memo boolean     NOT NULL DEFAULT false,
    author_id    uuid        NOT NULL,
    written_at   timestamptz NOT NULL,
    version      bigint      NOT NULL DEFAULT 0,
    CHECK (corrects_id <> id),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, item_id, id),
    FOREIGN KEY (tenant_id, meeting_id) REFERENCES meeting (tenant_id, id),
    FOREIGN KEY (tenant_id, item_id) REFERENCES meeting_item (tenant_id, id),
    FOREIGN KEY (tenant_id, item_id, corrects_id) REFERENCES meeting_agreed (tenant_id, item_id, id)
);
CREATE INDEX meeting_agreed_meeting_idx ON meeting_agreed (tenant_id, meeting_id);
-- One line of entries per item: one first entry, and at most one correction of each.
CREATE UNIQUE INDEX meeting_agreed_first_uk ON meeting_agreed (tenant_id, item_id) WHERE corrects_id IS NULL;
CREATE UNIQUE INDEX meeting_agreed_corrects_uk ON meeting_agreed (tenant_id, item_id, corrects_id) WHERE corrects_id IS NOT NULL;

-- Once shared, an entry's wording, author and time stay; only "show this on the memo" may still change.
CREATE FUNCTION meeting_agreed_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF (NEW.id, NEW.tenant_id, NEW.meeting_id, NEW.item_id, NEW.corrects_id)
            IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.meeting_id, OLD.item_id, OLD.corrects_id)
        OR ((NEW.text, NEW.author_id, NEW.written_at) IS DISTINCT FROM (OLD.text, OLD.author_id, OLD.written_at)
            AND NOT EXISTS (SELECT 1 FROM meeting m
                            WHERE m.tenant_id = OLD.tenant_id AND m.id = OLD.meeting_id AND m.agreed_shared_at IS NULL))
    THEN
        RAISE EXCEPTION 'meeting_agreed: what was shared stays as it was; a correction is a new entry'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION meeting_agreed_guard() FROM PUBLIC, memo_app;

CREATE TRIGGER meeting_agreed_keep BEFORE UPDATE ON meeting_agreed
    FOR EACH ROW EXECUTE FUNCTION meeting_agreed_guard();

ALTER TABLE meeting_organiser_change ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_organiser_change FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON meeting_organiser_change FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

ALTER TABLE meeting_agreed ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_agreed FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON meeting_agreed FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

REVOKE UPDATE, DELETE, TRUNCATE ON meeting_organiser_change FROM memo_app;
REVOKE DELETE, TRUNCATE ON meeting_agreed FROM memo_app;
