import CryptoKit
import CryptoTokenKit
import Foundation
@testable import Memo
@preconcurrency import MemoCore
import ImageIO
import PDFKit
import Testing
import UIKit
import UniformTypeIdentifiers

/// What the shared core relies on from this device.
struct PartsTests {
    private let chain = Keychain(service: "test.\(UUID().uuidString)")

    @Test func aSecretIsWrittenReplacedAndErased() {
        defer { chain.eraseAll() }
        #expect(chain.key("a") == nil)
        #expect(chain.write(name: "a", value: Data("1".utf8)))
        #expect(chain.write(name: "a", value: Data("2".utf8)))
        #expect(chain.write(name: "b", value: Data("3".utf8)))
        #expect(chain.key("a") == Data("2".utf8))
        chain.erase(name: "a")
        #expect(chain.key("a") == nil)
        #expect(chain.key("b") != nil)
        chain.eraseAll()
        #expect(chain.key("b") == nil)
    }

    /// Only the key of the saved memos needs an unlocked device: a lost one lies locked, and must still hear from its server.
    @Test func theKeyOfTheSavedMemosNeedsAnUnlockedDevice() throws {
        var locked = false
        let service = "test.\(UUID().uuidString)"
        let chain = Keychain(service: service) { MainActor.assumeIsolated { locked } }
        defer { chain.eraseAll() }
        #expect(chain.write(name: "store-key", value: Data("1".utf8)))
        #expect(chain.write(name: "sign-in", value: Data("2".utf8)))
        #expect(Self.access(service, "store-key") == kSecAttrAccessibleWhenUnlockedThisDeviceOnly as String)
        #expect(Self.access(service, "sign-in") == kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String)

        locked = true
        #expect(chain.read(name: "store-key").refused, "there is one, and it is not given")
        #expect(!chain.write(name: "store-key", value: Data("3".utf8)))
        #expect(!chain.read(name: "sign-in").refused)
        locked = false
        #expect(chain.key("store-key") == Data("1".utf8))
        #expect(!chain.read(name: "nothing").refused)
    }

    private static func access(_ service: String, _ name: String) -> String? {
        var found: CFTypeRef?
        SecItemCopyMatching([
            kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: name, kSecReturnAttributes: true, kSecUseDataProtectionKeychain: true,
        ] as CFDictionary, &found)
        return (found as? [String: Any])?[kSecAttrAccessible as String] as? String
    }

    /// A simulator counts as having one; a journey against a real server could not start otherwise.
    @Test func thePasscodeIsAskedOfTheSystem() {
        #expect(Biometrics().hasPasscode)
    }

