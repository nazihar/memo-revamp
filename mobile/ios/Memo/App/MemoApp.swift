import SwiftUI

@main
struct MemoApp: App {
    @UIApplicationDelegateAdaptor private var delegate: AppDelegate

    var body: some Scene {
        WindowGroup { Start() }
    }
}

/// Makes the app's model once its window is there, not as the process starts: the system may start that ahead of time,
/// before the device was unlocked, when the Keychain cannot be read.
private struct Start: View {
    @State private var app: AppModel?

    var body: some View {
        Group {
            if let app { RootView().environment(app) } else { Palette.page.ignoresSafeArea() }
        }
        .preferredColorScheme(Launch.look)
        .onAppear { app = Launch.app }
    }
}

/// How the app starts. A debug build shows made-up data when a test or Xcode's scheme asks for it, for example with
/// `-scenario lostReply -start signedIn -biometrics face`.
enum Launch {
    /// The system's choice, unless a test asks for the dark look.
    static var look: ColorScheme? {
        #if DEBUG
            if UserDefaults.standard.string(forKey: "look") == "dark" { return .dark }
        #endif
        return nil
    }

    /// One for the whole app, because the shared core may exist only once. A message in the background can need it before
    /// there is a window.
    static let app = model()

    private static func model() -> AppModel {
        #if DEBUG
            if let scenario = UserDefaults.standard.string(forKey: "scenario") { return demo(scenario) }
        #endif
        let kept = UserDefaults.standard
        let biometrics = Biometrics(store: kept)
        let service = CoreService(biometrics: biometrics, parts: AppleParts(biometrics: biometrics, kept: kept))
        // A closed app opens locked: whoever holds the device now is not known.
        let app = AppModel(service: service, biometrics: biometrics, notifier: Notifier(line: service, system: AppleNews()), phase: service.phase, locked: service.phase == .signedIn)
        service.onSignedOut = { [weak app] in app?.removed() }
        return app
    }

    #if DEBUG
        private static func demo(_ scenario: String) -> AppModel {
            let given = UserDefaults.standard
            let biometrics = DemoBiometrics(given.string(forKey: "biometrics") ?? "none")
            let start = given.string(forKey: "start")
            let phase: AppModel.Phase = switch start {
            case "signedIn", "locked": .signedIn
            case "signedOut": .signedOut
            case "biometrics": .askingForBiometrics
            default: .connecting
            }
            let notifier = Notifier(line: DemoLine(wanted: phase == .signedIn), system: given.string(forKey: "news") == "real" ? AppleNews() : DemoNews())
            if phase == .signedIn { biometrics.on = true }
            let service = DemoService(.init(rawValue: scenario) ?? .normal, biometrics)
            return AppModel(service: service, biometrics: biometrics, notifier: notifier, phase: phase, locked: start == "locked")
        }
    #endif
}
