import XCTest

final class DecidingTests: Journey {
    func testRecommendWithFaceIDAndOpenTheNext() {
        launch()
        open("Term loan, Delta Textiles")
        see(tablet ? "due tomorrow" : "Who approves")
        picture("3-memo")
        press("Recommend")
        see("It goes to Shirin Akter next.")
        XCTAssertFalse(app.staticTexts["What goes on the memo"].exists, "only an approval signs the memo")
        picture("4-recommend")
        type("Agreed.", into: "Remark (optional)")
        press("Recommend with Face ID")
        see("CR/2026/0142 is now with Shirin Akter.")
        picture("4-done")
        press("Open next")
        see("GS/2026/0087")
    }

    func testAskAQuestionOfSomeone() {
        launch()
        open("Term loan, Delta Textiles")
        press("More decisions")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Ask a question'")).firstMatch.tap()
        see("You can decide once your question is answered.")
        type("shir", into: "To")
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Shirin Rahman'")).firstMatch.tap()
        type("Which land is it?", into: "Your question")
        press("Ask a question")
        see("CR/2026/0142 is now with Shirin Rahman.")
    }

    func testOnATabletAnotherMemoTakesThePlaceOfApproved() throws {
        try XCTSkipUnless(tablet, "The list is beside the memo only on a tablet")
        launch()
        open("Term loan, Delta Textiles")
        press("Recommend")
        press("Recommend with Face ID")
        see("CR/2026/0142 is now with Shirin Akter.")
        open("Vendor for the card switch")
        see("asks for your opinion:")
    }

    func testALostReplyIsSentAgainAndSaysDoneOnlyThen() {
        launch(scenario: "lostReply")
        open("Term loan, Delta Textiles")
        press("Recommend")
        type("Agreed.", into: "Remark (optional)")
        press("Recommend with Face ID")
        see("Your remark is kept.")
        XCTAssertFalse(button("Recommend").exists)
        picture("4-not-sent")
        press("Try again")
        see("CR/2026/0142 is now with Shirin Akter.")
        press("Back to memos")
        see("Branch generator replacement")
        XCTAssertFalse(text("Term loan, Delta Textiles").exists)
    }

    func testReturnNeedsAReason() {
        launch()
        open("Term loan, Delta Textiles")
        press("Return")
        see("Return to Nadia Islam?")
        let send = app.buttons.matching(NSPredicate(format: "label == 'Return'")).allElementsBoundByIndex.last { $0.isHittable }
        XCTAssertEqual(send?.isEnabled, false)
        type("Please attach the new valuation of the land and buildings.", into: "What needs to change")
        picture("4-return")
        pressOnSheet("Return")
        see("CR/2026/0142 is now with Nadia Islam.")
    }

    func testTheCodeConfirmsWhenFaceIDFails() {
        launch(biometrics: "fails")
        open("Term loan, Delta Textiles")
        press("Recommend")
        press("Recommend with Face ID")
        see("Confirm it is you")
        let field = app.textFields["Six-digit code"]
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.typeText("407")
        picture("8-code")
        field.typeText("000")
        settle()
        pressOnSheet("Recommend")
        see("That code is not right.")
        field.tap()
        field.typeText("407913")
        settle()
        pressOnSheet("Recommend")
        see("CR/2026/0142 is now with Shirin Akter.")
    }

    func testForwardToSomeoneFoundByName() {
        launch()
        open("Term loan, Delta Textiles")
        press("More decisions")
        see("Ends the memo")
        picture("7-more")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Forward'")).firstMatch.tap()
        see("The person you choose holds the step instead of you.")
        type("shir", into: "To")
        see("Shirin Rahman")
        picture("8-choose")
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Shirin Rahman'")).firstMatch.tap()
        type("On leave.", into: "Remark")
        press("Forward")
        see("CR/2026/0142 is now with Shirin Rahman.")
    }

    func testSendBackToAnEarlierStep() {
        launch()
        open("Term loan, Delta Textiles")
        press("More decisions")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Send back'")).firstMatch.tap()
        see("Send CR/2026/0142 back")
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Tanvir Ahmed'")).firstMatch.tap()
        type("The figures differ.", into: "Remark")
        picture("12-send-back")
        press("Send back")
        see("CR/2026/0142 is now with")
    }

    func testGiveAnOpinion() {
        launch()
        open("Vendor for the card switch")
        see("Kamal Hossain asks for your opinion:")
        picture("12-asked")
        press("Give your opinion")
        see("Kamal Hossain still decides.")
        type("Five years is enough if the price is fixed.", into: "Your opinion")
        picture("12-opinion")
        pressOnSheet("Give your opinion")
        see("Opinion given")
    }

    func testAMemoThatChangedKeepsTheRemark() {
        launch(scenario: "changed")
        open("Term loan, Delta Textiles")
        press("Recommend")
        type("Agreed.", into: "Remark (optional)")
        press("Recommend with Face ID")
        see("This memo changed, so nothing was sent.")
        picture("12-changed")
        press("Recommend")
        see("It goes to Shirin Akter next.")
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "value == 'Agreed.'")).firstMatch.waitForExistence(timeout: 5))
    }

    func testAMemoDecidedBySomeoneElse() {
        launch(scenario: "taken")
        open("Term loan, Delta Textiles")
        press("Recommend")
        press("Recommend with Face ID")
        see("Kamal Hossain approved it at 9:38")
        picture("12-taken")
        XCTAssertTrue(button("Recommend").waitForNonExistence(timeout: 5))
    }

    func testApproveWithTheSignatureThatGoesOnTheMemo() {
        launch()
        open("Branch generator replacement")
        press("Approve")
        see("What goes on the memo")
        picture("4-approve")
        press("Approve with Face ID")
        see("GS/2026/0087")
        see("Open next")
        picture("4-approved")
    }

    func testASignatureIsNeededFirst() {
        launch(scenario: "noSignature")
        open("Branch generator replacement")
        press("Approve")
        see("This memo needs your signature.")
        see("Open on the web")
        picture("12-signature")
    }

    func testResubmitAMemoSentBack() {
        launch()
        open("Branch network risk review, Q3")
        see("Add the Sylhet figures.")
        picture("8-sent-back")
        press("Resubmit")
        see("A new round starts with the first approver.")
        pressOnSheet("Resubmit")
        see("BR/2026/0064 is now with Shirin Akter.")
    }

    func testARemovedDeviceIsSignedOut() {
        launch(scenario: "removed")
        open("Term loan, Delta Textiles")
        press("Recommend")
        press("Recommend with Face ID")
        see("was signed out")
        see("Memos saved on it have been erased.")
        picture("6-removed")
    }
}
