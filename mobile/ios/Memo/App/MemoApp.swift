import SwiftUI

@main
struct MemoApp: App {
    @State private var app = Launch.model()

    var body: some Scene {
        WindowGroup {
            RootView().environment(app).preferredColorScheme(Launch.look)
        }
    }
}

/// How the app starts. Debug builds take arguments from the tests and from Xcode's scheme, for example
/// `-scenario lostReply -start signedIn -biometrics face`.
enum Launch {
    /// The system's choice, unless a test asks for the dark look.
    static var look: ColorScheme? {
        #if DEBUG
            if UserDefaults.standard.string(forKey: "look") == "dark" { return .dark }
        #endif
        return nil
    }

    static func model() -> AppModel {
        #if DEBUG
            let given = UserDefaults.standard
            let service = DemoService(given.string(forKey: "scenario").flatMap(DemoService.Scenario.init) ?? .normal)
            let biometrics = given.string(forKey: "biometrics").map(DemoBiometrics.init) ?? Biometrics()
            let phase: AppModel.Phase = switch given.string(forKey: "start") {
            case "signedIn", "locked": .signedIn
            case "signedOut": .signedOut
            case "biometrics": .askingForBiometrics
            default: .connecting
            }
            if phase == .signedIn { biometrics.on = true }
            let notifier = Notifier()
            notifier.pretend(phase == .signedIn)
            return AppModel(service: service, biometrics: biometrics, notifier: notifier, phase: phase, locked: given.string(forKey: "start") == "locked")
        #else
            return AppModel(service: DemoService(), biometrics: Biometrics(), notifier: Notifier(), phase: .connecting)
        #endif
    }
}

#if DEBUG
    /// Stands in for the system's prompt in tests, which cannot show a face to a simulator.
    final class DemoBiometrics: Biometrics {
        private let answer: Answer
        private let has: Kind

        init(_ name: String) {
            has = name == "none" ? .none : name == "touch" ? .touch : .face
            answer = name == "fails" ? .useCode : name == "cancelled" ? .cancelled : .confirmed
        }

        override var kind: Kind { has }
        override func confirm(reason: String) async -> Answer { inUse == .none ? .useCode : answer }
        override func unlock() async -> Bool { answer == .confirmed }
    }
#endif
