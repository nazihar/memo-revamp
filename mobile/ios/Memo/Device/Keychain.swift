import CryptoKit
import Foundation
@preconcurrency import MemoCore
import Security

// What the shared core cannot do itself on Apple's devices. The core calls these from its own threads.

/// Small secrets for this device only, in no backup. The key of the saved memos is given only while the device is unlocked.
/// The others are there from the first unlock after a start: a lost device lies locked, and must still hear from its server
/// that it was removed.
nonisolated final class Keychain: AppleSecrets {
    static var access: CFString { kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly }
    let service: String
    /// For tests: a simulator gives everything also while it is locked.
    private let locked: @Sendable () -> Bool

    init(service: String, locked: @escaping @Sendable () -> Bool = { false }) {
        self.service = service
        self.locked = locked
    }

    private static func access(_ name: String) -> CFString {
        name == PortsKt.STORE_KEY ? kSecAttrAccessibleWhenUnlockedThisDeviceOnly : access
    }

    func read(name: String) -> AppleSecret {
        let (value, status) = look(name)
        // "Refused" must not pass for "there is none": the core would write a new key over the old one.
        return AppleSecret(value: value, refused: status != errSecSuccess && status != errSecItemNotFound)
    }

    func write(name: String, value: Data) -> Bool {
        if refuses(name) { return false }
        let access = Self.access(name)
        let status = SecItemUpdate(query(name), [kSecValueData: value, kSecAttrAccessible: access] as CFDictionary)
        guard status == errSecItemNotFound else { return status == errSecSuccess }
        return SecItemAdd(query(name, [kSecValueData: value, kSecAttrAccessible: access]), nil) == errSecSuccess
    }

    /// One of the device's own keys, as the enclave sealed it.
    func key(_ name: String) -> Data? {
        let (value, status) = look(name)
        guard status == errSecSuccess || status == errSecItemNotFound else { fatalError("The Keychain cannot be read (\(status))") }
        return value
    }

    func keep(_ name: String, _ key: Data) {
        // Going on would lose the only copy of the key that the sign-in is bound to.
        guard write(name: name, value: key) else { fatalError("The Keychain cannot be written") }
    }

    private func look(_ name: String) -> (Data?, OSStatus) {
        if refuses(name) { return (nil, errSecInteractionNotAllowed) }
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query(name, [kSecReturnData: true]), &found)
        return (found as? Data, status)
    }

    private func refuses(_ name: String) -> Bool {
        locked() && Self.access(name) == kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    }

    func erase(name: String) { SecItemDelete(query(name)) }

    func eraseAll() {
        SecItemDelete([kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecUseDataProtectionKeychain: true] as CFDictionary)
    }

    private func query(_ name: String, _ more: [CFString: Any] = [:]) -> CFDictionary {
        let base: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: name, kSecUseDataProtectionKeychain: true,
        ]
        return base.merging(more) { $1 } as CFDictionary
    }
}

/// AES-256-GCM from CryptoKit.
nonisolated final class Sealer: AppleSealer {
    private static let tag = 16

    func seal(key: Data, nonce: Data, plain: Data, context: Data) -> Data {
        do {
            let box = try AES.GCM.seal(plain, using: SymmetricKey(data: key), nonce: AES.GCM.Nonce(data: nonce), authenticating: context)
            return Data(box.ciphertext) + box.tag
        } catch {
            fatalError("Not sealed: \(error)") // Only a key or a nonce of the wrong length comes here.
        }
    }

    func open(key: Data, nonce: Data, sealed: Data, context: Data) -> Data? {
        guard sealed.count >= Self.tag, let nonce = try? AES.GCM.Nonce(data: nonce),
              let box = try? AES.GCM.SealedBox(nonce: nonce, ciphertext: sealed.dropLast(Self.tag), tag: sealed.suffix(Self.tag))
        else { return nil }
        return try? AES.GCM.open(box, using: SymmetricKey(data: key), authenticating: context)
    }
}

/// The key every call to the server is signed with (ADR-0089). It is made in the Secure Enclave and cannot leave it; the
/// Keychain holds only the enclave's own sealed form, which no other device can use.
nonisolated final class DeviceKey: AppleDeviceKey {
    private static let name = "device-key"
    private let keychain: Keychain

    init(keychain: Keychain) { self.keychain = keychain }

    func create() -> Data {
        do {
            let key = try SecureEnclave.P256.Signing.PrivateKey(accessControl: enclaveAccess())
            keychain.keep(Self.name, key.dataRepresentation)
            return key.publicKey.x963Representation
        } catch {
            fatalError("The Secure Enclave made no key: \(error)")
        }
    }

    func current() -> Data? { kept?.publicKey.x963Representation }

    func sign(message: Data) -> Data {
        // The core signs only after `create` or `current` has given a key.
        guard let signature = try? kept?.signature(for: message) else { fatalError("The device key cannot sign") }
        return signature.derRepresentation
    }

    func erase() { keychain.erase(name: Self.name) }

    private var kept: SecureEnclave.P256.Signing.PrivateKey? {
        keychain.key(Self.name).flatMap { try? .init(dataRepresentation: $0) }
    }
}

nonisolated func enclaveAccess(_ more: SecAccessControlCreateFlags = []) -> SecAccessControl {
    guard let access = SecAccessControlCreateWithFlags(nil, Keychain.access, more.union(.privateKeyUsage), nil) else {
        fatalError("No access control") // Only for flags that exclude each other.
    }
    return access
}
