package com.memo.room

import com.memo.forum.internal.ForumSubmissions
import com.memo.meeting.internal.ItemInput
import com.memo.meeting.internal.ItemKind
import com.memo.meeting.internal.MeetingRejectedException
import com.memo.meeting.internal.ROOM_MAX_ITEMS
import com.memo.testsupport.TestWorkflowSubject
import com.memo.testsupport.aPassword
import com.memo.testsupport.anActiveUser
import com.memo.workflow.WorkflowSeeding
import com.memo.workflow.Workflows
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID

/**
 * A review room's matters from the tray (review S7): placing a submission counts against the room's 20 matters as adding
 * one does, so a full room takes none.
 */
class RoomTrayIT : RoomFixture() {
    @Autowired lateinit var seeding: WorkflowSeeding

    @Autowired lateinit var workflows: Workflows

    @Autowired lateinit var submissions: ForumSubmissions

    @BeforeEach
    fun straightToTheCommittee() {
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        val body =
            """
            {"schemaVersion":2,"start":"committee","steps":[
              {"id":"committee","type":"escalate-to-forum","forum":"board-risk","wait":true,"next":"end"}
            ]}
            """
        asUser(admin) { seeding.submit("straight-to-committee", "Straight to the committee", body) }
        asUser(checker) { seeding.approve("straight-to-committee") }
    }

    @Test
    fun `a room with twenty matters takes none more from the tray`() {
        val first = submission()
        val (draft) = draftRoom(CREDIT)
        // Placed from the tray, a submission is a matter as any other.
        assertThat(place(draft.id, first)).isNotNull()
        repeat(ROOM_MAX_ITEMS - 2) { matter(row(draft.id), "Matter ${it + 3}") }
        val refused = runCatching { place(draft.id, submission()) }.exceptionOrNull()
        assertThat(refused).isInstanceOf(MeetingRejectedException::class.java)
        assertThat((refused as MeetingRejectedException).problems.map { "${it.field}:${it.code}" }).contains("items:TOO_MANY")
    }

    /** A new submission of the committee, queued. */
    private fun submission(): UUID {
        val subject = UUID.randomUUID()
        asUser(outsider.account) {
            workflows.start(TestWorkflowSubject.TYPE, subject, emptyList(), definitionKey = "straight-to-committee")
        }
        return asUser(secretary.account) { submissions.queue(brc, emptySet()) }.single { it.subjectId == subject }.id
    }

    private fun place(
        room: UUID,
        submission: UUID,
    ): UUID =
        asUser(secretary.account) {
            val section =
                views
                    .draft(room)
                    .sections
                    .single()
                    .id
            items.add(room, version(row(room)), ItemInput(ItemKind.SUBMISSION, sectionId = section, submissionId = submission))
        }
}
