import Observation
import SwiftUI
import UIKit

/// Locks the app after a minute away, and covers it whenever it is not in front, so the list of open apps never shows
/// a memo. The cover is a window of its own: it must lie over sheets too.
@Observable
final class AppLock {
    static let grace = Duration.seconds(60)

    private(set) var locked: Bool
    private var leftAt: ContinuousClock.Instant?
    private let now: () -> ContinuousClock.Instant

    init(locked: Bool, now: @escaping () -> ContinuousClock.Instant = { ContinuousClock.now }) {
        self.locked = locked
        self.now = now
    }

    func left() {
        leftAt = leftAt ?? now()
    }

    /// The app is not in front. Says whether to cover it: always, except under the system's own prompt, which only
    /// counts as leaving once the person goes to another app.
    func covers(inBackground: Bool, prompting: Bool) -> Bool {
        if inBackground { left() }
        return inBackground || !prompting
    }

    func returned() {
        // ContinuousClock runs on while the device sleeps and ignores changes to its date.
        if let leftAt, now() - leftAt >= Self.grace { locked = true }
        leftAt = nil
    }

    /// The person proved who they are, or nobody is signed in any more.
    func opened() {
        locked = false
        leftAt = nil
    }
}

final class CoverWindow {
    private var window: UIWindow?

    func show(_ view: some View) {
        guard window == nil,
              let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first
        else { return }
        let window = UIWindow(windowScene: scene)
        window.windowLevel = .alert + 1
        window.rootViewController = UIHostingController(rootView: view)
        window.isHidden = false
        self.window = window
    }

    func hide() {
        window?.isHidden = true
        window = nil
    }
}
