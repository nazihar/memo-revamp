package com.memo.meeting

/**
 * Every read path that can reveal an agenda item or a paper (test plan E03, "Leak-suite skeleton"; ADR-0061, ADR-0062),
 * for the leak suites: [PaperLeakIT] runs one probe per [Surface] for a person outside the rule, and its meta-test fails
 * when an endpoint of the meeting module is in neither [endpoints] nor [officersOnly]. E04 T2 added the recused-member probe
 * to every surface, and its own surfaces (declarations, registers). E04 T5 made it the recusal registry as well
 * ([RecusalLeakIT]): the channels beyond the meeting's endpoints ([Channel]), the forum module's endpoints ([forum]), and the
 * surfaces of later epics still to come ([pending]); its meta-test fails when a controller of [modules] is not registered.
 * E05 T5 added the alternate of a recused member to every probe of [PaperLeakIT], and its surfaces (invitations, replies,
 * the register, the quorum, the forecast and snapshots) to both suites. E06 T3 made its decisions placeholder real: the
 * decisions list and history (DECISIONS), recording, consent sections and notes (officers, with recusal columns). E06 T4 made
 * its resolutions placeholder real: the register, its check and one resolution (RESOLUTIONS), and the starting number. E06 T5
 * made the drafting part of its minutes placeholder real: the minutes page (MINUTES), making the draft and filling an item
 * again (officers, with recusal columns); the readers' copies stay a placeholder for T6. E06 T6 made the copies real
 * (MINUTES_COPIES: the reader's copy, the comments), opened the minutes page to the reviewer and the readers, and added the
 * review, the confirmation and the stamps to MINUTES and the circulation's steps and the preview "as" to the officers'. E06
 * T7 made its record placeholder real: the record, its versions and its check (MINUTES_COPIES). E07 T3 made its actions
 * placeholder real: one action, a meeting's actions and "My actions" (ACTIONS), raising, editing, discarding and issuing
 * (officers, with recusal columns or an officer probe). E07 T6 added raising and linking an action's follow-up memos (recusal
 * columns). E07 T8 made its tracker placeholder real: the committee's tracker with its totals and its export (TRACKER). E08
 * T2 made the register part of its placeholder real: the decision register's scope and search (REGISTER), probed in both
 * suites; its [modules] are the real ones (`com.memo.search` with the memo search endpoints listed in [search], and
 * `com.memo.analytics`); E08 T4 added analytics (ANALYTICS). E08 T3 added the register's export to REGISTER, and its two
 * files (XLSX and PDF, every cell and the PDF's text) to the EXPORTS channel. E06 T8 added the corrections after approval
 * (the list to MINUTES_COPIES, the approver's answer to MINUTES, a secretary's proposal with recusal columns) and the
 * certified extracts (EXTRACTS: a resolution's extracts and one extract's PDF/A; issuing one is an officer's, with an
 * officer probe). E07 T7 added the action taken report (ACTION_REPORT: on screen and as a PDF), holding an action
 * back from it (recusal columns) and "Ask owners for an update" (an officer probe). The E07 follow-up added the follow-up
 * memos to ACTION_REPORT's rows (joined per reader by the memo's read rule; [PaperLeakIT] plants one nobody probed reads)
 * and the suggested due date (an officer probe). Phase 5 E01 T4 added the board book (BOOK): its endpoints are the
 * officers' (officer probes; `com.memo.book` in [modules]), and both suites read every compiled book of their planted
 * meeting for the canaries of the people it is for. Phase 5 E02 T3 added the readers' copies (COPY): the copies' progress,
 * what changed, someone's copy and older versions, a copy's PDF (officer probes); both suites make copies of revision 1
 * before the planted declarations and changes, then of the latest revision, and read every copy and change for canaries.
 * Phase 5 E03 T3 opened the copies to their owners (COPY): their own book (`mine`), a copy's detail and its PDF. E03 T4
 * added search, print and download of one's own copy. Phase 5 E04 T2 added the members' own annotations (ANNOTATION): the
 * list for one's own copy, the operations and the feed; both suites probe that nobody reads anyone else's, and that a late
 * declaration hides one's own marks on the item. E04 T3 added sharing: the recipients list, and notes shared with a reader,
 * which a declaration by the author or by the recipient ends at the next read. Phase 5 E05 T3 added the votes (VOTES: one
 * vote, a meeting's votes, the votes waiting for me and casting a ballot), preparing a vote on an item (recusal
 * columns), and changing, opening, closing and cancelling one and recording a ballot on a member's behalf (recusal columns
 * on a vote planted on the item); its
 * module is `com.memo.voting`. Phase 5 E05 T6 added sending out and withdrawing a circulation (officers); its page is the
 * MEETING surface, probed with a canary item by CirculationGuardsIT. Phase 5 E07 T2 added the live stream (LIVE: the topics a
 * meeting grants and the hints the recused item's changes become); its module is `com.memo.live`. Phase 5 E08 T6 added
 * Simple view (DIRECTOR: its pages' reads together, as the pages send them; the choice's own endpoints in [forum]).
 * Phase 5 E09 T2, T3 added running a review room (opening, extending, closing, its invitees; officers, with officer
 * probes). The room seams after the book lane added the room module (`com.memo.room` in [modules]) and its surface (ROOM:
 * the room page, the tracker, signing off, my rooms and the committee's rooms; "Remind now" an officer's), probed on a
 * planted room ([RoomPlanter]) with canaries in a hidden matter's title and paper and in a sign-off's comment.
 */
