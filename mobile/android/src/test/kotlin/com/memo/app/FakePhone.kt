package com.memo.app

import com.memo.app.platform.GcmSealer
import com.memo.app.platform.MessageLine
import com.memo.core.platform.BiometricKey
import com.memo.core.platform.BiometricOutcome
import com.memo.core.platform.DeviceKey
import com.memo.core.platform.PlatformParts
import com.memo.core.platform.PublicPoint
import com.memo.core.platform.SecretStore

/** Robolectric has no Keystore: these stand in for it. The real one is tried on an emulator (`src/androidTest`). */
class FakeDeviceKey : DeviceKey {
    private var point: PublicPoint? = null

    override fun create() = PublicPoint(ByteArray(32) { 1 }, ByteArray(32) { 2 }).also { point = it }

    override fun current() = point

    override fun sign(message: ByteArray) = byteArrayOf(0x30, 6, 2, 1, 5, 2, 1, 7)

    override fun erase() {
        point = null
    }
}

class FakeBiometricKey : BiometricKey {
    var ready = true
    var outcome = BiometricOutcome.SIGNED
    var asked = 0

    override fun available() = ready

    override fun create() = PublicPoint(ByteArray(32) { 3 }, ByteArray(32) { 4 })

    override fun sign(
        message: ByteArray,
        done: (BiometricOutcome, ByteArray?) -> Unit,
    ) {
        asked++
        done(outcome, if (outcome == BiometricOutcome.SIGNED) byteArrayOf(9) else null)
    }

    override fun erase() = Unit
}

class FakeSecrets : SecretStore {
    private val values = mutableMapOf<String, ByteArray>()

    override fun read(name: String) = values[name]

    override fun write(
        name: String,
        value: ByteArray,
    ) {
        values[name] = value
    }

    override fun eraseAll() = values.clear()
}

class FakeLine : MessageLine {
    override val works = true
    var open = false
    var opened = 0

    override fun open() {
        open = true
        opened++
    }

    override fun close() {
        open = false
    }
}

class TestApp : MemoApp() {
    val messages = FakeLine()
    val biometric = FakeBiometricKey()

    override fun line() = messages

    override fun parts() = PlatformParts(FakeDeviceKey(), biometric, GcmSealer, FakeSecrets(), noBackupFilesDir.resolve("saved").path)
}