    @Test func theDeviceKeySignsAndIsTheSameAfterARestart() throws {
        defer { chain.eraseAll() }
        #expect(Self.gone(DeviceKey(keychain: chain).current()))
        let point = DeviceKey(keychain: chain).create()
        #expect(point.count == 65)
        let again = DeviceKey(keychain: chain)
        #expect(again.current().value == point)
        let message = Data("to the server".utf8)
        let signature = try P256.Signing.ECDSASignature(derRepresentation: #require(again.sign(message: message).value))
        #expect(try P256.Signing.PublicKey(x963Representation: point).isValidSignature(signature, for: message))
        again.erase()
        #expect(Self.gone(again.current()))
        #expect(Self.gone(again.sign(message: message)), "signed out during a call")
    }

    private static func gone(_ answer: AppleSecret) -> Bool { answer.value == nil && !answer.refused }

    private nonisolated static func enclaveSays(_ code: Int) -> NSError { NSError(domain: TKErrorDomain, code: code) }

    /// "Gone" ends the sign-in, so it is said only when it is certain.
    @Test func aDeviceKeyThatWillNeverWorkAgainIsGone() {
        defer { chain.eraseAll() }
        _ = DeviceKey(keychain: chain).create()
        let message = Data("to the server".utf8)
        for code in [TKError.corruptedData.rawValue, -10] {
            let key = DeviceKey(keychain: chain, open: { _ in throw Self.enclaveSays(code) })
            #expect(Self.gone(key.current()))
            #expect(Self.gone(key.sign(message: message)))
        }
        #expect(Self.gone(DeviceKey(keychain: chain, signature: { _, _ in throw Self.enclaveSays(-10) }).sign(message: message)))

        // The enclave's own answer to something that is no key.
        #expect(chain.write(name: "device-key", value: Data("not a key".utf8)))
        #expect(Self.gone(DeviceKey(keychain: chain).current()))
    }

    @Test func aDeviceKeyThatIsRefusedForNowIsNotGone() {
        defer { chain.eraseAll() }
        _ = DeviceKey(keychain: chain).create()
        let message = Data("to the server".utf8)
        for code in [TKError.communicationError, .objectNotFound, .tokenNotFound, .authenticationNeeded] {
            let key = DeviceKey(keychain: chain, open: { _ in throw Self.enclaveSays(code.rawValue) })
            #expect(key.current().refused)
            #expect(key.sign(message: message).refused)
        }
        // While signing, "corrupted" has been reported of devices that had only been locked.
        let signing = DeviceKey(keychain: chain, signature: { _, _ in throw Self.enclaveSays(TKError.corruptedData.rawValue) })
        #expect(signing.sign(message: message).refused)
        #expect(signing.current().value != nil)
    }

    @Test func aKeychainThatDoesNotAnswerYetHasNotLostTheDeviceKey() {
        defer { chain.eraseAll() }
        _ = DeviceKey(keychain: chain).create()
        let early = DeviceKey(keychain: Keychain(service: chain.service, justStarted: { true }))
        #expect(early.current().refused)
        #expect(early.sign(message: Data("to the server".utf8)).refused)
    }

    /// As a camera writes it: the pixels as the sensor has them, and a note (EXIF orientation 6) to turn them right.
    @Test func aPhotoIsTurnedTheWayTheCameraNoted() throws {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let sensor = UIGraphicsImageRenderer(size: CGSize(width: 40, height: 20), format: format).image { context in
            UIColor.red.setFill()
            context.fill(CGRect(x: 0, y: 0, width: 20, height: 20))
            UIColor.blue.setFill()
            context.fill(CGRect(x: 20, y: 0, width: 20, height: 20))
        }
        let photo = NSMutableData()
        let file = try #require(CGImageDestinationCreateWithData(photo, UTType.jpeg.identifier as CFString, 1, nil))
        try CGImageDestinationAddImage(file, #require(sensor.cgImage), [kCGImagePropertyOrientation: 6] as CFDictionary)
        #expect(CGImageDestinationFinalize(file))

        let page = try #require(PDFDocument(reading: photo as Data)?.page(at: 0))
        let size = page.bounds(for: .mediaBox).size
        #expect(size.height == size.width * 2)
        // What was on the left is at the top.
        let shown = page.thumbnail(of: CGSize(width: 20, height: 40), for: .mediaBox)
        let (top, bottom) = try (Self.colour(shown, down: 0.25), Self.colour(shown, down: 0.75))
        #expect(top.red > 200 && top.blue < 60, "the top is \(top)")
        #expect(bottom.blue > 200 && bottom.red < 60, "the bottom is \(bottom)")
    }

    private static func colour(_ image: UIImage, down: CGFloat) throws -> (red: UInt8, blue: UInt8) {
        let whole = try #require(image.cgImage)
        let spot = try #require(whole.cropping(to: CGRect(x: whole.width / 2, y: Int(CGFloat(whole.height) * down), width: 1, height: 1)))
        var pixel = [UInt8](repeating: 0, count: 4)
        let context = try #require(CGContext(
            data: &pixel, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ))
        context.draw(spot, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        return (pixel[0], pixel[2])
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
