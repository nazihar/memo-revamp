import notify
import UIKit
import XCTest

/// The whole way against a real server on this computer, with the device's own keys and files (E05 T3 and T4): signing in on
/// its web page, Face ID with a key in the Secure Enclave, a document, decisions, no connection and a removed phone.
/// `test.sh server` runs it; without a server it is skipped.
final class ServerTests: Journey {
    private var demo: Demo!
    private var line: Line!

    override func setUp() async throws {
        try await super.setUp()
        try XCTSkipIf(ProcessInfo.processInfo.environment["MEMO_SERVER"] == nil, "No server: run test.sh server")
        demo = try Demo.given()
        let port = try URL(string: demo.server).orThrow().port.orThrow()
        line = try Line(to: UInt16(port))
        setFaceID(enrolled: true)
    }

    override func tearDown() async throws {
        line?.close()
        try await super.tearDown()
    }

    func testAMemoIsReturnedSentAgainAndApproved() throws {
        let subject = "Phone journey \(UUID().uuidString.prefix(8))"
        let author = try now { try await Colleague("user", self.demo) }
        let approver = try now { try await self.approver() }
        let memo = try now { try await author.sendMemo(subject, to: approver, attachment: self.annex()) }
        try connect(approver)
        picture("server-1-waiting")

        open(subject)
        see("Who approves")
        picture("server-2-memo")
        read("annex.pdf")
        press("Return")
        type("Please add the annex.", into: "What needs to change")
        pressOnSheet("Return")
        see("Returned")
        XCTAssertEqual(try now { try await author.status(of: memo) }, "RETURNED")

        try now { try await author.sendAgain(memo) }
        press("Back to memos")
        comeBack()
        open(subject)
        press("Approve")
        see("What goes on the memo")
        line.loseAnswer(to: "/approve")
        picture("server-3-sheet")
        press("Approve with Face ID")
        try face()
        see("Not sent yet.")
        picture("server-4-not-sent")
        XCTAssertEqual(try now { try await author.status(of: memo) }, "APPROVED", "the server had it all along")
        line.mend()
        press("Try again")
        try face()
        see("Approved")
        picture("server-5-done")
        press("Back to memos")

        press("You")
        see(approver.email)
        press(tablet ? "Sign out of this tablet" : "Sign out of this phone")
        press("Sign out")
        see("Connect to your organisation to start.")
        XCTAssertEqual(try now { try await approver.phones() }, [])
    }

    func testARemovedPhoneKeepsNothing() throws {
        let subject = "Phone journey \(UUID().uuidString.prefix(8))"
        let author = try now { try await Colleague("user", self.demo) }
        let approver = try now { try await self.approver() }
        _ = try now { try await author.sendMemo(subject, to: approver, attachment: self.annex()) }
        let before = try? OnDisk().secrets()
        try connect(approver)
        let disk = try OnDisk()
        open(subject)
        read("annex.pdf")
        goBack()

        line.cut()
        comeBack()
        see("No connection.")
        open(subject)
        read("annex.pdf")
        picture("server-6-offline")
        goBack()
        let saved = try disk.savedMemos()
        XCTAssertFalse(saved.isEmpty, "the memo is on the phone")
        for (name, bytes) in try disk.files() {
            XCTAssertNil(bytes.range(of: Data(subject.utf8)), "\(name) can be read by anyone")
        }
        let secrets = try disk.secrets()
        XCTAssertGreaterThanOrEqual(secrets, 4, "the sign-in, the key of the saved memos and the two signing keys")

        try now { try await approver.removePhones() }
        line.mend()
        comeBack()
        see("was signed out")
        see("Memos saved on it have been erased.")
        picture("server-7-removed")
        // Without the key a copy of the files that someone made before cannot be opened either.
        XCTAssertEqual(try disk.savedMemos().keys.sorted(), [])
        XCTAssertEqual(try disk.secrets(), 1, "only that it was signed out (before connecting: \(before ?? 0))")
        press("Sign in again")
        see("Connect to your organisation to start.")
    }

    /// Needs the server's Word converter: `E2E_DOCUMENTS=1 ci/e2e-stack.sh start`.
    func testAWordDocumentAndItsSignedCopyAreRead() throws {
        try XCTSkipIf(ProcessInfo.processInfo.environment["MEMO_DOCUMENTS"] == nil, "The server converts no Word documents")
        let subject = "Phone journey \(UUID().uuidString.prefix(8))"
        let author = try now { try await Colleague("user", self.demo) }
        let approver = try now { try await self.approver() }
        let memo = try now { try await author.sendMemo(subject, to: approver, attachment: self.annex(), pages: ["The request of the branch", "What it costs"]) }
        try connect(approver)
        open(subject)
        if tablet { press("Document") } else { pressRow("Read the document") }
        // The first time it may say that the document is being prepared, and then it opens by itself.
        XCTAssertTrue(text("The request of the branch").waitForExistence(timeout: 90), "the document did not open")
        picture("server-8-word")
        if !tablet { see("Page 1 of 2") }
        app.swipeLeft()
        see("What it costs")
        if !tablet { see("Page 2 of 2") }
        goBack()

        press("Approve")
        see("What goes on the memo")
        press("Approve with Face ID")
        try face()
        see("Approved")
        press("Back to memos")
        try now {
            while try await !author.hasRecord(memo) { try await Task.sleep(for: .seconds(1)) }
        }
        press("Ended")
        open(subject)
        if tablet { press("Final record") } else { pressRow("Final record") }
        see("This file is the memo") // Its first page says what it is; the document comes after it.
        picture("server-9-record")
        app.swipeLeft()
        see("The request of the branch")
        picture("server-10-record-document")
    }

