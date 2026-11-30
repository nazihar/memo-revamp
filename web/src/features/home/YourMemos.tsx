/**
 * "Your memos" (design §3.2), the slot E04 T11 fills: up to four of the person's own memos, returned first (with "back
 * with you since {when}" and the remark), then in review, then drafts, from `GET /memos?box=sent&status=…` (the
 * `status` filter and `BoxItem.returned` come with E04 T3) and `box=drafts`; "Sent and drafts" goes to the Inbox's
 * Sent tab. Until then it shows nothing: the Inbox's Drafts and Sent tabs have the same memos.
 */
export function YourMemos() {
  return null
}
