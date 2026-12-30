import CryptoKit
import Foundation
@testable import Memo
import Testing

/// What the shared core relies on from this device.
struct PartsTests {
    private let chain = Keychain(service: "test.\(UUID().uuidString)")

    @Test func aSecretIsWrittenReplacedAndErased() {
        defer { chain.eraseAll() }
        #expect(chain.read(name: "a") == nil)
        chain.write(name: "a", value: Data("1".utf8))
        chain.write(name: "a", value: Data("2".utf8))
        chain.write(name: "b", value: Data("3".utf8))
        #expect(chain.read(name: "a") == Data("2".utf8))
        chain.erase(name: "a")
        #expect(chain.read(name: "a") == nil)
        #expect(chain.read(name: "b") != nil)
        chain.eraseAll()
        #expect(chain.read(name: "b") == nil)
    }

    @Test func theDeviceKeySignsAndIsTheSameAfterARestart() throws {
        defer { chain.eraseAll() }
        #expect(DeviceKey(keychain: chain).current() == nil)
        let point = DeviceKey(keychain: chain).create()
        #expect(point.count == 65)
        let again = DeviceKey(keychain: chain)
        #expect(again.current() == point)
        let message = Data("to the server".utf8)
        let signature = try P256.Signing.ECDSASignature(derRepresentation: again.sign(message: message))
        #expect(try P256.Signing.PublicKey(x963Representation: point).isValidSignature(signature, for: message))
        again.erase()
        #expect(again.current() == nil)
    }

    @Test func aSealedFileOpensOnlyWithItsKeyInItsPlaceAndUnchanged() throws {
        let sealer = Sealer()
        let (key, nonce, plain, place) = (Data(repeating: 1, count: 32), Data(repeating: 2, count: 12), Data("a memo".utf8), Data("place 1".utf8))
        let sealed = sealer.seal(key: key, nonce: nonce, plain: plain, context: place)
        #expect(sealed.count == plain.count + 16)
        #expect(sealer.open(key: key, nonce: nonce, sealed: sealed, context: place) == plain)
        #expect(sealer.open(key: key, nonce: nonce, sealed: sealed, context: Data("place 2".utf8)) == nil)
        #expect(sealer.open(key: Data(repeating: 3, count: 32), nonce: nonce, sealed: sealed, context: place) == nil)
        var touched = sealed
        touched[0] ^= 1
        #expect(sealer.open(key: key, nonce: nonce, sealed: touched, context: place) == nil)
        #expect(sealer.open(key: key, nonce: nonce, sealed: Data("short".utf8), context: place) == nil)
    }
}
