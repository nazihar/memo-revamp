import CryptoKit
import notify
import XCTest

/// The whole way against a real server on this computer: signing in on its web page, Face ID with a key in the Secure
/// Enclave, a document, a decision and signing out. `test.sh server` runs it; without a server it is skipped.
final class ServerTests: Journey {
    private let given = ProcessInfo.processInfo.environment
    /// The server takes each code once, so the next one is of a later half minute.
    private var lastStep = 0

    override func setUp() async throws {
        try await super.setUp()
        try XCTSkipIf(given["MEMO_SERVER"] == nil, "No server: run test.sh server")
        continueAfterFailure = false
    }

    func testConnectReadDecideAndSignOut() throws {
        try setFaceID(enrolled: true)
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        type(try setting("MEMO_SERVER"), into: "Your organisation’s web address")
        press("Continue")
        try signInOnTheWeb()

        press("Use Face ID")
        try face(matches: true)
        // A server without Apple's key does not ask about notifications.
        see("Waiting for you")
        picture("server-1-waiting")

        // A recommendation first, when there is one: the server treats it differently from an approval.
        let rows = ["Recommend", "Approve"].map { app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", $0)).firstMatch }
        XCTAssertTrue(rows[0].waitForExistence(timeout: 10) || rows[1].waitForExistence(timeout: 10), "nothing waits for this person")
        let row = rows[0].exists ? rows[0] : rows[1]
        row.tap()
        see("Who approves")
        picture("server-2-memo")
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Attachments'")).firstMatch.tap()
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'PDF'")).firstMatch.tap()
        see("Page 1 of 1")
        picture("server-2-attachment")
        app.navigationBars.buttons.firstMatch.tap()
        app.navigationBars.buttons.firstMatch.tap()
        let advance = app.buttons.matching(NSPredicate(format: "label == 'Recommend' OR label == 'Approve'")).firstMatch
        XCTAssertTrue(advance.waitForExistence(timeout: 10))
        let action = advance.label
        advance.tap()
        picture("server-3-sheet")
        press("\(action) with Face ID")
        try face(matches: true)
        see(action == "Approve" ? "Approved" : "Recommended")
        picture("server-4-done")
        press("Back to memos")

        press("Notifications")
        picture("server-5-notifications")
        press("You")
        see(try setting("MEMO_SERVER_EMAIL"))
        picture("server-6-you")
        press("Sign out of this phone")
        press("Sign out")
        see("Connect to your organisation to start.")
    }

    private func setting(_ name: String) throws -> String { try XCTUnwrap(given[name], "\(name) is not set") }

    private func signInOnTheWeb() throws {
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let go = system.buttons["Continue"]
        XCTAssertTrue(go.waitForExistence(timeout: 15), "the system did not ask")
        go.tap()
        let page = app.webViews.firstMatch
        let email = page.textFields["Email"]
        let connect = page.buttons["Connect"]
        // The browser remembers a sign-in that an earlier run began.
        let again = page.buttons["Sign in as someone else"]
        let ready = NSPredicate { _, _ in MainActor.assumeIsolated { email.exists || again.exists || connect.exists } }
        XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: ready, object: nil)], timeout: 30), .completed, "no sign-in page")
        if connect.exists {
            connect.tap()
            // It is the same person, and some time ago: the page wants to be sure.
            if page.buttons["Confirm"].waitForExistence(timeout: 5) {
                try typeCode(on: page)
                page.buttons["Confirm"].tap()
            }
            return
        }
        if again.exists { again.tap() }
        XCTAssertTrue(email.waitForExistence(timeout: 10))
        email.tap()
        email.typeText(try setting("MEMO_SERVER_EMAIL"))
        let password = page.secureTextFields["Password"]
        password.tap()
        password.typeText(try setting("MEMO_DEMO_PASSWORD"))
        page.buttons["Sign in"].tap()
        let save = app.buttons["Not Now"] // The system offers to keep the password.
        if save.waitForExistence(timeout: 5) { save.tap() }
        try typeCode(on: page)
        if page.buttons["Continue"].exists, page.buttons["Continue"].isEnabled { page.buttons["Continue"].tap() }
        XCTAssertTrue(connect.waitForExistence(timeout: 20), "no question whether to connect")
        picture("server-0-connect")
        connect.tap()
    }

    /// Digit by digit: the page moves on to the next box by itself, and digits typed at once overtake it.
    private func typeCode(on page: XCUIElement) throws {
        let code = page.textFields["Code"]
        XCTAssertTrue(code.waitForExistence(timeout: 20), "no code asked")
        code.tap()
        for (index, digit) in try nextCode().enumerated() {
            let box = index == 0 ? code : page.textFields["Character \(index + 1) of 6"]
            let reached = expectation(for: NSPredicate(format: "hasKeyboardFocus == true"), evaluatedWith: box)
            wait(for: [reached], timeout: 10)
            box.typeText(String(digit))
        }
    }

    // MARK: The authenticator app

    /// RFC 6238, as every authenticator app works it out.
    private func nextCode() throws -> String {
        let step = max(Int(Date.now.timeIntervalSince1970) / 30, lastStep + 1)
        lastStep = step
        let alphabet = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567")
        var (bits, value, key) = (0, 0, Data())
        for letter in try setting("MEMO_DEMO_TOTP_SECRET") {
            value = (value << 5 | (alphabet.firstIndex(of: letter) ?? 0)) & 0xFFFF
            bits += 5
            if bits >= 8 { bits -= 8; key.append(UInt8(truncatingIfNeeded: value >> bits)) }
        }
        let counter = withUnsafeBytes(of: UInt64(step).bigEndian) { Data($0) }
        let hash = Array(HMAC<Insecure.SHA1>.authenticationCode(for: counter, using: SymmetricKey(data: key)))
        let at = Int(hash[19] & 0x0F)
        let number = hash[at ..< at + 4].reduce(0) { $0 << 8 | Int($1) } & 0x7FFF_FFFF
        return String(format: "%06d", number % 1_000_000)
    }

    // MARK: The simulator's Face ID

    private func setFaceID(enrolled: Bool) throws {
        var token: Int32 = 0
        notify_register_check("com.apple.BiometricKit.enrollmentChanged", &token)
        notify_set_state(token, enrolled ? 1 : 0)
        notify_post("com.apple.BiometricKit.enrollmentChanged")
        notify_cancel(token)
    }

    /// Shows a face once the system's prompt is up.
    private func face(matches: Bool) throws {
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let allow = system.buttons["Allow"] // "Do you want to allow Memo to use Face ID?", the first time.
        if allow.waitForExistence(timeout: 3) { allow.tap() }
        let prompt = system.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Face ID'")).firstMatch
        XCTAssertTrue(prompt.waitForExistence(timeout: 10), "no Face ID prompt")
        notify_post("com.apple.BiometricKit_Sim.pearl.\(matches ? "match" : "nomatch")")
    }
}
