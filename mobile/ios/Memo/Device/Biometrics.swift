import CryptoKit
import Foundation
import LocalAuthentication
@preconcurrency import MemoCore
import Observation

/// Face ID or Touch ID: opening the app, and what the screens say about it. Confirming a decision goes through
/// `BiometricKey`, because the server believes only a signature.
@Observable
class Biometrics {
    enum Kind {
        case face, touch, none
    }

    /// The person's own switch, on the page after connecting and under You. Remembered for the lock's button; the server
    /// has the last word on confirming.
    var on: Bool { didSet { store?.set(on, forKey: "biometrics") } }
    /// Whether the organisation allows it.
    var allowed = true
    /// While the system's prompt is up the app counts as inactive; the privacy cover must not appear then.
    var prompting = false
    /// What the prompt says the check is for.
    var reason = String(localized: "Confirm it is you")

    private let store: UserDefaults?

    init(store: UserDefaults? = nil) {
        self.store = store
        on = store?.bool(forKey: "biometrics") ?? false
    }

    var kind: Kind {
        let context = LAContext()
        guard allowed, context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else { return .none }
        return context.biometryType == .touchID ? .touch : .face
    }

    /// What the buttons name: nothing when it is switched off or not set up on the device.
    var inUse: Kind { on ? kind : .none }

    /// Opens the locked app: Face ID or Touch ID, else the device's own passcode.
    func unlock() async -> Bool {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else {
            // A device without a passcode has nothing to ask for.
            return true
        }
        prompting = true
        defer { prompting = false }
        return await (try? context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: String(localized: "Open Memo & Meetings"))) ?? false
    }
}

/// The key that confirms decisions (ADR-0090). The Secure Enclave signs with it only straight after Face ID or Touch ID,
/// and never again once the faces or fingers on the device change.
nonisolated final class BiometricKey: AppleBiometricKey {
    private static let name = "biometric-key"
    /// A simulator cannot bind a key to a face: there Face ID is asked on its own.
    #if targetEnvironment(simulator)
        private static var access: SecAccessControl { enclaveAccess() }
    #else
        private static var access: SecAccessControl { enclaveAccess(.biometryCurrentSet) }
    #endif
    private let keychain: Keychain
    private let biometrics: Biometrics

    init(keychain: Keychain, biometrics: Biometrics) {
        self.keychain = keychain
        self.biometrics = biometrics
    }

    func available() -> Bool {
        LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
    }

    func create() -> Data {
        if let key = try? SecureEnclave.P256.Signing.PrivateKey(accessControl: Self.access) {
            keychain.write(name: Self.name, value: key.dataRepresentation)
            return key.publicKey.x963Representation
        }
        // The core cannot be told here that there is no key. It asks for a signature next and hears it then; the public
        // half it gets meanwhile belongs to nothing.
        erase()
        return P256.Signing.PrivateKey().publicKey.x963Representation
    }

    func sign(message: Data, done: @escaping (BiometricOutcome, Data?) -> Void) {
        guard let sealed = keychain.read(name: Self.name) else { return done(.keyGone, nil) }
        nonisolated(unsafe) let done = done
        Task { @MainActor [biometrics] in
            let (outcome, signature) = await Self.ask(biometrics, sealed, message)
            done(outcome, signature)
        }
    }

    func erase() { keychain.erase(name: Self.name) }

    @MainActor private static func ask(_ biometrics: Biometrics, _ sealed: Data, _ message: Data) async -> (BiometricOutcome, Data?) {
        let context = LAContext()
        context.localizedFallbackTitle = String(localized: "Use a code")
        biometrics.prompting = true
        defer { biometrics.prompting = false }
        do {
            #if targetEnvironment(simulator)
                let passed = try await context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: biometrics.reason)
            #else
                let passed = try await context.evaluateAccessControl(access, operation: .useKeySign, localizedReason: biometrics.reason)
            #endif
            guard passed else { return (.failed, nil) }
        } catch LAError.userCancel, LAError.appCancel, LAError.systemCancel {
            return (.cancelled, nil)
        } catch {
            return (.failed, nil) // Too many tries, or "Use a code".
        }
        // The check has passed, so a key that still does not sign was dropped with the old faces or fingers.
        guard let key = try? SecureEnclave.P256.Signing.PrivateKey(dataRepresentation: sealed, authenticationContext: context),
              let signature = try? key.signature(for: message)
        else { return (.keyGone, nil) }
        return (.signed, signature.derRepresentation)
    }
}