object PaperSurfaceRegistry {
    enum class Surface(
        val what: String,
    ) {
        MEMBERS_AGENDA("A published revision as the viewer reads it: lines, titles, details, papers, consent requests"),
        WHAT_CHANGED("\"What changed since you last looked\" on the members' agenda"),
        REVISION_LIST("The published revisions: numbers, dates, notes"),
        PREVIEW("The draft as one person of the audience would see it if published now"),
        PAPER_CONTENT("A paper's content (PDF or original) through the meeting"),
        FILES_ENDPOINT("The generic files endpoints for a `meeting.paper` file (the purpose's mayRead)"),
        NOTIFICATIONS("The per-recipient notifications of a revision (in-app and email)"),
        MY_MEETINGS("\"My meetings\": the agenda's revision and the changes since the viewer last looked"),
        CONSENT_REQUESTS("Asking to discuss a consent item, and withdrawing (answered with the members' agenda)"),
        MEETING("A meeting's details and a committee's meetings: no item content at all"),
        DECLARATIONS("Declaring an interest in an item, the declarant's own declarations and the review (E04 T1)"),
        REGISTERS("The meeting register, \"Remind them now\", the register across committees and its export (E04 T4)"),
        LATE_REQUESTS("The late items and papers the viewer decides, and their decision (E04, the vice-chair when the chair is recused)"),
        INVITATIONS("The invitation files and emails, \"Add to my calendar\" and the replies (E05 T2, T3): never an item"),
        QUORUM(
            "The attendance register, the quorum of the meeting and of an item, and the snapshots (E05 T4, T5): people and numbers, " +
                "never an item's content; no seats for an item the viewer is recused from, no override reason but for officers",
        ),
        DECISIONS(
            "The decisions of a meeting and an item's history (E06 T3): an item's decision when it is seen in full; for a recused " +
                "person who sees its line the outcome, text and conditions only (no vote, names or notes); nothing of other items",
        ),
        ACTIONS(
            "Action items (E07 T3): one action, a meeting's actions and My actions with their counts; a person recused from the " +
                "item neither sees nor counts its actions unless involved, and then without the item's hidden title or papers",
        ),
        TRACKER(
            "The committee's action tracker, its totals per colour and its XLSX export (E07 T8): rows by the one rule; a person " +
                "recused from an item neither sees, counts nor exports its actions unless involved; members do not export",
        ),
        RESOLUTIONS(
            "The committee's resolution register and its check, and one resolution (E06 T4): a row in full only when its item's " +
                "decision is seen in full, else its number, meeting and item number (\"restricted\"); one resolution as the decision",
        ),
        ACTION_REPORT(
            "The action taken report under Matters arising (E07 T7), on screen and as a PDF: the rows (snapshots) by the one rule on " +
                "each row's copied item columns; a person recused from an item gets no row and no count of its actions unless involved",
        ),
        MINUTES(
            "The minutes page (E06 T5, T6): the committee's secretaries and forums.manage once held, the reviewer while it is with " +
                "them, the readers once circulated (404 to everyone else); stage, people and numbers only, never an item's text; a " +
                "secretary recused from any item gets it without the draft; the review, the confirmation and the stamps",
        ),
        MINUTES_COPIES(
            "A reader's copy of the draft minutes and the comments (E06 T6): the copy of their redaction set (ADR-0066: the recused " +
                "line for an item they declared an interest in, the heading or \"restricted\" for one they may not read); their own " +
                "comments, the officers everyone's but on items they are recused from; once approved (E06 T7), the record or the " +
                "reader's approved copy (a PDF/A record of the same set), its versions and its check; the corrections to the " +
                "approved minutes (E06 T8), one on an item the reader may not read in full without its text",
        ),
        EXTRACTS(
            "Certified resolution extracts (E06 T8): a resolution's extracts and one extract's PDF/A, for the committee's officers, " +
                "forums.manage, forum.read and the memo's readers who see the resolution (members 403); the resolution only, " +
                "never the vote, names or discussion",
        ),
        ANALYTICS(
            "Meeting analytics, the committee's detail and its attendance export (E08 T4): counts only, never an item; a recused or " +
                "restricted viewer's decision, deferral, late-paper and action counts leave the item out (AnalyticsLeakIT's differential)",
        ),
        REGISTER(
            "The decision register across committees (E08 T2): its scope, and the search's rows, totals, facets and order; a decision " +
                "the viewer may not see in full is a restricted line (committee, meeting, item number, number and state) that no text, " +
                "outcome, memo type or exception filter matches and no outcome facet counts; nothing above clearance or outside scope. " +
                "Its export (E08 T3): the same rows as XLSX or PDF for officers and oversight (members 403), lines as " +
                "\"Restricted item\", the number check without the reason of a void the viewer may not see in full",
        ),
        BOOK(
            "The board book (Phase 5 E01 T4): officers only in E01 (the status, the preview \"as\", a book's PDF, compile " +
                "again; 404 to everyone else); a book carries nothing its readers' views withhold, in its pages, outline, " +
                "metadata or text file, and the status and audit details hold ids and counts only; a recused officer gets no " +
                "readerIds, no preview and only books within their own view",
        ),
        COPY(
            "The readers' watermarked copies (Phase 5 E02 T3): officers only in E02 (the copies' progress in the status, " +
                "someone's copy and older versions in the preview \"as\", what changed in a revision, a copy's PDF; 404 to " +
                "everyone else); a copy carries nothing its owner's view withholds, an older one is served only while its book " +
                "is within its owner's view now, a change names no line that left a book, and the stored summaries and the " +
                "book.copy.* audit details hold ids, numbers, codes and counts only; a recused officer gets counts only. E03 T3: " +
                "members read their own book (mine: state, current copy, items map, what changed, earlier versions) and open their " +
                "own copies, the current one and earlier ones while within their view now; an item's id only on a line they see. " +
                "E03 T4: search, print and download of one's own copy only, hits from its own book, print and download audits " +
                "with ids, numbers and the code",
        ),
        ANNOTATION(
            "A member's own annotations on their board book (Phase 5 E04 T2): the list for one of their own served copies, their " +
                "operations and their feed; never anyone else's (no endpoint names another person, an officer's preview included); " +
                "an annotation whose item they are recused from, or whose paper they may no longer read, hidden entirely from the " +
                "list, the feed and the operations until access returns; the book.annotations.changed audit with counts only. " +
                "E04 T3: notes shared with a reader, by name or with the secretary, only in their current copy, within their view " +
                "and while the author reads the meeting and is not recused from the item (both ways, at every read); named members " +
                "must see the item; the recipients list names readers only; the notice names the author, committee and date only; " +
                "the book.annotation.shared audit with ids only. E04 T4: one's own current copy with one's own visible notes, only " +
                "where the download rule allows it, prepared in the background, served once to its owner and deleted after the " +
                "download or an hour; its state names no note; the book.annotations.exported audit with ids and counts only",
        ),
        VOTES(
            "Votes in the meeting (Phase 5 E05 T3, T4): one vote, a meeting's votes, the votes waiting for me, casting a ballot " +
                "and the chair's casting vote: only on an item the viewer sees in full and is not recused from (404 otherwise, " +
                "the vote's existence included); progress names for officers only, nobody's choice before close; the motion is the " +
                "item's content",
        ),
        LIVE(
            "The live stream with a meeting (Phase 5 E07 T2, ADR-0079): the audience's topic for anyone who sees the meeting, the " +
                "officers' (the notes per item) only for secretaries recused from nothing; hints are kinds and ids, the meeting's and " +
                "the current item's only: never a vote, user, seat or declaration's item, never text",
        ),
        DIRECTOR(
            "Simple view's pages (Phase 5 E08, ADR-0082): composed in the browser from the reads of other surfaces only, with " +
                "the query the pages send (my meetings, and from 120 days back for Board books; the votes and the signatures " +
                "waiting; my open actions; one's own book); the choice itself (GET /me/director-mode) names no meeting or item",
        ),
        ROOM(
            "Review rooms (Phase 5 E09, ADR-0083): the room page, the officers' tracker, signing off on a matter, my review rooms " +
                "and the committee's rooms. 404 to anyone not invited (an uninvited member, forum.read, a guest) and to an invitee " +
                "once the room has closed (but their own sign-offs); a matter by the one paper rule with recusal (a hidden title " +
                "never, a recused matter as its line only, no sign-off on either); a comment to its author and to officers not " +
                "recused from the matter only, the tracker leaving out matters the officer is recused from; the room's papers in " +
                "its book by the same rule",
        ),
    }

