import AuthenticationServices
import UIKit

/// The organisation's sign-in page in the system's own browser window. The app never sees what is typed there.
final class SignInWindow: NSObject, ASWebAuthenticationPresentationContextProviding {
    private var session: ASWebAuthenticationSession?

    /// The address the page came back to the app with; nothing when the person closed the window.
    func open(_ page: URL, scheme: String) async -> String? {
        await withCheckedContinuation { waiting in
            let session = ASWebAuthenticationSession(url: page, callback: .customScheme(scheme)) { @Sendable back, _ in
                waiting.resume(returning: back?.absoluteString)
            }
            session.presentationContextProvider = self
            self.session = session
            // When it cannot start, it calls back with that error.
            session.start()
        }
    }

    func presentationAnchor(for _: ASWebAuthenticationSession) -> ASPresentationAnchor {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        return scene?.keyWindow ?? scene.map(ASPresentationAnchor.init) ?? ASPresentationAnchor()
    }
}
