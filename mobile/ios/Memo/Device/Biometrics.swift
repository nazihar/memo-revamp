import Foundation
import LocalAuthentication
import Observation

/// Face ID or Touch ID. Until the shared core brings the key in the Secure Enclave, a check here proves nothing to the
/// server; the screens around it stay the same.
@Observable
class Biometrics {
    enum Kind {
        case face, touch, none
    }

    enum Answer {
        case confirmed, cancelled, useCode
    }

    /// The person's own switch, on the page after connecting and under You.
    var on = false
    /// While the system's prompt is up the app counts as inactive; the privacy cover must not appear then.
    private(set) var prompting = false

    var kind: Kind {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else { return .none }
        return context.biometryType == .touchID ? .touch : .face
    }

    /// What the buttons name: nothing when it is switched off or not set up on the device.
    var inUse: Kind { on ? kind : .none }

    func confirm(reason: String) async -> Answer {
        guard inUse != .none else { return .useCode }
        let context = LAContext()
        context.localizedFallbackTitle = String(localized: "Use a code")
        return await evaluate(context, .deviceOwnerAuthenticationWithBiometrics, reason)
    }

    /// Opens the locked app: Face ID or Touch ID, else the device's own passcode.
    func unlock() async -> Bool {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else {
            // A device without a passcode has nothing to ask for.
            return true
        }
        return await evaluate(context, .deviceOwnerAuthentication, String(localized: "Open Memo & Meetings")) == .confirmed
    }

    private func evaluate(_ context: LAContext, _ policy: LAPolicy, _ reason: String) async -> Answer {
        prompting = true
        defer { prompting = false }
        do {
            return try await context.evaluatePolicy(policy, localizedReason: reason) ? .confirmed : .useCode
        } catch LAError.userCancel, LAError.appCancel, LAError.systemCancel {
            return .cancelled
        } catch {
            return .useCode
        }
    }
}
