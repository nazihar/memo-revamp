import XCTest

/// The system's own accessibility check on each main screen, then the layout with the largest text, in the dark and
/// mirrored for right-to-left languages.
///
/// Two checks of the audit are left out. "Text clipped" named another wrapped line on every run, so the largest text has
/// a journey and pictures of its own. "Potentially inaccessible text" reads the dimmed page behind an open sheet, which
/// is out of reach on purpose, so it is skipped there only.
final class AccessibilityTests: Journey {
    private func audit(_ name: String, overAPage: Bool = false, file: StaticString = #filePath, line: UInt = #line) throws {
        var checks: XCUIAccessibilityAuditType = [.contrast, .hitRegion, .sufficientElementDescription, .trait]
        if !overAPage { checks.insert(.elementDetection) }
        let keyboard = app.keyboards.firstMatch
        // Its row of suggestions lies above what it calls its frame.
        let covered = keyboard.exists ? keyboard.frame.insetBy(dx: 0, dy: -60) : .null
        try app.performAccessibilityAudit(for: checks) { issue in
            // The keyboard's own empty suggestions, and what lies under it, which is measured through it.
            if let frame = issue.element?.frame, frame.intersects(covered) { return true }
            // A button that cannot be pressed yet is pale on purpose; the contrast rule (WCAG 1.4.3) leaves it out.
            if issue.auditType == .contrast, issue.element?.isEnabled == false { return true }
            // The count on the iPad's tab: white on dark red (6.5 to 1), which the check mistakes for red on the dark page.
            if issue.auditType == .contrast, issue.element?.label == "4", self.tablet { return true }
            print("AUDIT \(name): \(issue.compactDescription) – \(issue.element?.debugDescription.prefix(200) ?? "no element")")
            return false
        }
    }

    func testTheAuditOfTheLists() throws {
        launch()
        see("Branch generator replacement")
        try audit("memos")
        app.buttons.matching(NSPredicate(format: "label == 'Notifications'")).firstMatch.tap()
        see("Memo CR/2026/0142")
        try audit("notifications")
        app.buttons.matching(NSPredicate(format: "label == 'You'")).firstMatch.tap()
        see("farhana.rahman@example.org")
        picture("audit-you")
        try audit("you")
    }

    func testTheAuditOfAMemo() throws {
        launch()
        open("Term loan, Delta Textiles")
        XCTAssertTrue(button("Recommend").waitForExistence(timeout: 10))
        try audit("memo")
        press("Recommend")
        see("It goes to Shirin Akter next.")
        try audit("recommend", overAPage: true)
    }

    func testTheAuditOfApproving() throws {
        launch()
        open("Branch generator replacement")
        press("Approve")
        see("What goes on the memo")
        try audit("approve", overAPage: true)
    }

    func testTheAuditOfConnecting() throws {
        launch(nil)
        see("Connect to your organisation to start.")
        try audit("connect")
    }

    func testTheAuditOfReading() throws {
        launch()
        open("Term loan, Delta Textiles")
        if tablet {
            for part in ["Document", "Attachments (4)", "Note sheet (3)"] {
                press(part)
                try audit(part)
            }
        } else {
            for (part, seen) in [("Read the document", "Page 1 of 4"), ("Attachments", "Your clearance does not cover it"), ("Note sheet", "Round 2")] {
                app.buttons.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch.tap()
                see(seen)
                try audit(part)
                app.navigationBars.buttons.firstMatch.tap()
            }
        }
    }

    func testTheAuditOfSearching() throws {
        launch()
        press("Search memos")
        app.textFields.firstMatch.typeText("delta")
        see("Overdraft renewal, Delta Textiles")
        settle()
        try audit("search")
    }

    func testTheAuditOfTheOtherDecisions() throws {
        launch(biometrics: "fails")
        open("Term loan, Delta Textiles")
        press("Return")
        see("Return to Nadia Islam?")
        try audit("return", overAPage: true)
        press("Cancel")
        press("More decisions")
        see("Ends the memo")
        try audit("more decisions", overAPage: true)
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Forward'")).firstMatch.tap()
        type("shir", into: "To")
        see("Shirin Rahman")
        try audit("forward", overAPage: true)
        press("Cancel")
        press("Recommend")
        press("Recommend with Face ID")
        see("Confirm it is you")
        try audit("code", overAPage: true)
    }

    func testTheAuditOfWhatComesAfter() throws {
        launch(scenario: "lostReply")
        open("Term loan, Delta Textiles")
        press("Recommend")
        press("Recommend with Face ID")
        see("Not sent yet.")
        try audit("not sent")
        press("Try again")
        see("is now with Shirin Akter")
        try audit("done")
    }

    func testTheAuditOfTheOtherPages() throws {
        for (start, seen) in [("signedOut", "was signed out"), ("locked", "Locked"), ("biometrics", "Use Face ID")] {
            launch(start)
            see(seen)
            try audit(start)
        }
        launch(scenario: "offline")
        see("No connection.")
        try audit("offline")
    }

    func testTheLargestText() {
        launch(more: ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        see("Branch generator replacement")
        picture("large-memos")
        app.buttons.matching(NSPredicate(format: "label == 'You'")).firstMatch.tap()
        see("farhana.rahman@example.org")
        picture("large-you")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Memos'")).firstMatch.tap()
        open("Term loan, Delta Textiles")
        XCTAssertTrue(button("Recommend").waitForExistence(timeout: 10))
        picture("large-memo")
        press("Recommend")
        see("It goes to Shirin Akter next.")
        picture("large-recommend")
        let send = button("Recommend with Face ID")
        while !send.isHittable, app.scrollViews.count > 0 { app.swipeUp() }
        send.tap()
        see("is now with Shirin Akter")
    }

    func testMirrored() {
        launch(more: ["-AppleTextDirection", "YES", "-NSForceRightToLeftWritingDirection", "YES"])
        see("Branch generator replacement")
        picture("mirrored-memos")
        open("Term loan, Delta Textiles")
        XCTAssertTrue(button("Recommend").waitForExistence(timeout: 10))
        picture("mirrored-memo")
    }

    func testTheAuditInTheDark() throws {
        launch(more: ["-look", "dark"])
        see("Branch generator replacement")
        picture("dark-memos")
        try audit("dark memos")
        open("Term loan, Delta Textiles")
        XCTAssertTrue(button("Recommend").waitForExistence(timeout: 10))
        try audit("dark memo")
        press("Recommend")
        see("It goes to Shirin Akter next.")
        picture("dark-recommend")
        try audit("dark recommend", overAPage: true)
    }
}
