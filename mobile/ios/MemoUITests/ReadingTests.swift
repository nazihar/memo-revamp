import XCTest

final class ReadingTests: Journey {
    func testConnectAndArriveAtTheMemos() {
        launch(nil)
        type("memo.exmaple.org", into: "Your organisation’s web address")
        press("Continue")
        see("We could not reach this address.")
        picture("10-address")
        let field = app.textFields.firstMatch
        field.tap()
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 20) + "memo.example.org\n")
        press("Use Face ID")
        see("Know when something needs you?")
        picture("10-notifications")
        press("Not now")
        see("Branch generator replacement")
        picture("2-memos")
    }

    func testTheOtherEndsOfConnecting() {
        launch(nil)
        type("old.example.org\n", into: "Your organisation’s web address")
        see("Update the app to continue")
        picture("10-too-old")
        app.terminate()
        launch(nil)
        type("no.example.org\n", into: "Your organisation’s web address")
        see("was not connected")
        press("Try again")
        see("Connect to your organisation to start.")
    }

    func testReadEverythingOnAMemo() {
        launch()
        open("Term loan, Delta Textiles")
        if tablet {
            press("Document")
            XCTAssertTrue(text("Credit proposal").waitForExistence(timeout: 10))
            picture("5-document")
            press("Attachments (4)")
        } else {
            app.buttons.matching(NSPredicate(format: "label CONTAINS 'Read the document'")).firstMatch.tap()
            see("Page 1 of 4")
            picture("3-document")
            app.swipeLeft()
            see("Page 2 of 4")
            app.navigationBars.buttons.firstMatch.tap()
            app.buttons.matching(NSPredicate(format: "label CONTAINS 'Attachments'")).firstMatch.tap()
        }
        see("Your clearance does not cover it")
        picture("7-attachments")
        if tablet {
            press("Note sheet (3)")
        } else {
            app.navigationBars.buttons.firstMatch.tap()
            app.buttons.matching(NSPredicate(format: "label CONTAINS 'Note sheet'")).firstMatch.tap()
        }
        see("Round 2")
        see("Please attach the new valuation")
        see("Corrected ↓")
        see("Reason: The buildings are not part of the security")
        picture("7-notes")
    }

    func testADocumentOpensByItselfWhenItIsReady() {
        launch(scenario: "preparing")
        open("Term loan, Delta Textiles")
        if !tablet { app.buttons.matching(NSPredicate(format: "label CONTAINS 'Read the document'")).firstMatch.tap() }
        see("The document is being prepared")
        picture("13-preparing")
        XCTAssertTrue(text("The document is being prepared").waitForNonExistence(timeout: 15))
        XCTAssertFalse(text("could not be loaded").exists)
    }

    func testAFileThatCannotBeShown() {
        launch()
        open("Branch generator replacement")
        if tablet { press("Attachments (1)") } else { app.buttons.matching(NSPredicate(format: "label CONTAINS 'Attachments'")).firstMatch.tap() }
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Site survey.zip'")).firstMatch.tap()
        see("This file can’t be shown here")
        picture("13-unreadable")
    }

    /// The words of a document stay in the app: nothing to copy, share or look up on the web.
    func testNothingCanBeTakenFromADocument() {
        launch()
        open("Term loan, Delta Textiles")
        if tablet { press("Document") } else { app.buttons.matching(NSPredicate(format: "label CONTAINS 'Read the document'")).firstMatch.tap() }
        if !tablet { see("Page 1 of 4") }
        see("Credit proposal")
        let words = app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Credit proposal'")).allElementsBoundByIndex.last { $0.isHittable }
        guard let words else { return XCTFail("VoiceOver cannot read the document") }
        let word = words.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.5))
        let offered = app.descendants(matching: .any).matching(NSPredicate(format: "label IN {'Copy', 'Look Up', 'Translate', 'Search Web', 'Share…', 'Select All'}")).firstMatch
        word.press(forDuration: 1.5)
        XCTAssertFalse(offered.waitForExistence(timeout: 3), "after a long press")
        word.doubleTap()
        XCTAssertFalse(offered.waitForExistence(timeout: 3), "after two taps")
        picture("document-pressed")
    }

    func testOngoingEndedAndSearch() {
        launch()
        see("Branch generator replacement")
        app.buttons["Ongoing"].firstMatch.tap()
        see("With Head Office committee")
        picture("11-ongoing")
        app.buttons["Ended"].firstMatch.tap()
        see("Office move, first floor")
        picture("11-ended")
        press("Search memos")
        app.textFields.firstMatch.typeText("delta")
        see("Overdraft renewal, Delta Textiles")
        picture("11-search")
        app.textFields.firstMatch.typeText("x")
        see("No memos match “deltax”")
        press("Back")
        open("Annual audit plan")
        see("Final record")
        picture("13-ended")
        XCTAssertFalse(button("Recommend").exists)
    }

    func testNotificationsAndYou() {
        launch()
        see("Branch generator replacement")
        app.buttons.matching(NSPredicate(format: "label == 'Notifications'")).firstMatch.tap()
        see("Memo CR/2026/0142 is waiting for your approval")
        picture("9-notifications")
        app.buttons.matching(NSPredicate(format: "label == 'You'")).firstMatch.tap()
        see("farhana.rahman@example.org")
        see("Notifications on this")
        picture("9-you")
        press(tablet ? "Sign out of this tablet" : "Sign out of this phone")
        press("Sign out")
        see("Connect to your organisation to start.")
    }

    func testWithoutAConnectionMemosCanBeReadAndNotDecided() {
        launch(scenario: "offline")
        see("No connection.")
        open("Term loan, Delta Textiles")
        XCTAssertTrue(button("Recommend").waitForExistence(timeout: 10))
        XCTAssertFalse(button("Recommend").isEnabled)
    }

    func testADeviceWithoutAPasscodeIsRefused() {
        for start in [nil, "signedIn", "locked"] {
            launch(start, biometrics: "nopasscode")
            see("Set a passcode to continue")
            XCTAssertTrue(button("Open settings").isHittable, "nothing lies over it")
            XCTAssertFalse(text("Waiting for you").exists)
            XCTAssertFalse(text("Connect to your organisation").exists)
        }
        picture("10-no-passcode")
    }

    func testTheLockCoversTheApp() {
        launch("locked")
        see("Locked")
        press("Open with Face ID")
        XCTAssertTrue(text("Locked").waitForNonExistence(timeout: 5))
        see("Branch generator replacement")
    }
}
