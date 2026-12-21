package com.memo.voting

import com.memo.meeting.MeetingVolume
import com.memo.meeting.VolumePeople
import com.memo.testsupport.TestDatabase
import java.sql.Connection
import java.sql.DriverManager
import java.util.UUID

/**
 * The votes of design E05 §7 (Phase 5 E05 T10), written over [com.memo.meeting.MeetingVolume]'s meetings in the same
 * tenant (a 15-member board, 40 items, 200 votes per committee per year):
 *  - on every held meeting a closed vote on each item for decision (about 16 a meeting, 200 a committee a year; one in
 *    fifty cancelled by the secretary instead), one in six secret, with the ballots of up to 15 seats (one seat in ten did
 *    not vote; one in ten against, one in ten abstaining; a show of hands recorded by the secretary on an open ballot) and
 *    the tally they make. A closed secret vote keeps who voted, and neither a choice nor a sealed choice (cleared at close);
 *  - a circulation out on every committee (circulated two days ago, its deadline 2 to 15 days ahead, so the sweep finds
 *    nothing due and looks at the ones closing within a week), four items with an open vote each, some members' ballots on
 *    the first two; the director, seated on three committees, has not voted on any.
 * The **focal meeting** (the first committee's next one) is moved to have started 40 minutes ago and pinned to
 * [focalTypeVersion] (its type allowing secret ballots): the test starts it and votes on it through the services.
 *
 * Written as the schema owner on one connection with the tenant set in each transaction (the forced policies apply, and the
 * tables' checks and triggers: a ballot is sealed or open as its vote is), in stages that commit and analyse what they
 * wrote, as [com.memo.minutes.MinutesVolume] does. Ids are deterministic (`md5`).
 */
