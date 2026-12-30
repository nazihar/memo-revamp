import Observation
import UIKit
import UserNotifications

/// Whether this device shows notifications: the person's own switch, and the system's permission behind it. Sending
/// real ones comes with E04.
@Observable
class Notifier {
    private(set) var on: Bool { didSet { store?.set(on, forKey: "notifications") } }
    private let store: UserDefaults?

    init(store: UserDefaults? = nil) {
        self.store = store
        on = store?.bool(forKey: "notifications") ?? false
    }

    func turn(_ wanted: Bool) async {
        guard wanted else { return on = false }
        let center = UNUserNotificationCenter.current()
        if await center.notificationSettings().authorizationStatus == .denied {
            // The system asks only once; after a no, the answer can be changed in its settings alone.
            on = false
            if let url = URL(string: UIApplication.openNotificationSettingsURLString) { await UIApplication.shared.open(url) }
            return
        }
        on = await (try? center.requestAuthorization(options: [.alert, .badge, .sound])) ?? false
    }

    func forget() {
        on = false
    }

    #if DEBUG
        /// For tests, which must not depend on what a simulator was once asked.
        func pretend(_ on: Bool) { self.on = on }
    #endif
}
