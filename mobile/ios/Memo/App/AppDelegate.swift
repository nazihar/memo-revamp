import UIKit
import UserNotifications

/// What the system tells the app about notifications. A count is shown by the system itself, from the message alone.
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    /// The system lets a background message take about thirty seconds.
    private static let longest = Duration.seconds(25)

    func application(_: UIApplication, didFinishLaunchingWithOptions _: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken address: Data) {
        Task { await Launch.app.notifier.arrived(address) }
    }

    /// "See whether you still belong": a device that was removed hears it from its own server, and erases itself. The
    /// message is a hint that anyone could forge, so it orders nothing.
    func application(_: UIApplication, didReceiveRemoteNotification message: [AnyHashable: Any]) async -> UIBackgroundFetchResult {
        // Before the first unlock after a start nothing can be read, not even who is signed in.
        guard message["memo"] as? String == "check", AppleParts.installed(.standard) else { return .noData }
        let work = Task { await Launch.app.service.check() }
        let limit = Task {
            try? await Task.sleep(for: Self.longest)
            work.cancel()
        }
        await work.value
        limit.cancel()
        return .newData
    }

    /// While the app is open its own pages say what is new.
    nonisolated func userNotificationCenter(
        _: UNUserNotificationCenter,
        willPresent _: UNNotification,
        withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        done([])
        Task { @MainActor in await Launch.app.newsCame() }
    }

    nonisolated func userNotificationCenter(
        _: UNUserNotificationCenter,
        didReceive _: UNNotificationResponse,
        withCompletionHandler done: @escaping () -> Void
    ) {
        done()
        Task { @MainActor in await Launch.app.openNotifications() }
    }
}