    /** The meeting module's endpoints that any person of the audience may call, and the surface each one is. */
    val endpoints: Map<String, Surface> =
        mapOf(
            "GET /api/v1/meetings/{meetingId}/agenda" to Surface.MEMBERS_AGENDA,
            "GET /api/v1/meetings/{meetingId}/agenda/revisions" to Surface.REVISION_LIST,
            "GET /api/v1/meetings/{meetingId}/papers/{paperId}/content" to Surface.PAPER_CONTENT,
            "POST /api/v1/meetings/{meetingId}/agenda/items/{itemId}/discussion-requests" to Surface.CONSENT_REQUESTS,
            "POST /api/v1/meetings/{meetingId}/agenda/items/{itemId}/discussion-requests/mine/withdraw" to Surface.CONSENT_REQUESTS,
            "POST /api/v1/meetings/{meetingId}/seen" to Surface.WHAT_CHANGED,
            "GET /api/v1/me/meetings" to Surface.MY_MEETINGS,
            "GET /api/v1/meetings/{meetingId}" to Surface.MEETING,
            "GET /api/v1/forums/{forumId}/meetings" to Surface.MEETING,
            "GET /api/v1/meetings/{meetingId}/declarations/mine" to Surface.DECLARATIONS,
            // Phase 5 E03 T3: the members' own book, a copy's detail and a copy's PDF (their own copies; officers as E02).
            "GET /api/v1/meetings/{meetingId}/book/mine" to Surface.COPY,
            "GET /api/v1/meetings/{meetingId}/book/copies/{copyId}" to Surface.COPY,
            "GET /api/v1/meetings/{meetingId}/book/copies/{copyId}/content" to Surface.COPY,
            // Phase 5 E03 T4: search, print and download of one's own copy (hits from that copy's own book only).
            "POST /api/v1/meetings/{meetingId}/book/copies/{copyId}/search" to Surface.COPY,
            "POST /api/v1/meetings/{meetingId}/book/copies/{copyId}/prints" to Surface.COPY,
            "GET /api/v1/meetings/{meetingId}/book/copies/{copyId}/download" to Surface.COPY,
            // Phase 5 E04 T2: one's own annotations (the list for one's own copy, the operations, the feed); nobody else's.
            "GET /api/v1/meetings/{meetingId}/book/annotations" to Surface.ANNOTATION,
            "POST /api/v1/meetings/{meetingId}/book/annotations/ops" to Surface.ANNOTATION,
            "GET /api/v1/meetings/{meetingId}/book/annotations/ops" to Surface.ANNOTATION,
            // Phase 5 E04 T3: whom one may share a note with (the meeting's other readers by name, and the secretary).
            "GET /api/v1/meetings/{meetingId}/book/annotations/recipients" to Surface.ANNOTATION,
            // Phase 5 E04 T4: one's own copy with notes, by the download rule (start, state, the file once); nobody else's.
            "POST /api/v1/meetings/{meetingId}/book/copies/{copyId}/annotated" to Surface.ANNOTATION,
            "GET /api/v1/meetings/{meetingId}/book/copies/{copyId}/annotated/status" to Surface.ANNOTATION,
            "GET /api/v1/meetings/{meetingId}/book/copies/{copyId}/annotated" to Surface.ANNOTATION,
            // Phase 5 E09: the room module's reads and the invitees' sign-off (the ROOM surface, probed on a planted room).
            "GET /api/v1/meetings/{meetingId}/room" to Surface.ROOM,
            "GET /api/v1/meetings/{meetingId}/room/sign-offs" to Surface.ROOM,
            "POST /api/v1/meetings/{meetingId}/items/{itemId}/sign-offs" to Surface.ROOM,
            "GET /api/v1/me/review-rooms" to Surface.ROOM,
            "GET /api/v1/forums/{forumId}/review-rooms" to Surface.ROOM,
            "POST /api/v1/meetings/{meetingId}/items/{itemId}/declarations" to Surface.DECLARATIONS,
            "POST /api/v1/meetings/{meetingId}/declarations/{declarationId}/intent" to Surface.DECLARATIONS,
            "POST /api/v1/meetings/{meetingId}/declarations/{declarationId}/ruling" to Surface.DECLARATIONS,
            "POST /api/v1/meetings/{meetingId}/declarations/{declarationId}/withdraw" to Surface.DECLARATIONS,
            "POST /api/v1/meetings/{meetingId}/declarations/review" to Surface.DECLARATIONS,
            // The decider's late requests (E04 §1.7 as built): anyone who sees the meeting; only what they decide, by the rule.
            "GET /api/v1/meetings/{meetingId}/agenda/late-requests" to Surface.LATE_REQUESTS,
            "POST /api/v1/meetings/{meetingId}/agenda/late-requests/decisions" to Surface.LATE_REQUESTS,
            // The register across committees (E04 T4): forum.read, forums.manage and the committees' officers; 403 to others.
            "GET /api/v1/declarations" to Surface.REGISTERS,
            "GET /api/v1/declarations/export" to Surface.REGISTERS,
            // "Add to my calendar" (E05 T2): the meeting's time, place and link only, never an item (InvitationContentIT).
            "GET /api/v1/meetings/{meetingId}/calendar.ics" to Surface.INVITATIONS,
            // Replies (E05 T3): answers, notes and counts; never an item (an alternate's recusals are AlternateRecusalIT).
            "GET /api/v1/meetings/{meetingId}/rsvp/mine" to Surface.INVITATIONS,
            "PUT /api/v1/meetings/{meetingId}/rsvp/mine" to Surface.INVITATIONS,
            "GET /api/v1/meetings/{meetingId}/rsvps" to Surface.INVITATIONS,
            // Attendance and the live quorum (E05 T4, per item T5): people, states, times, item ids and numbers.
            "GET /api/v1/meetings/{meetingId}/attendance" to Surface.QUORUM,
            "GET /api/v1/meetings/{meetingId}/quorum" to Surface.QUORUM,
            // A decision's snapshot (E05 T5): officers and forum.read; the override's reason for officers not recused only.
            "GET /api/v1/meetings/{meetingId}/quorum/snapshots/{snapshotId}" to Surface.QUORUM,
            // Decisions (E06 T3): the list as each person may see it, and an item's history (officers and forum.read, seeing it in full).
            "GET /api/v1/meetings/{meetingId}/decisions" to Surface.DECISIONS,
            "GET /api/v1/meetings/{meetingId}/items/{itemId}/decision/entries" to Surface.DECISIONS,
            // Actions (E07 T3): by the one rule (ActionAccess), on the action's copied item columns with the recusal EXISTS.
            "GET /api/v1/actions/{actionId}" to Surface.ACTIONS,
            "GET /api/v1/meetings/{meetingId}/actions" to Surface.ACTIONS,
            "GET /api/v1/me/actions" to Surface.ACTIONS,
            // A memo's actions, given from it or on an item that is it: each by the same rule.
            "GET /api/v1/memos/{memoId}/actions" to Surface.ACTIONS,
            // 2026-12-14: Committee actions with words and RAG, by the same rule; the words match only rows already readable.
            "POST /api/v1/me/actions/query" to Surface.ACTIONS,
            // E06 T4: the register (officers, forums.manage, forum.read), its check, and one resolution (also its memo's readers).
            "GET /api/v1/forums/{forumId}/resolutions" to Surface.RESOLUTIONS,
            "GET /api/v1/forums/{forumId}/resolutions/check" to Surface.RESOLUTIONS,
            "GET /api/v1/resolutions/{resolutionId}" to Surface.RESOLUTIONS,
            // E06 T5: the minutes page (secretaries and forums.manage while drafting; 404 to everyone else).
            "GET /api/v1/meetings/{meetingId}/minutes" to Surface.MINUTES,
            // E06 T6: the reviewer's answer, the confirmation and the stamps (the chair), the reader's copy and the comments.
            "POST /api/v1/meetings/{meetingId}/minutes/review" to Surface.MINUTES,
            "POST /api/v1/meetings/{meetingId}/minutes/confirm" to Surface.MINUTES,
            "GET /api/v1/meetings/{meetingId}/minutes/approvals" to Surface.MINUTES,
            "POST /api/v1/meetings/{meetingId}/minutes/approvals/{approvalId}/check" to Surface.MINUTES,
            "GET /api/v1/meetings/{meetingId}/minutes/document" to Surface.MINUTES_COPIES,
            "GET /api/v1/meetings/{meetingId}/minutes/comments" to Surface.MINUTES_COPIES,
            "POST /api/v1/meetings/{meetingId}/minutes/comments" to Surface.MINUTES_COPIES,
            // E06 T7: the approved minutes' record (the reader's approved copy), its versions and its check.
            "GET /api/v1/meetings/{meetingId}/minutes/record" to Surface.MINUTES_COPIES,
            "GET /api/v1/meetings/{meetingId}/minutes/records" to Surface.MINUTES_COPIES,
            "POST /api/v1/meetings/{meetingId}/minutes/records/{version}/check" to Surface.MINUTES_COPIES,
            // E06 T8: the corrections to the approved minutes (their readers; a correction on an item they may not read in
            // full without its text), the approver's answer, and the certified extracts of a resolution.
            "GET /api/v1/meetings/{meetingId}/minutes/corrections" to Surface.MINUTES_COPIES,
            "POST /api/v1/meetings/{meetingId}/minutes/corrections/{correctionId}/decide" to Surface.MINUTES,
            "GET /api/v1/resolutions/{resolutionId}/extracts" to Surface.EXTRACTS,
            "GET /api/v1/resolutions/{resolutionId}/extracts/{extractId}/content" to Surface.EXTRACTS,
            // E07 T4: the timeline, by the same rule.
            "GET /api/v1/actions/{actionId}/entries" to Surface.ACTIONS,
            // E07 T7: the action taken report of a meeting's agenda revision, and its PDF: each reader's rows by the rule.
            "GET /api/v1/meetings/{meetingId}/action-report" to Surface.ACTION_REPORT,
            "GET /api/v1/meetings/{meetingId}/action-report/pdf" to Surface.ACTION_REPORT,
            // E07 T8: the committee's tracker and its export, by the same rule (the totals from the same predicate).
            "GET /api/v1/forums/{forumId}/actions" to Surface.TRACKER,
            "GET /api/v1/forums/{forumId}/actions/export" to Surface.TRACKER,
            // E08 T2: the register (officers and members of their committees, forums.manage and forum.read; 403 to others), by
            // the one rule in search_find_decisions with the viewer's recusals read in the request.
            "GET /api/v1/decision-register/scope" to Surface.REGISTER,
            "POST /api/v1/decision-register/search" to Surface.REGISTER,
            // E08 T3: its export, the same rows by the same rule (officers and oversight; members 403), its files in EXPORTS.
            "POST /api/v1/decision-register/export" to Surface.REGISTER,
            // E08 T4: analytics, counts of what the viewer sees in full (members their own attendance row, no late counts).
            "GET /api/v1/analytics/committees" to Surface.ANALYTICS,
            "GET /api/v1/analytics/committees/{forumId}" to Surface.ANALYTICS,
            "GET /api/v1/analytics/committees/{forumId}/attendance/export" to Surface.ANALYTICS,
            // Phase 5 E05 T3: votes by the meeting's one rule (VoteScenes): 404 to anyone who does not see the item in full or is
            // recused from it; a ballot is the reader's own.
            "GET /api/v1/votes/{voteId}" to Surface.VOTES,
            "GET /api/v1/meetings/{meetingId}/votes" to Surface.VOTES,
            "GET /api/v1/me/votes" to Surface.VOTES,
            "POST /api/v1/votes/{voteId}/ballots" to Surface.VOTES,
            // T4: the chair's casting vote on a tie, by the same rule as a ballot.
            "POST /api/v1/votes/{voteId}/casting" to Surface.VOTES,
            // Feature update 12: a written decision's page of answers, by the vote's own reading rule.
            "GET /api/v1/votes/{voteId}/written-decision" to Surface.VOTES,
            // Phase 5 E07 T2: the live stream, with a meeting: its topics are the audience's, its hints ids only.
            "GET /api/v1/live" to Surface.LIVE,
        )

