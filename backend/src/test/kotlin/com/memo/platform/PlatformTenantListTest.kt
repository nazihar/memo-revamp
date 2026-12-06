package com.memo.platform

import com.memo.common.tenant.TenantId
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantStatus
import com.memo.tenancy.TenantSummary
import io.mockk.every
import io.mockk.mockk
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

/** The list's walk (design E08 §5, E08-a): presence per row, the administrator filter's scan cap and its cursor. */
class PlatformTenantListTest {
    private val tenants = (1..1200).map { summary("t%04d".format(it)) }

    /** Every tenth tenant has no administrator. */
    private val withoutAdmin = tenants.filterIndexed { i, _ -> i % 10 == 0 }.map { it.id }.toSet()
    private var checked = 0

    private val registry =
        mockk<TenantRegistry> {
            every { page(any(), any(), any(), any()) } answers {
                val after = firstArg<String?>()
                tenants.filter { after == null || it.slug > after }.take(thirdArg())
            }
        }
    private val provisioning =
        mockk<TenantProvisioning> {
            every { hasAdmin(any()) } answers {
                checked++
                firstArg<Any>().let { it as? TenantId ?: TenantId(it as UUID) } !in withoutAdmin
            }
            every { adminPresence(any()) } answers { firstArg<Collection<TenantId>>().associateWith { it !in withoutAdmin } }
        }
    private val list = PlatformTenantList(registry, provisioning)

    @Test
    fun `without the administrator filter, a page carries presence on every row and a cursor after its last row`() {
        val page = list.page(null, TenantListFilter(), 50)

        assertThat(page.items).hasSize(50)
        assertThat(page.items.map { it.hasAdmin }).containsExactlyElementsOf(tenants.take(50).map { it.id !in withoutAdmin })
        assertThat(page.nextCursor).isEqualTo("t0050")
    }

    @Test
    fun `the administrator filter stops at the page size, with the cursor at the last tenant checked`() {
        val page = list.page(null, TenantListFilter(hasAdmin = false), 5)

        assertThat(page.items.map { it.tenant.slug }).containsExactly("t0001", "t0011", "t0021", "t0031", "t0041")
        assertThat(page.items).allSatisfy { assertThat(it.hasAdmin).isFalse() }
        assertThat(page.nextCursor).isEqualTo("t0041")
        assertThat(checked).isEqualTo(41)
    }

    @Test
    fun `the administrator filter checks at most 500 tenants per request and says where it stopped`() {
        val page = list.page(null, TenantListFilter(hasAdmin = false), 100)

        assertThat(checked).isEqualTo(PlatformTenantList.MAX_CHECKED)
        assertThat(page.items).hasSize(50)
        assertThat(page.nextCursor).isEqualTo("t0500")

        val next = list.page(page.nextCursor, TenantListFilter(hasAdmin = false), 100)
        assertThat(
            next.items
                .first()
                .tenant.slug,
        ).isEqualTo("t0501")
    }

    @Test
    fun `the walk ends without a cursor at the end of the registry`() {
        val page = list.page("t1150", TenantListFilter(hasAdmin = true), 100)

        assertThat(page.items).hasSize(45)
        assertThat(page.nextCursor).isNull()
    }

    private fun summary(slug: String) = TenantSummary(TenantId(UUID.randomUUID()), slug, slug, TenantStatus.ACTIVE, 0, Instant.EPOCH, null)
}