class VotingVolume(
    private val tenant: UUID,
    private val people: VolumePeople,
    private val focal: UUID,
    private val focalTypeVersion: Int,
    /** The meeting rule and the circular rule as a vote stores them (the type's defaults). */
    private val meetingRule: String,
    private val circularRule: String,
) {
    /** Writes the rows, stage by stage; answers the time each stage took. */
    fun generate(): Map<String, Long> {
        val times = linkedMapOf<String, Long>()
        DriverManager.getConnection(TestDatabase.jdbcUrl, "memo_migrator", TestDatabase.migratorPassword).use { c ->
            c.autoCommit = false
            c.bind()
            stage(c, times, "focal meeting", focalMeeting(), listOf("meeting"))
            stage(c, times, "meeting votes", meetingVotes() + tallied(), listOf("voting_vote"))
            stage(c, times, "meeting ballots", meetingBallots(), listOf("voting_ballot"))
            stage(c, times, "circulations", circulations() + published(), CIRCULATION_TABLES)
            stage(c, times, "circulation votes", circulationVotes(), TABLES)
        }
        return times
    }

    private fun stage(
        c: Connection,
        times: MutableMap<String, Long>,
        name: String,
        statements: List<String>,
        written: List<String>,
    ) {
        val started = System.nanoTime()
        statements.forEach { sql -> c.createStatement().use { it.execute(sql) } }
        c.commit()
        c.bind()
        c.createStatement().use { it.execute("analyze ${written.distinct().joinToString()}") }
        c.commit()
        c.bind()
        times[name] = (System.nanoTime() - started) / NANOS_PER_MILLI
    }

    /** The settings of each transaction: they are local, so each stage sets them again. */
    private fun Connection.bind() {
        createStatement().use { it.execute("set local lock_timeout = '60s'") }
        createStatement().use { it.execute("set local statement_timeout = '30min'") }
        prepareStatement("select set_config('app.tenant_id', ?, true)").use {
            it.setString(1, tenant.toString())
            it.execute()
        }
    }

    /** The focal meeting started 40 minutes ago (the test starts it), under the type version that allows secret ballots. */
    private fun focalMeeting(): List<String> =
        listOf(
            """
            update meeting set starts_at = date_trunc('minute', now()) - interval '40 minutes',
                               ends_at = date_trunc('minute', now()) + interval '140 minutes', forum_type_version = $focalTypeVersion
            where id = '$focal'
            """,
            // The session's committees: "C<f>" is committee f.
            "create temp table vv_forum as select substr(code, 2)::int as f, id from forum where code ~ '^C[0-9]+$'",
            // The 15 seats of each committee's board: the first committee's are its seats; the others' stand for theirs.
            """
            create temp table vv_seat as
            select f.f, u, case when f.f = 1 then md5('mvfm' || u)::uuid else md5('vvseat' || f.f || '-' || u)::uuid end as seat,
                   md5('mvu' || f.f || '-' || u)::uuid as user_id
            from vv_forum f, generate_series(1, $SEATS) u
            """,
            "create temp table vv_board as select f, array_agg(seat order by u) as seats from vv_seat group by f",
        )

    /**
     * A vote on each item for decision of every held meeting, opened in agenda order: one in six of a meeting's secret, one
     * in fifty of the tenant's cancelled; and who voted how on each.
     */
    private fun meetingVotes(): List<String> =
        listOf(
            """
            create temp table vv_vote as
            select md5('vvv' || mi.id)::uuid as id, m.id as meeting_id, m.forum_id, f.f, mi.id as item_id,
                   m.starts_at - interval '2 days' as prepared_at,
                   m.starts_at + (30 + row_number() over (partition by m.id order by mi.position, mi.id) * 6) * interval '1 minute'
                       as opened_at,
                   row_number() over (partition by m.id order by mi.section_id, mi.position, mi.id) % $SECRET_EVERY = 3 as secret,
                   row_number() over (order by m.id, mi.id) % $CANCELLED_EVERY = 25 as cancelled
            from meeting m
            join vv_forum f on f.id = m.forum_id
            join meeting_item mi on mi.tenant_id = m.tenant_id and mi.meeting_id = m.id
            where m.status = 'HELD' and mi.purpose = 'DECISION' and mi.kind in ('ITEM', 'SUBMISSION')
            """,
            // Who voted and how: one seat in ten did not; of the rest one in nine against and one in nine abstaining.
            """
            create temp table vv_ballot as
            select v.id as vote_id, v.secret, s.u, s.seat, s.user_id, v.opened_at + s.u * interval '10 seconds' as cast_at,
                   case when h % 10 = 0 then 'AGAINST' when h % 10 = 1 then 'ABSTAIN' else 'FOR' end as choice,
                   not v.secret and s.u = $SEATS as by_hand
            from vv_vote v
            join vv_seat s on s.f = v.f,
                 lateral (select abs(hashtext(v.id::text || '-' || s.u)) as h) x
            where not v.cancelled and x.h % 10 <> 9
            """,
            "create index on vv_ballot (vote_id)",
            "analyze vv_vote, vv_ballot",
        )

    /** The votes as closed (or cancelled): each with the tally its ballots make under the meeting rule. */
    private fun tallied(): List<String> =
        listOf(
            // A majority of the votes cast, abstentions not counted (the type's default rule).
            """
            create temp table vv_tally as
            select vote_id, count(*) filter (where choice = 'FOR')::int as votes_for,
                   count(*) filter (where choice = 'AGAINST')::int as votes_against,
                   count(*) filter (where choice = 'ABSTAIN')::int as votes_abstain
            from vv_ballot group by vote_id
            """,
            """
            insert into voting_vote (id, tenant_id, kind, form, forum_id, meeting_id, item_id, state, motion_text, carried_outcome,
                                     conditions, not_carried, secret, rule, result, votes_for, votes_against, votes_abstain, base,
                                     needed, tie, eligible, decision_id, prepared_by, prepared_at, opened_by, opened_at, closed_by,
                                     closed_at, cancelled_by, cancelled_at, cancel_kind, cancel_reason, version)
            select v.id, '$tenant'::uuid, 'MEETING', 'MOTION', v.forum_id, v.meeting_id, v.item_id,
                   case when v.cancelled then 'CANCELLED' else 'CLOSED' end,
                   'That the proposal of item ' || v.item_id || ' be approved.', 'APPROVED', '{}', 'NO_DECISION', v.secret,
                   '$meetingRule'::jsonb,
                   case when v.cancelled then null
                        when t.votes_for >= (t.votes_for + t.votes_against) / 2 + 1 then 'CARRIED' else 'NOT_CARRIED' end,
                   t.votes_for, t.votes_against, t.votes_abstain, t.votes_for + t.votes_against,
                   case when t.vote_id is not null then (t.votes_for + t.votes_against) / 2 + 1 end,
                   case when t.vote_id is not null then t.votes_for = t.votes_against end,
                   case when t.vote_id is not null then b.seats end,
                   case when not v.cancelled then md5('vvdec' || v.item_id)::uuid end,
                   '${people.secretary}', v.prepared_at, '${people.secretary}', v.opened_at,
                   case when not v.cancelled then '${people.secretary}'::uuid end,
                   case when not v.cancelled then v.opened_at + interval '5 minutes' end,
                   case when v.cancelled then '${people.secretary}'::uuid end,
                   case when v.cancelled then v.opened_at + interval '2 minutes' end,
                   case when v.cancelled then 'BY_OFFICER' end,
                   case when v.cancelled then 'The proposer withdrew the motion.' end,
                   2
            from vv_vote v
            join vv_board b on b.f = v.f
            left join vv_tally t on t.vote_id = v.id and not v.cancelled
            """,
        )

    /**
     * The ballots: an open ballot with its choice (the last seat's by a show of hands, recorded by the secretary); a secret
     * one sealed as cast (the insert's check), then cleared, as the close clears it.
     */
    private fun meetingBallots(): List<String> =
        listOf(
            """
            insert into voting_ballot (tenant_id, vote_id, seat_member_id, user_id, choice, sealed_choice, cast_at, how, recorded_by,
                                       step_up_at)
            select '$tenant'::uuid, vote_id, seat, user_id, case when not secret then choice end,
                   case when secret then decode(md5(vote_id::text || u) || substr(md5('s' || vote_id || u), 1, 26), 'hex') end,
                   cast_at, case when by_hand then 'SHOW_OF_HANDS' else 'IN_APP' end,
                   case when by_hand then '${people.secretary}'::uuid end, cast_at - interval '3 minutes'
            from vv_ballot
            """,
            """
            update voting_ballot b set sealed_choice = null
            from vv_vote v where v.secret and b.tenant_id = '$tenant'::uuid and b.vote_id = v.id
            """,
        )

    /**
     * A circulation out on every committee (number C1 of the year): circulated two days ago by the secretary, due 2 to 15
     * days ahead, with [CIRCULATION_ITEMS] items for decision; [published] adds its agenda's revision and its audience (the
     * committee's members, its secretary, the director on the first three, the chair on the first).
     */
    private fun circulations(): List<String> =
        listOf(
            """
            create temp table vv_circulation as
            select f.f, f.id as forum_id, md5('vvc' || f.f)::uuid as id, md5('vvcs' || f.f)::uuid as section_id,
                   md5('vvcr' || f.f)::uuid as revision_id, 'C' || f.f as code,
                   date_trunc('minute', now()) - interval '2 days' as starts_at,
                   date_trunc('minute', now()) + (2 + f.f % 14) * interval '1 day' + interval '6 hours' as ends_at
            from vv_forum f
            """,
            """
            insert into meeting (id, tenant_id, forum_id, forum_type_version, kind, form, title, starts_at, ends_at, time_zone, mode,
                                 classification_id, number, number_year, label, status, created_by, created_at, updated_at)
            select c.id, '$tenant'::uuid, c.forum_id, 1, 'CIRCULATION', 'CIRCULAR_RESOLUTION', 'Circular resolutions',
                   c.starts_at, c.ends_at, 'Asia/Dhaka', 'ONLINE', m.classification_id, 1, extract(year from c.starts_at)::int,
                   c.code || ' C1/' || extract(year from c.starts_at)::int, 'SCHEDULED', '${people.secretary}',
                   c.starts_at - interval '1 day', c.starts_at
            from vv_circulation c, (select classification_id from meeting where id = '$focal') m
            """,
            """
            insert into meeting_agenda (meeting_id, tenant_id, state, started_from, current_revision, dirty, created_by, created_at,
                                        updated_at)
            select id, '$tenant'::uuid, 'PUBLISHED', 'TEMPLATE', 1, false, '${people.secretary}', starts_at - interval '1 day', starts_at
            from vv_circulation
            """,
            """
            insert into meeting_section (id, tenant_id, meeting_id, position, title, kind, members_only, receives_submissions, created_at)
            select section_id, '$tenant'::uuid, id, 0, 'For decision', 'STANDARD', false, false, starts_at - interval '1 day'
            from vv_circulation
            """,
            """
            create temp table vv_circulation_item as
            select c.*, i, md5('vvci' || c.f || '-' || i)::uuid as item_id, md5('vvcv' || c.f || '-' || i)::uuid as vote_id
            from vv_circulation c, generate_series(1, $CIRCULATION_ITEMS) i
            """,
            """
            insert into meeting_item (id, tenant_id, meeting_id, section_id, position, kind, title, purpose, title_hidden,
                                      classification_id, created_by, created_at, updated_at)
            select item_id, '$tenant'::uuid, id, section_id, i - 1, 'ITEM', 'Circular resolution ' || i, 'DECISION', false,
                   (select classification_id from meeting where id = '$focal'), '${people.secretary}', starts_at - interval '1 day',
                   starts_at - interval '1 day'
            from vv_circulation_item
            """,
        )

    /** The circulations' agendas published once when they went out, and their audiences. */
    private fun published(): List<String> =
        listOf(
            """
            insert into meeting_revision (id, tenant_id, meeting_id, number, published_at, published_by, note, notified)
            select revision_id, '$tenant'::uuid, id, 1, starts_at, '${people.secretary}', null, true from vv_circulation
            """,
            """
            insert into meeting_revision_section (tenant_id, revision_id, section_id, position, title, kind, members_only)
            select '$tenant'::uuid, revision_id, section_id, 0, 'For decision', 'STANDARD', false from vv_circulation
            """,
            """
            insert into meeting_revision_item (tenant_id, revision_id, item_id, section_id, parent_item_id, position, number, kind,
                                               title, purpose, presenters, attendees, title_hidden, members_only, classification_id,
                                               late, changes)
            select '$tenant'::uuid, c.revision_id, c.item_id, c.section_id, null, c.i - 1, c.i::text, 'ITEM', mi.title, mi.purpose,
                   '[]'::jsonb, array[]::uuid[], false, false, mi.classification_id, 'NONE', array[]::text[]
            from vv_circulation_item c join meeting_item mi on mi.tenant_id = '$tenant'::uuid and mi.id = c.item_id
            """,
            """
            insert into meeting_audience (tenant_id, meeting_id, user_id, source, members_only)
            select '$tenant'::uuid, c.id, md5('mvu' || c.f || '-' || u)::uuid, 'MEMBER', true
            from vv_circulation c, generate_series(1, case when c.f = 1 then $FOCAL_MEMBERS else $MEMBERS end) u
            union all select '$tenant'::uuid, id, '${people.secretary}'::uuid, 'MEMBER', true from vv_circulation
            union all select '$tenant'::uuid, id, '${people.director}'::uuid, 'MEMBER', true from vv_circulation where f <= $DIRECTOR_FORUMS
            union all select '$tenant'::uuid, id, '${people.chair}'::uuid, 'MEMBER', true from vv_circulation where f = 1
            """,
        )

    /** The circulations' open votes (the circular rule, the circulation's deadline) and some members' ballots on two. */
    private fun circulationVotes(): List<String> =
        listOf(
            """
            insert into voting_vote (id, tenant_id, kind, form, forum_id, meeting_id, item_id, state, motion_text, carried_outcome,
                                     conditions, not_carried, secret, rule, deadline_at, prepared_by, prepared_at, opened_by,
                                     opened_at, version)
            select vote_id, '$tenant'::uuid, 'CIRCULATION', 'CIRCULAR_RESOLUTION', forum_id, id, item_id, 'OPEN',
                   'That circular resolution ' || i || ' be approved.', 'APPROVED', '{}', 'NO_DECISION', false, '$circularRule'::jsonb,
                   ends_at, '${people.secretary}', starts_at - interval '1 day', '${people.secretary}', starts_at, 1
            from vv_circulation_item
            """,
            """
            insert into voting_ballot (tenant_id, vote_id, seat_member_id, user_id, choice, cast_at, how, step_up_at)
            select '$tenant'::uuid, c.vote_id, s.seat, s.user_id, case when s.u % 7 = 0 then 'AGAINST' else 'FOR' end,
                   c.starts_at + s.u * interval '1 hour', 'IN_APP', c.starts_at + s.u * interval '1 hour' - interval '2 minutes'
            from vv_circulation_item c join vv_seat s on s.f = c.f
            where c.i <= 2 and s.u <= 3 + c.f % 5
            """,
        )

    companion object {
        /** The seats of a committee's board (design §7: a 15-member board). */
        const val SEATS = 15

        /** One vote in six of a held meeting is a secret ballot. */
        const val SECRET_EVERY = 6

        /** One vote in fifty is cancelled by the secretary. */
        const val CANCELLED_EVERY = 50

        const val CIRCULATION_ITEMS = 4
        private const val FOCAL_MEMBERS = MeetingVolume.FOCAL_MEMBERS
        private const val MEMBERS = MeetingVolume.MEMBERS
        private const val DIRECTOR_FORUMS = MeetingVolume.DIRECTOR_FORUMS
        private const val NANOS_PER_MILLI = 1_000_000L

        /** The voting tables the volume makes large: a measured read must not scan one sequentially. */
        val TABLES = listOf("voting_vote", "voting_ballot")

        /** The meeting tables a circulation adds rows to. */
        private val CIRCULATION_TABLES =
            listOf(
                "meeting",
                "meeting_agenda",
                "meeting_section",
                "meeting_item",
                "meeting_revision",
                "meeting_revision_section",
                "meeting_revision_item",
                "meeting_audience",
            )
    }
}