    /**
     * Endpoints only the forum's officers may call (404 or 403 for everyone else, `p4-e03-*.yaml`), with why. Officers see
     * the draft and every paper by role (design E03 §4); E04 narrows them for recusals and gives these a recused probe.
     */
    val officersOnly: Map<String, String> =
        listOf(
            "GET /api/v1/meetings/{meetingId}/agenda/draft",
            "GET /api/v1/meetings/{meetingId}/agenda/publish-preview",
        ).associateWith { "the working draft, for officers" } +
            mapOf("GET /api/v1/meetings/{meetingId}/agenda/preview" to "the preview, for officers (its content is the PREVIEW surface)") +
            mapOf(
                "GET /api/v1/me/committee-work" to
                    "my committee work (redesign E11 T2): a secretary's own committees, counts and the next meeting's start; no item",
            ) +
            listOf(
                "POST /api/v1/meetings/{meetingId}/agenda",
                "POST /api/v1/meetings/{meetingId}/agenda/sections",
                "PATCH /api/v1/meetings/{meetingId}/agenda/sections/{sectionId}",
                "POST /api/v1/meetings/{meetingId}/agenda/sections/{sectionId}/remove",
                "POST /api/v1/meetings/{meetingId}/agenda/moves",
                "POST /api/v1/meetings/{meetingId}/agenda/items",
                "PATCH /api/v1/meetings/{meetingId}/agenda/items/{itemId}",
                "POST /api/v1/meetings/{meetingId}/agenda/items/{itemId}/remove",
                "POST /api/v1/meetings/{meetingId}/agenda/items/{itemId}/papers",
                "PATCH /api/v1/meetings/{meetingId}/agenda/papers/{paperId}",
                "POST /api/v1/meetings/{meetingId}/agenda/papers/{paperId}/remove",
                "POST /api/v1/meetings/{meetingId}/agenda/publish",
                "POST /api/v1/meetings/{meetingId}/agenda/chair-request",
            ).associateWith { "the builder: secretaries and forums.manage, answered with the draft" } +
            listOf(
                "POST /api/v1/meetings/{meetingId}/agenda/chair-agreement",
                "POST /api/v1/meetings/{meetingId}/agenda/chair-comments",
                "POST /api/v1/meetings/{meetingId}/agenda/items/{itemId}/late-decision",
                "POST /api/v1/meetings/{meetingId}/agenda/papers/{paperId}/late-decision",
            ).associateWith { "the chair's part (or a secretary on the chair's behalf), answered with the draft" } +
            listOf(
                "POST /api/v1/forums/{forumId}/meetings",
                "PATCH /api/v1/meetings/{meetingId}",
                "POST /api/v1/meetings/{meetingId}/schedule",
                "POST /api/v1/meetings/{meetingId}/reschedule",
                "POST /api/v1/meetings/{meetingId}/start",
                "POST /api/v1/meetings/{meetingId}/end",
                "POST /api/v1/meetings/{meetingId}/cancel",
                "POST /api/v1/meetings/{meetingId}/guests",
                "POST /api/v1/meetings/{meetingId}/guests/{userId}/remove",
            ).associateWith { "running the meeting: secretaries and forums.manage, answered with the meeting (no item content)" } +
            listOf(
                "POST /api/v1/meetings/{meetingId}/circulate",
                "POST /api/v1/meetings/{meetingId}/withdraw",
                "POST /api/v1/meetings/{meetingId}/remind-voters",
            ).associateWith {
                "running a circulation (Phase 5 E05 T6, T7): secretaries and forums.manage, answered with the meeting or a count"
            } +
            listOf(
                "POST /api/v1/meetings/{meetingId}/open-room",
                "POST /api/v1/meetings/{meetingId}/extend-room",
                "POST /api/v1/meetings/{meetingId}/close-room",
                "GET /api/v1/meetings/{meetingId}/invitees",
                "POST /api/v1/meetings/{meetingId}/invitees",
                "DELETE /api/v1/meetings/{meetingId}/invitees/{userId}",
            ).associateWith {
                "running a review room (Phase 5 E09 T2, T3): secretaries and forums.manage, answered with the meeting or people only"
            } +
            mapOf(
                "POST /api/v1/meetings/{meetingId}/remind-reviewers" to
                    "\"Remind now\" in a review room (Phase 5 E09 T5): secretaries and forums.manage, answered with a count and a " +
                    "time; matters the secretary is recused from left out (officer probe; the ROOM probes remind on a room)",
            ) +
            mapOf(
                "GET /api/v1/meetings/{meetingId}/invitations" to "the invitations panel (E05 T2): officers, people and delivery only",
                "POST /api/v1/meetings/{meetingId}/invitations/resend" to "resending invitations (E05 T2): secretaries and forums.manage",
                "PUT /api/v1/meetings/{meetingId}/rsvps/{userId}" to "recording an answer on someone's behalf (E05 T3): secretaries",
                "GET /api/v1/meetings/{meetingId}/declarations" to
                    "the meeting register (E04 T4): officers, the chair and vice-chair; a recused officer's own row only (REGISTERS probe)",
                "POST /api/v1/meetings/{meetingId}/declarations/remind" to
                    "the declarations reminder (E04 T4): secretaries and forums.manage, names no item (REGISTERS probe)",
                "POST /api/v1/meetings/{meetingId}/attendance/events" to "recording attendance (E05 T4): secretaries and forums.manage",
                "POST /api/v1/meetings/{meetingId}/attendance/arrivals" to
                    "marking arrivals at once (E05 T4): secretaries and forums.manage",
                "POST /api/v1/meetings/{meetingId}/attendance/events/{eventId}/void" to "voiding an attendance event (E05 T4): secretaries",
                "POST /api/v1/meetings/{meetingId}/progress" to
                    "the item in progress (E05 T4, E07 T2): secretaries, forums.manage and the chair presiding; the mover's name and role",
                "GET /api/v1/meetings/{meetingId}/quorum/changes" to "the quorum lost and restored (E05 T4): officers",
                "GET /api/v1/meetings/{meetingId}/quorum/forecast" to
                    "the forecast from the replies (E05 T5): officers, numbers only (QUORUM probe)",
                "PUT /api/v1/meetings/{meetingId}/items/{itemId}/decision" to
                    "recording and correcting a decision (E06 T3): secretaries and forums.manage not recused (recusal columns)",
                "POST /api/v1/meetings/{meetingId}/sections/{sectionId}/decision" to
                    "a consent section in one action (E06 T3): secretaries not recused from any of its items (recusal columns)",
                "GET /api/v1/meetings/{meetingId}/items/{itemId}/notes" to
                    "the secretary's notes (E06 T3): secretaries not recused; nobody else knows of them (recusal columns)",
                "PUT /api/v1/meetings/{meetingId}/items/{itemId}/notes" to
                    "saving the notes (E06 T3): secretaries not recused (recusal columns)",
                "GET /api/v1/forums/{forumId}/decisions/to-be-ratified" to
                    "the committee's decisions to be ratified (E06 T3): secretaries; ids, numbers and outcomes only (officer probe)",
                "POST /api/v1/meetings/{meetingId}/actions" to
                    "raising an action (E07 T3): secretaries and forums.manage not recused from the item (recusal columns)",
                "POST /api/v1/meetings/{meetingId}/actions/issue" to
                    "issuing a meeting's drafts (E07 T3): secretaries; none of an item they are recused from (officer probe)",
                "POST /api/v1/forums/{forumId}/actions" to "a direct action (E07 T3): secretaries; no item (officer probe)",
                "PATCH /api/v1/actions/{actionId}" to "editing a draft (E07 T3): secretaries not recused (recusal columns)",
                "POST /api/v1/actions/{actionId}/discard" to "discarding a draft (E07 T3): secretaries not recused (recusal columns)",
                "POST /api/v1/actions/{actionId}/issue" to "issuing a draft (E07 T3): secretaries not recused (recusal columns)",
                "PUT /api/v1/forums/{forumId}/resolution-counters/{period}" to
                    "the starting resolution number (E06 T4): forums.manage with a step-up; no item at all (officer probe)",
                "POST /api/v1/meetings/{meetingId}/minutes/draft" to
                    "making the minutes' draft (E06 T5): secretaries not recused from any item; answered with the page (officer probe)",
                "POST /api/v1/meetings/{meetingId}/minutes/items/{itemId}/regenerate" to
                    "filling an item of the draft again (E06 T5): secretaries not recused from any item (recusal columns)",
                "POST /api/v1/actions/{actionId}/memos" to
                    "raising a follow-up memo (E07 T6): the action's owner and contributors; 404 to anyone recused who is not " +
                    "involved (recusal columns)",
                "POST /api/v1/actions/{actionId}/memos/link" to
                    "linking a follow-up memo (E07 T6): the owner, contributors and secretaries not recused (recusal columns)",
                // E07 T4: progress, dates, owners and endings; every one finds the action by the one rule first, so a recused
                // viewer who is not involved gets 404, and a recused officer who is gets 403 RECUSED (ActionStateMachineTest).
                "POST /api/v1/actions/{actionId}/updates" to
                    "a progress update (E07 T4): the owner, contributors and secretaries not recused (recusal columns)",
                "POST /api/v1/actions/{actionId}/started" to
                    "I have started (E07 T4): the owner, or a secretary for them (recusal columns)",
                "POST /api/v1/actions/{actionId}/due-requests" to "asking for a new date (E07 T4): the owner (recusal columns)",
                "POST /api/v1/actions/{actionId}/due-requests/{requestId}/decide" to
                    "answering a date request (E07 T4): a secretary or the chair not recused (recusal columns)",
                "POST /api/v1/actions/{actionId}/due" to
                    "changing the date (E07 T4): secretaries not recused, or the owner (recusal columns)",
                "POST /api/v1/actions/{actionId}/rag" to
                    "overriding the colour (E07 T4): a secretary or the chair not recused (recusal columns)",
                "DELETE /api/v1/actions/{actionId}/rag" to "clearing the override (E07 T4): as overriding (recusal columns)",
                "POST /api/v1/actions/{actionId}/owner" to "a new owner (E07 T4): secretaries not recused (recusal columns)",
                "POST /api/v1/actions/{actionId}/cancel" to "cancelling (E07 T4): a secretary or the chair not recused (recusal columns)",
                "POST /api/v1/actions/{actionId}/reopen" to "reopening (E07 T4): secretaries not recused (recusal columns)",
                // E07 T5: closure; marking done and verifying find the action by the one rule first (404 to a recused viewer).
                "POST /api/v1/actions/{actionId}/done" to "marking as done (E07 T5): whoever holds the owner's task (recusal columns)",
                "POST /api/v1/actions/{actionId}/verify" to
                    "verifying (E07 T5): the verifier pool, never the owner, a contributor or the recused (recusal columns)",
                "POST /api/v1/meetings/{meetingId}/actions/close-agreed" to
                    "closing the actions agreed at a meeting (E07 T5): the verifiers; an unseen action is NOT_FOUND (officer probe)",
                "POST /api/v1/actions/{actionId}/report-hold" to
                    "holding an action back from the next report (E07 T7): secretaries not recused (recusal columns)",
                "POST /api/v1/forums/{forumId}/actions/ask-for-updates" to
                    "asking owners for an update (E07 T7): secretaries; only the actions they see by the rule (officer probe)",
                "GET /api/v1/forums/{forumId}/actions/suggested-due" to
                    "the committee type's suggested due date (E07 follow-up): secretaries; a date and a meeting id, no item " +
                    "(officer probe)",
            ) +
            listOf(
                "POST /api/v1/meetings/{meetingId}/minutes/send-for-review",
                "POST /api/v1/meetings/{meetingId}/minutes/circulate",
                "PUT /api/v1/meetings/{meetingId}/minutes/comments-until",
                "POST /api/v1/meetings/{meetingId}/minutes/withdraw",
                "POST /api/v1/meetings/{meetingId}/minutes/end-circulation",
                "POST /api/v1/meetings/{meetingId}/minutes/comment-requests",
                "POST /api/v1/meetings/{meetingId}/minutes/comments/{commentId}/response",
            ).associateWith { "the minutes' circulation (E06 T6): secretaries and forums.manage, answered with the page (officer probe)" } +
            mapOf(
                "POST /api/v1/meetings/{meetingId}/minutes/corrections" to
                    "proposing a correction to approved minutes (E06 T8): secretaries not recused from the item (recusal columns)",
                "POST /api/v1/resolutions/{resolutionId}/extracts" to
                    "issuing a certified extract (E06 T8): secretaries not recused, with a step-up; no item content (officer probe)",
                "GET /api/v1/meetings/{meetingId}/minutes/preview" to
                    "another reader's copy (E06 T6): secretaries, their own recusals applying (officer probe)",
                "POST /api/v1/meetings/{meetingId}/minutes/record/retry" to
                    "making a failed record again (the fix after E08 T10): secretaries not recused from any item; answered " +
                    "with the record's versions as the secretary reads them (officer probe)",
                "POST /api/v1/meetings/{meetingId}/items/{itemId}/votes" to
                    "preparing a vote on an item (Phase 5 E05 T3): secretaries not recused from it (recusal columns)",
            ) +
            listOf(
                "PUT /api/v1/votes/{voteId}",
                "POST /api/v1/votes/{voteId}/open",
                "POST /api/v1/votes/{voteId}/close",
                "POST /api/v1/votes/{voteId}/cancel",
                "POST /api/v1/votes/{voteId}/ballots/on-behalf",
            ).associateWith {
                "running a vote (Phase 5 E05 T3): secretaries not recused from its item, answered with the vote (recusal columns)"
            } +
            mapOf(
                "GET /api/v1/meetings/{meetingId}/book" to
                    "the board book's status (Phase 5 E01 T4): officers; ids and counts, readerIds only for an officer recused " +
                    "from no item (BOOK surface, officer probe)",
                "GET /api/v1/meetings/{meetingId}/book/as/{userId}" to
                    "someone's board book now (Phase 5 E01 T4): officers recused from no item, 403 RECUSED (officer probe)",
                "GET /api/v1/meetings/{meetingId}/book/books/{bookId}/content" to
                    "a board book's PDF (Phase 5 E01 T4): officers, a book within their own view only (BOOK surface, officer probe)",
                "POST /api/v1/meetings/{meetingId}/book/compile" to
                    "compile the board book again (Phase 5 E01 T4): secretaries and forums.manage; answered with the status " +
                    "(officer probe); E02 T3 also puts failed copies back in line",
                "GET /api/v1/meetings/{meetingId}/book/changes" to
                    "what changed in a revision (Phase 5 E02 T3): officers; titles only from the new book and only when it is " +
                    "within their own view, counts only for an officer recused from an item (COPY surface, officer probe)",
            )

