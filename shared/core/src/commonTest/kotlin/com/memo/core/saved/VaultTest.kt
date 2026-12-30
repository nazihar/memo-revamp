package com.memo.core.saved

import com.memo.core.FakeSecrets
import com.memo.core.ToySealer
import okio.Path.Companion.toPath
import okio.fakefilesystem.FakeFileSystem
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertNull

private const val SEGMENT = 65_536

class VaultTest {
    private val files = FakeFileSystem()
    private val folder = "/v".toPath()
    private val secrets = FakeSecrets()
    private val vault = Vault(files, folder, ToySealer, secrets)

    private fun raw(name: String) = files.read(folder / name) { readByteArray() }

    private fun overwrite(
        name: String,
        bytes: ByteArray,
    ) = files.write(folder / name) { write(bytes) }

    @Test
    fun everySizeComesBackWhole() {
        for (size in listOf(0, 1, SEGMENT - 1, SEGMENT, SEGMENT + 1, 2 * SEGMENT, 200_001)) {
            val plain = Random(size).nextBytes(size)
            vault.write("a", plain)
            assertContentEquals(plain, vault.read("a"), "$size")
            assertEquals(size.toLong(), vault.open("a")?.use { it.size })
        }
    }

    @Test
    fun aCutFileIsNoticedEvenAtASegmentsEnd() {
        vault.write("a", ByteArray(3 * SEGMENT) { 1 })
        val whole = raw("a")
        overwrite("a", whole.copyOf(whole.size - (SEGMENT + 16)))
        assertFailsWith<DamagedFile> { vault.read("a") }
        overwrite("a", whole.copyOf(20))
        assertNull(vault.read("a"))
    }

    @Test
    fun changedAndSwappedPiecesAreNoticed() {
        vault.write("a", ByteArray(3 * SEGMENT) { 1 })
        val whole = raw("a")
        val header = whole.size - 3 * (SEGMENT + 16)
        val changed = whole.copyOf().also { it[header + 5] = (it[header + 5] + 1).toByte() }
        overwrite("a", changed)
        assertFailsWith<DamagedFile> { vault.read("a") }
        val first = whole.copyOfRange(header, header + SEGMENT + 16)
        val second = whole.copyOfRange(header + SEGMENT + 16, header + 2 * (SEGMENT + 16))
        val rest = whole.copyOfRange(header + 2 * (SEGMENT + 16), whole.size)
        overwrite("a", whole.copyOf(header) + second + first + rest)
        assertFailsWith<DamagedFile> { vault.read("a") }
    }

    @Test
    fun oneFileCannotStandInForAnother() {
        vault.write("a", byteArrayOf(1))
        files.atomicMove(folder / "a", folder / "b")
        assertNull(vault.open("b"))
    }

    @Test
    fun aFileWithoutTheStoreKeyIsUnreadable() {
        vault.write("a", byteArrayOf(1))
        secrets.eraseAll()
        assertNull(vault.open("a"))
    }

    @Test
    fun anUnfinishedFileLeavesTheOldOne() {
        vault.write("a", byteArrayOf(1))
        vault.write("a").use { it.write(byteArrayOf(2), 1) }
        assertContentEquals(byteArrayOf(1), vault.read("a"))
        assertEquals(listOf("a"), vault.names())
        assertNotNull(vault.open("a")).use { assertEquals(0, it.read(5, ByteArray(1), 1)) }
    }
}
