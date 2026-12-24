-- Signatures on minutes (ADR-0084, feature update 12): what the chair's approval printed (their saved signature, name and
-- position), covered by the approval's record hash. Null for approvals made before this. Expand only.
ALTER TABLE minutes_approval
    ADD COLUMN signed jsonb CHECK (signed IS NULL OR (jsonb_typeof(signed) = 'object' AND octet_length(signed::text) <= 4096));