    /** The modules whose controllers must all be registered here (test plan E04, "Meta-test"); later epics add theirs. */
    val modules: List<String> =
        listOf(
            "com.memo.meeting",
            "com.memo.forum",
            "com.memo.minutes",
            "com.memo.actions",
            "com.memo.search",
            "com.memo.analytics",
            "com.memo.book",
            "com.memo.voting",
            "com.memo.live",
            "com.memo.signature",
            "com.memo.room",
        )

    /**
     * The search module's memo search endpoints and why none of them is an item surface: `search_memo` holds memos, their
     * notes and their files only, read by the memo's own rule; meeting papers, their extracted text and decisions are never
     * indexed there (design E04 §1.7, ADR-0054). The [Channel.SEARCH] probe searches every canary of a recused item.
     */
    val search: Map<String, String> =
        listOf(
            "POST /api/v1/search",
            "POST /api/v1/search/memos",
            "POST /api/v1/search/suggest",
        ).associateWith { "memo search: memos by the memo's own rule; no paper, agenda item or decision is indexed (SEARCH probe)" } +
            listOf(
                "GET /api/v1/saved-searches",
                "POST /api/v1/saved-searches",
                "PUT /api/v1/saved-searches/{id}",
                "DELETE /api/v1/saved-searches/{id}",
            ).associateWith { "saved memo searches: their owner's criteria only, no result is stored" }

