package com.memo.book

import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.aTestTenant
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.sql.SQLException
import java.util.UUID

/**
 * The annotation tables' guards and grants (E04 T2, design §1.4; threat model T1, T2, I5), as the application's role: the
 * type, anchor and author never change, the version moves by one, nothing changes once deleted, operations are INSERT
 * only (their payload cleared once, only for a deleted annotation), nothing is deleted; and row-level security keeps
 * another tenant from reading or changing any of it.
 */
class AnnotationGuardIT : AnnotationFixture() {
    @Test
    fun `the guards keep type, anchor and history, nothing is deleted, and another tenant neither sees nor changes them`() {
        val b = Brc5()
        val copy = copyOf(d3, b.meeting)
        val live = UUID.randomUUID()
        val gone = UUID.randomUUID()
        b.ops(
            d3,
            create(live, copy, b.firstPage(copy, d3, b.item5), NOTE_SHAPE, type = "NOTE"),
            create(gone, copy, 1, NOTE_SHAPE, type = "NOTE"),
            op(UUID.randomUUID(), gone, "DELETE", 9),
        )
        val fail = { sql: String, id: UUID ->
            assertThatThrownBy { AppRoleJdbc.inTransaction(tenant.id) { c -> c.update(sql, id) } }
                .describedAs(sql)
                .isInstanceOf(SQLException::class.java)
        }
        listOf(
            "update book_annotation set type = 'INK', version = version + 1 where id = ?",
            "update book_annotation set paper_page = 2, version = version + 1 where id = ?",
            "update book_annotation set colour = 'RED' where id = ?",
            "update book_annotation set user_id = gen_random_uuid(), version = version + 1 where id = ?",
            "update book_annotation_op set kind = 'DELETE' where annotation_id = ?",
            "update book_annotation_op set payload = null where annotation_id = ?",
            "delete from book_annotation_op where annotation_id = ?",
            "delete from book_annotation where id = ?",
        ).forEach { fail(it, live) }
        listOf(
            "update book_annotation set colour = 'RED', version = version + 1 where id = ?",
            "update book_annotation_op set payload = null where annotation_id = ?",
            "update book_annotation_op set payload = '{}'::jsonb where annotation_id = ?",
        ).forEach { fail(it, gone) }
        // The fold's own update goes through: the version by one.
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            assertThat(c.update("update book_annotation set colour = 'RED', version = version + 1 where id = ?", live)).isEqualTo(1)
        }

        val other = registry.aTestTenant(transactions, settings, "annotationsc", mfaRequired = false)
        AppRoleJdbc.inTransaction(other.id) { c ->
            listOf("book_annotation", "book_annotation_op", "book_annotation_log").forEach {
                assertThat(c.long("select count(*) from $it where meeting_id = ?", b.meeting.id)).describedAs(it).isZero()
            }
            assertThat(c.update("update book_annotation set colour = 'RED', version = version + 1 where id = ?", live)).isZero()
            assertThat(c.update("update book_annotation_log set annotations = 0 where meeting_id = ?", b.meeting.id)).isZero()
            assertThat(c.update("delete from book_annotation_recipient where annotation_id = ?", live)).isZero()
        }
        assertThatThrownBy {
            AppRoleJdbc.inTransaction(other.id) { c ->
                c.update(
                    "insert into book_annotation_recipient (tenant_id, annotation_id, user_id, since) values (?, ?, ?, now())",
                    tenant.id.value,
                    live,
                    d1.id,
                )
            }
        }.isInstanceOf(SQLException::class.java)
    }
}
