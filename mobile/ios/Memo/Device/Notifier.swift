import Observation
import UIKit
import UserNotifications

/// What the shared core keeps and tells the server about notifications on this device.
protocol NewsLine: AnyObject {
    /// The server can send them to this device, and the organisation allows it.
    var available: Bool { get }
    /// The person has answered on this device; forgotten when they sign out.
    var asked: Bool { get }
    var wanted: Bool { get }
    func answer(_ yes: Bool)
    func register(address: String) async
    func stop() async throws(ServiceError)
    /// The sign-in ended: what its server allowed says nothing about the next one.
    func forget()
}

/// The system's part.
protocol NewsSystem {
    /// This build may ask Apple for an address (`MEMO_PUSH` in the project).
    var works: Bool { get }
    /// The person's answer to the system, or nothing while it has not asked.
    func allowed() async -> Bool?
    func ask() async -> Bool
    func openSettings() async
    /// Asks Apple for this device's address, which comes to `AppDelegate`.
    func listen()
    func stopListening()
    func clear()
}

/// Notifications on this device: what the server can do, what the person wants, and what the system allows.
@Observable
final class Notifier {
    /// Without it the app does not speak of notifications.
    private(set) var available = false
    private(set) var on = false
    /// The system asks only once; after a no, only its settings help.
    private(set) var refused = false

    private let line: NewsLine?
    private let system: NewsSystem

    init(line: NewsLine? = nil, system: NewsSystem = AppleNews()) {
        self.line = line
        self.system = system
    }

    /// Once for each person who signs in; afterwards the switch under You is there.
    var shouldAsk: Bool { available && line?.asked == false }

    /// At every start and return. The address is given again each time: it changes, and the server forgets old ones.
    func cameBack() async {
        let allowed = await system.allowed()
        available = system.works && line?.available == true
        refused = allowed == false
        on = available && line?.wanted == true && allowed == true
        // Also when the system shows none: the same line tells a removed device to ask its server.
        if available, line?.wanted == true { system.listen() }
    }

    func turnOn() async {
        guard let line else { return }
        var allowed = await system.allowed()
        if allowed == false {
            refused = true
            return await system.openSettings()
        }
        if allowed == nil { allowed = await system.ask() }
        line.answer(allowed == true)
        refused = allowed == false
        on = allowed == true && line.wanted
        if on { system.listen() }
    }

    /// The server stops first: when it cannot be told, they stay on.
    func turnOff() async throws(ServiceError) {
        try await line?.stop()
        on = false
        system.stopListening()
    }

    /// The person has seen for themselves what is new.
    func seen() { system.clear() }

    func notNow() { line?.answer(false) }

    /// Apple's address for this device.
    func arrived(_ address: Data) async {
        await line?.register(address: address.map { String(format: "%02x", $0) }.joined())
    }

    /// Nobody is signed in here any more.
    func forget() {
        line?.forget()
        available = false
        on = false
        system.stopListening()
        system.clear()
    }
}

struct AppleNews: NewsSystem {
    private var center: UNUserNotificationCenter { .current() }

    var works: Bool { Bundle.main.object(forInfoDictionaryKey: "MemoPush") as? String == "YES" }

    func allowed() async -> Bool? {
        switch await center.notificationSettings().authorizationStatus {
        case .notDetermined: nil
        case .denied: false
        default: true
        }
    }

    func ask() async -> Bool { await (try? center.requestAuthorization(options: [.alert, .badge, .sound])) ?? false }

    func openSettings() async {
        if let url = URL(string: UIApplication.openNotificationSettingsURLString) { await UIApplication.shared.open(url) }
    }

    func listen() { UIApplication.shared.registerForRemoteNotifications() }

    func stopListening() { UIApplication.shared.unregisterForRemoteNotifications() }

    func clear() {
        center.removeAllDeliveredNotifications()
        center.setBadgeCount(0)
    }
}