    /**
     * The signature module's endpoints (Phase 5 E06 T3 and T4, ADR-0077): the request surfaces, the signed document and its
     * check are probed for a recused secretary and a recused member, with canaries, in
     * [com.memo.signature.SignatureLeakIT]; the status endpoints carry no item.
     */
    val signatures: Map<String, String> =
        listOf(
            "GET /api/v1/signatures/requests/{id}",
            "GET /api/v1/signatures/requests",
            "GET /api/v1/me/signatures",
            "POST /api/v1/signatures/requests",
            "POST /api/v1/signatures/requests/{id}/cancel",
            "POST /api/v1/signatures/requests/{id}/sign",
            "POST /api/v1/signatures/requests/{id}/slots/{slotId}/signer",
            "POST /api/v1/signatures/requests/{id}/check",
            "GET /api/v1/signatures/requests/{id}/document",
        ).associateWith { "signature requests: the document's own read rule, 404 to the recused (SignatureLeakIT)" } +
            listOf(
                "GET /api/v1/signatures/status",
                "GET /api/v1/signatures/anchors/{id}/certificate",
            ).associateWith { "signing's status and trust anchors (E06 T2): the installation's, no meeting data" } +
            listOf(
                "GET /api/v1/me/signing-certificate",
            ).associateWith { "the signer's own certificate (E06 T6): their name and certificate, no meeting data" }

