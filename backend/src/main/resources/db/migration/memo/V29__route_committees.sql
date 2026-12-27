-- A committee as an entry of an approval route (ADR-0086): its key, as the forum module and escalate-to-forum steps name it.
ALTER TABLE memo_route_entry ADD COLUMN forum_key text CHECK (char_length(forum_key) BETWEEN 1 AND 100);

ALTER TABLE memo_route_entry DROP CONSTRAINT memo_route_entry_kind_check;
ALTER TABLE memo_route_entry
    ADD CONSTRAINT memo_route_entry_kind_check CHECK (num_nonnulls(approver_id, position_id, group_entry, forum_key) = 1);
