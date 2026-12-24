-- Signatures on memos (ADR-0084, feature update 11): where each approval step signs on the memo's document, and whether a
-- memo type needs a saved signature to approve. Expand only.

-- A place belongs to a step of the approval route ([slot]: the step and its seat), never to a person. It is kept relative to
-- the line of text it was put next to, so it follows the text while the document can still change; a place in the
-- template's own text (the {{signature.N}} tags) is not stored here. Set by whoever holds the draft; it moves with the draft
-- and has no history of its own (the audit log has it), so its rows may be replaced.
CREATE TABLE memo_signature_place (
    tenant_id uuid    NOT NULL,
    memo_id   uuid    NOT NULL,
    slot      text    NOT NULL CHECK (char_length(slot) BETWEEN 1 AND 200),
    page      int     NOT NULL CHECK (page BETWEEN 0 AND 4999),
    -- The top left corner, in points from the page's top left corner.
    x         real    NOT NULL CHECK (x BETWEEN 0 AND 20000),
    y         real    NOT NULL CHECK (y BETWEEN 0 AND 20000),
    -- The line it belongs to: its text, which of the lines with that text it is, and how far the place is from it.
    anchor    text    CHECK (char_length(anchor) BETWEEN 1 AND 200),
    anchor_no int     CHECK (anchor_no >= 0),
    dx        real,
    dy        real,
    -- The document version it was put on: there it is exactly at x and y.
    version_id uuid   NOT NULL,
    CHECK ((anchor IS NULL) = (anchor_no IS NULL) AND (anchor IS NULL) = (dx IS NULL) AND (anchor IS NULL) = (dy IS NULL)),
    PRIMARY KEY (tenant_id, memo_id, slot),
    FOREIGN KEY (tenant_id, memo_id) REFERENCES memo (tenant_id, id)
);
REVOKE UPDATE, TRUNCATE ON memo_signature_place FROM memo_app;

ALTER TABLE memo_signature_place ENABLE ROW LEVEL SECURITY;
ALTER TABLE memo_signature_place FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON memo_signature_place FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

-- Whether approving a memo of the type needs a saved signature; otherwise the printed name is used when there is none.
ALTER TABLE memo_type_version
    ADD COLUMN signature_required boolean NOT NULL DEFAULT false;

-- The final record gains a part: the page for signatures that have no place on the document.
ALTER TABLE memo_rendition_part
    DROP CONSTRAINT memo_rendition_part_kind_check,
    ADD CONSTRAINT memo_rendition_part_kind_check
        CHECK (kind IN ('COVER', 'DOCUMENT', 'SIGNATURES', 'APPROVALS', 'NOTES', 'ATTACHMENT', 'PLACEHOLDER'));