    /**
     * Meetings without a committee (ADR-0085): nobody is recused there, since an interest is declared to a committee's chair.
     * [OpenMeetingAccessIT] probes them, and every other endpoint that names a meeting, for everyone who is neither
     * organising nor invited, with canaries.
     */
    val open: Map<String, String> =
        listOf(
            "POST /api/v1/meetings",
            "POST /api/v1/meetings/{meetingId}/send",
            "GET /api/v1/meetings/{meetingId}/agreed",
            "PUT /api/v1/meetings/{meetingId}/items/{itemId}/agreed",
            "POST /api/v1/meetings/{meetingId}/agreed/share",
            "POST /api/v1/meetings/{meetingId}/hand-over",
            "GET /api/v1/meetings/{meetingId}/given-actions",
            "POST /api/v1/meetings/{meetingId}/items/{itemId}/given-actions",
            "GET /api/v1/meetings/{meetingId}/guests/{userId}/memos",
            "POST /api/v1/meetings/{meetingId}/items/{itemId}/memo/remind",
            "POST /api/v1/meetings/{meetingId}/items/{itemId}/memo/tell",
            "POST /api/v1/meetings/{meetingId}/items/{itemId}/memo/keep",
        ).associateWith { "a meeting without a committee: its organiser and the people invited only, 409 at a committee's" } +
            listOf(
                "GET /api/v1/memos/{memoId}/meetings",
                "POST /api/v1/memos/{memoId}/meetings",
                "POST /api/v1/memos/{memoId}/meetings/{itemId}/answer",
            ).associateWith {
                "a memo at meetings (ADR-0086): the memo's readers only; a meeting's title only for its people or as agreed"
            } +
            listOf(
                "GET /api/v1/admin/report-limits",
                "PUT /api/v1/admin/report-limits",
            ).associateWith { "the organisation's limits for Committee reports: three numbers, no committee, meeting or item" } +
            listOf(
                "GET /api/v1/admin/users/{userId}/left-meetings",
                "POST /api/v1/admin/users/{userId}/left-meetings/{meetingId}/pass-on",
            ).associateWith { "the meetings of a closed account: the date and the people's names, no title, item or level" } +
            listOf(
                "POST /api/v1/memos/{memoId}/actions",
            ).associateWith { "an action from a memo (ADR-0087): its author, co-authors and approvers; no meeting's item at all" } +
            listOf(
                "GET /api/v1/meetings/{meetingId}/committee-terms",
                "POST /api/v1/meetings/{meetingId}/committee-requests",
                "POST /api/v1/meetings/{meetingId}/committee-request/withdraw",
            ).associateWith { "making a meeting formal: a meeting without a committee, its organiser only, 409 at a committee's" } +
            listOf(
                "GET /api/v1/meetings/{meetingId}/committee",
            ).associateWith { "the meetings linked with one the viewer opens: a name and a date, of those they may open, never an item" } +
            listOf(
                "GET /api/v1/me/committee-requests",
                "POST /api/v1/committee-requests/{requestId}/accept",
                "POST /api/v1/committee-requests/{requestId}/decline",
            ).associateWith { "a request to a committee, for its secretaries: how many items and papers, never which" }

    /** Every endpoint registered here: the surfaces, the officers', the forum module's, the memo search's and the open meetings'. */
    val registered: Set<String> get() =
        endpoints.keys + officersOnly.keys + forum.keys + search.keys + signatures.keys + open.keys

