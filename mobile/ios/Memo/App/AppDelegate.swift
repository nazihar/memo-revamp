import UIKit
import UserNotifications

/// What the system tells and asks the app. A notification's count is shown by the system itself, from the message alone.
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    /// The system lets a background message take about thirty seconds.
    private static let longest = Duration.seconds(25)

    func application(_: UIApplication, didFinishLaunchingWithOptions _: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    /// Another company's keyboard could send what people write about a memo to its maker. In memo they get the system's.
    func application(_: UIApplication, shouldAllowExtensionPointIdentifier point: UIApplication.ExtensionPointIdentifier) -> Bool {
        point != .keyboard
    }

    func application(_: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken address: Data) {
        Task { await Launch.app.notifier.arrived(address) }
    }

    /// "See whether you still belong": a device that was removed hears it from its own server, and erases itself. The
    /// message is a hint that anyone could forge, so it orders nothing.
    func application(_: UIApplication, didReceiveRemoteNotification message: [AnyHashable: Any]) async -> UIBackgroundFetchResult {
        // Before the first unlock after a start nothing can be read, not even who is signed in.
        guard message["memo"] as? String == "check", AppleParts.installed(.standard) else { return .noData }
        await Self.wait(atMost: Self.longest) { await Launch.app.service.check() }
        return .newData
    }

    /// Renewing the sign-in is never cut off half way, so when time is up only the waiting ends. Answering the system late
    /// would close the app, and make it wake the app less often.
    static func wait(atMost limit: Duration, for work: @escaping () async -> Void) async {
        await withCheckedContinuation { waiting in
            var over = false
            let end = {
                guard !over else { return }
                over = true
                waiting.resume()
            }
            Task {
                await work()
                end()
            }
            Task {
                try? await Task.sleep(for: limit)
                end()
            }
        }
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