    private func pressRow(_ words: String) {
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10), "no row: \(words)")
        row.tap()
    }

    /// What happens at the computer. The tests wait for it themselves: an asynchronous test that stops at a failure hangs.
    @discardableResult
    private func now<Answer>(_ work: @escaping @MainActor () async throws -> Answer) throws -> Answer {
        var answer: Result<Answer, any Error>?
        let done = expectation(description: "the server answered")
        Task { @MainActor in
            do { answer = try await .success(work()) } catch { answer = .failure(error) }
            done.fulfill()
        }
        wait(for: [done], timeout: 90)
        return try answer.orThrow().get()
    }

    // MARK: On the phone

    /// Another person on each kind of device: the server lets nobody sign in too often.
    private func approver() async throws -> Colleague { try await Colleague(tablet ? "director" : "head.credit", demo) }

    /// Types the address, signs `person` in on the web page and turns Face ID on.
    private func connect(_ person: Colleague) throws {
        try now { // What an earlier run left: its phone, and the browser that is still signed in.
            try await person.removePhones()
            try await person.signOutElsewhere()
        }
        let address = try now { try await self.line.address() }
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        type(address, into: "Your organisation’s web address")
        press("Continue")
        try signInOnTheWeb(person)
        press("Use Face ID")
        try face()
        // A server without Apple's key does not ask about notifications.
        see("Ongoing")
        XCTAssertEqual(try now { try await person.phones() }.count, 1)
    }

    /// Opens the attachment, sees its page, and comes back to the memo.
    private func read(_ file: String) {
        let attachments = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Attachments'")).firstMatch
        XCTAssertTrue(attachments.waitForExistence(timeout: 10))
        attachments.tap()
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", file)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10), "no attachment")
        row.tap()
        see("Page 1 of 1")
        if tablet { return press("Close") }
        goBack()
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        goBack()
        see("Who approves")
    }

    private func goBack() {
        if !tablet { app.navigationBars.buttons.firstMatch.tap() }
    }

    /// Away for a moment, as when the person looks at another app.
    private func comeBack() {
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 10) || app.state == .runningBackgroundSuspended)
        app.activate()
    }

    /// One page, blue.
    private func annex() -> Data {
        let page = CGRect(x: 0, y: 0, width: 300, height: 400)
        return UIGraphicsPDFRenderer(bounds: page).pdfData { context in
            context.beginPage()
            UIColor.blue.setFill()
            context.fill(page.insetBy(dx: 50, dy: 50))
        }
    }

    // MARK: On the web page

    private func signInOnTheWeb(_ person: Colleague) throws {
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let go = system.buttons["Continue"]
        XCTAssertTrue(go.waitForExistence(timeout: 15), "the system did not ask")
        go.tap()
        let page = app.webViews.firstMatch
        let email = page.textFields["Email"]
        let connect = page.buttons["Connect"]
        XCTAssertTrue(email.waitForExistence(timeout: 30), "no sign-in page")
        email.tap()
        email.typeText(person.email)
        let password = page.secureTextFields["Password"]
        password.tap()
        password.typeText(demo.password)
        page.buttons["Sign in"].tap()
        let save = app.buttons["Not Now"] // The system offers to keep the password.
        if save.waitForExistence(timeout: 5) { save.tap() }
        try typeCode(of: person, on: page)
        if page.buttons["Continue"].exists, page.buttons["Continue"].isEnabled { page.buttons["Continue"].tap() }
        XCTAssertTrue(connect.waitForExistence(timeout: 20), "no question whether to connect")
        picture("server-0-connect")
        connect.tap()
    }

    /// Digit by digit: the page moves on to the next box by itself, and digits typed at once overtake it.
    private func typeCode(of person: Colleague, on page: XCUIElement) throws {
        let code = page.textFields["Code"]
        XCTAssertTrue(code.waitForExistence(timeout: 20), "no code asked")
        code.tap()
        for (index, digit) in try now({ try await Authenticator.code(for: person.email, self.demo) }).enumerated() {
            let box = index == 0 ? code : page.textFields["Character \(index + 1) of 6"]
            let reached = expectation(for: NSPredicate(format: "hasKeyboardFocus == true"), evaluatedWith: box)
            wait(for: [reached], timeout: 10)
            box.typeText(String(digit))
        }
    }

    // MARK: The simulator's Face ID

    private func setFaceID(enrolled: Bool) {
        var token: Int32 = 0
        notify_register_check("com.apple.BiometricKit.enrollmentChanged", &token)
        notify_set_state(token, enrolled ? 1 : 0)
        notify_post("com.apple.BiometricKit.enrollmentChanged")
        notify_cancel(token)
    }

    /// Shows the right face once the system's prompt is up.
    private func face() throws {
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let allow = system.buttons["Allow"] // "Do you want to allow Memo to use Face ID?", the first time.
        if allow.waitForExistence(timeout: 3) { allow.tap() }
        let prompt = system.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Face ID'")).firstMatch
        XCTAssertTrue(prompt.waitForExistence(timeout: 10), "no Face ID prompt")
        notify_post("com.apple.BiometricKit_Sim.pearl.match")
    }
}