    /**
     * What reaches a person about an item beyond the meeting module's endpoints (test plan E04, "Surfaces"): each has a
     * recusal probe in [RecusalLeakIT].
     */
    enum class Channel(
        val what: String,
    ) {
        IN_APP("In-app notifications (`/me/notifications`): publication, changes, declarations, requests"),
        MAIL("Every email of the scenario (agenda, declarations, late papers, invitations and their calendar files), from Mailpit"),
        EXPORTS(
            "The registers' and the action tracker's XLSX exports (their surfaces' probes), the decision register's XLSX and PDF " +
                "(every cell and the PDF's text, E08 T3) and the meeting's calendar file",
        ),
        SEARCH("Memo search: meeting papers and their extracted text are never indexed (design E04 §1.7, ADR-0054)"),
        AUDIT("The audit viewer and the verifiable export: declarations carry hashes of the nature, never the text"),
        FORUM_QUEUE("The committee's submissions: officers by role, everyone else by the memo's own rule (design E04 §1.4)"),
    }

    /**
     * The forum module's endpoints and why none of them is an item surface: committee set-up carries no meeting at all;
     * submissions are the memo's cover sheet, which the committee's officers read by role and everyone else by the memo's own
     * rule. A recusal does not change memo access (design E04 §1.4); the meeting register flags a recused officer who still
     * reads the memo (`alsoReadsMemo`), and the [Channel.FORUM_QUEUE] probe checks that a recused member reads no queue.
     */
    val forum: Map<String, String> =
        listOf(
            "GET /api/v1/forums",
            "POST /api/v1/forums",
            "GET /api/v1/forums/{forumId}",
            "PATCH /api/v1/forums/{forumId}",
            "POST /api/v1/forums/{forumId}/dissolve",
            "POST /api/v1/forums/{forumId}/clone",
            "GET /api/v1/forums/{forumId}/policy",
            "GET /api/v1/me/forums",
            "GET /api/v1/forums/{forumId}/members",
            "POST /api/v1/forums/{forumId}/members",
            "PATCH /api/v1/forums/{forumId}/members/{memberId}",
            "POST /api/v1/forums/{forumId}/members/{memberId}/end",
            "POST /api/v1/forums/{forumId}/members/{memberId}/renew",
            "POST /api/v1/forums/{forumId}/members/{memberId}/change-role",
            "POST /api/v1/forums/{forumId}/members/{memberId}/withdraw",
            "POST /api/v1/forums/quorum-preview",
            "POST /api/v1/forums/voting-preview",
        ).associateWith { "committees and their members: no meeting or item content" } +
            mapOf(
                "GET /api/v1/forums/{forumId}/refer-targets" to
                    "the refer picker (redesign E09-a): names and codes of active committees only; no meeting, item or member",
                "GET /api/v1/forums/names" to
                    "the committee picker of a memo (ADR-0086): names and codes of active committees only; no meeting, item or member",
            ) +
            listOf(
                "GET /api/v1/me/director-mode",
                "PUT /api/v1/me/director-mode",
            ).associateWith {
                "Simple view (Phase 5 E08 T2): the person's own choice and whether it is on; no meeting, item, seat or position " +
                    "(the pages it shows are the DIRECTOR surface)"
            } +
            listOf(
                "GET /api/v1/admin/forum-types",
                "GET /api/v1/admin/forum-types/presets",
                "POST /api/v1/admin/forum-types",
                "GET /api/v1/admin/forum-types/{typeId}",
                "POST /api/v1/admin/forum-types/{typeId}/activate",
                "POST /api/v1/admin/forum-types/{typeId}/deactivate",
                "GET /api/v1/admin/forum-types/{typeId}/versions",
                "GET /api/v1/admin/forum-types/{typeId}/versions/{number}",
                "POST /api/v1/admin/forum-types/{typeId}/versions",
                "PUT /api/v1/admin/forum-types/{typeId}/versions/{number}",
                "POST /api/v1/admin/forum-types/{typeId}/versions/{number}/submit",
                "POST /api/v1/admin/forum-types/{typeId}/versions/{number}/approve",
                "POST /api/v1/admin/forum-types/{typeId}/versions/{number}/send-back",
                "GET /api/v1/admin/forum-types/{typeId}/versions/{number}/minutes-template",
                "POST /api/v1/admin/forum-types/{typeId}/versions/{number}/minutes-template/preview",
                "POST /api/v1/admin/forum-types/resolution-numbering/preview",
                "GET /api/v1/admin/forum-types/action-definitions",
            ).associateWith { "committee types (tenant administration): no meeting or item content" } +
            listOf(
                "GET /api/v1/admin/forum-types/{typeId}/versions/{number}/impact",
                "GET /api/v1/admin/forum-types/{typeId}/committees",
            ).associateWith {
                "a type draft's impact (redesign E11 T3): cleared committees' names, the next meeting's start, counts; no item or paper"
            } +
            listOf(
                "GET /api/v1/forums/{forumId}/submissions",
                "GET /api/v1/forums/{forumId}/submissions/{id}",
                "PATCH /api/v1/forums/{forumId}/submissions/{id}",
                "POST /api/v1/forums/{forumId}/submissions/{id}/accept",
                "POST /api/v1/forums/{forumId}/submissions/{id}/defer",
                "POST /api/v1/forums/{forumId}/submissions/{id}/return",
                "POST /api/v1/forums/{forumId}/submissions/{id}/decline",
                "POST /api/v1/forums/{forumId}/submissions/{id}/refer",
                "GET /api/v1/memos/{memoId}/forum-submissions",
                "POST /api/v1/memos/{memoId}/forum-submissions",
                "GET /api/v1/forums/{forumId}/submissions/ready",
            ).associateWith { "submissions: the memo's cover sheet, by the memo's rule and the officers' role (FORUM_QUEUE probe)" }

    /**
     * A surface of a later epic that reads meeting data and must get its recusal probe when it is built (test plan E04,
     * "Placeholders for later epics"; design E04 §1.7). The meta-test fails while an endpoint under one of [paths] exists
     * and the placeholder is still here: the epic replaces the placeholder with its probe in [RecusalLeakIT] and its
     * endpoints in [endpoints] or [officersOnly].
     */
    data class Pending(
        val epic: String,
        val what: String,
        val paths: List<String>,
    )

    /**
     * E05's attendance and quorum (E05 T4, T5): their reads are probed in the QUORUM surface (the replies and the calendar
     * file in INVITATIONS) and their changes as officer probes in [RecusalLeakIT]; who counts for an item a holder is recused
     * from is E05's `ItemQuorumProperties`, `PresenceBuilderProperties` and `QuorumSnapshotsIT`.
     */
    val pending: List<Pending> = emptyList()
}
