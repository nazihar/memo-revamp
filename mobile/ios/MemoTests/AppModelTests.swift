import Foundation
@testable import Memo
import Testing

struct AppLockTests {
    @Test func locksAfterAMinuteAwayAndNotBefore() {
        var time = ContinuousClock.now
        let lock = AppLock(locked: false) { time }
        lock.left()
        time += .seconds(59)
        lock.returned()
        #expect(!lock.locked)
        lock.left()
        time += .seconds(60)
        lock.returned()
        #expect(lock.locked)
        lock.opened()
        #expect(!lock.locked)
    }

    @Test func leavingTwiceCountsFromTheFirstTime() {
        var time = ContinuousClock.now
        let lock = AppLock(locked: false) { time }
        lock.left()
        time += .seconds(40)
        lock.left()
        time += .seconds(40)
        lock.returned()
        #expect(lock.locked)
    }
}

struct AppModelTests {
    private func model(_ scenario: DemoService.Scenario = .normal, phase: AppModel.Phase = .signedIn) -> AppModel {
        AppModel(service: DemoService(scenario), biometrics: DemoBiometrics("face"), notifier: Notifier(), phase: phase)
    }

    @Test(arguments: [
        ("hello", ConnectError.notAnAddress), ("memo.exmaple.org", .unreachable), ("www.example.org", .notMemo), ("suspended.example.org", .suspended),
    ]) func anAddressThatDoesNotWorkSaysWhy(_ address: String, _ error: ConnectError) async {
        let app = model(phase: .connecting)
        await app.connect(to: address)
        #expect(app.phase == .connecting)
        #expect(app.connectError == error)
        #expect(error.words != nil)
    }

    @Test func connectingGoesOnToFaceIDThenNotifications() async {
        let app = model(phase: .connecting)
        await app.connect(to: "memo.example.org")
        #expect(app.phase == .askingForBiometrics)
        await app.useBiometrics(true)
        #expect(app.biometrics.on)
        #expect(app.phase == .askingForNotifications)
        await app.useNotifications(false)
        #expect(app.phase == .signedIn)
    }

    @Test func cancellingAndAnOldAppHavePagesOfTheirOwn() async {
        let app = model(phase: .connecting)
        await app.connect(to: "no.example.org")
        #expect(app.phase == .notConnected)
        await app.connect(to: "old.example.org")
        #expect(app.phase == .appTooOld)
    }

    @Test func searchingLooksInAllThreeLists() async {
        let app = model()
        app.search = "delta"
        await app.runSearch()
        #expect(app.found?.map(\.section) == [.waiting, .ended])
        app.search = "dleta"
        await app.runSearch()
        #expect(app.found == [])
        app.search = ""
        #expect(app.found == nil)
    }

    @Test func aListThatFailsSaysSoOnlyWhenNothingCanBeShown() async {
        let app = model(.broken)
        await app.refresh()
        #expect(app.listFailed)
        #expect(app.shown == nil)
    }

    @Test func aNotificationIsReadAndOpensItsMemo() async throws {
        let app = model()
        await app.loadNotices()
        app.tab = .notifications
        try await app.open(#require(app.notices.first))
        #expect(app.notices.first?.read == true)
        #expect(app.tab == .memos)
        #expect(app.path == [.memo("loan")])
    }

    @Test func theNextMemoOpensAfterADecision() async throws {
        let app = model()
        app.biometrics.on = true
        app.open(memo: "loan")
        await app.load(memo: "loan")
        try app.flow.start(.recommend, on: #require(app.memos["loan"]))
        await app.flow.submit(.recommend)
        app.finish(openNext: true)
        #expect(app.path == [.memo("generator")])
        #expect(app.memos["loan"] == nil)
        #expect(app.flow.stage == .idle)
    }
}

struct OpenedFileTests {
    @Test func theOpenAttachmentIsProtectedAndErased() throws {
        let file = Attachment(id: "1", name: "a/b: c", kind: .pdf, bytes: 3)
        let url = try OpenedFile.write(Data("abc".utf8), as: file)
        #expect(url.lastPathComponent == "a-b- c.pdf")
        #expect(FileManager.default.fileExists(atPath: url.path()) || FileManager.default.fileExists(atPath: url.path(percentEncoded: false)))
        OpenedFile.erase()
        #expect(!FileManager.default.fileExists(atPath: url.path(percentEncoded: false)))
    }
}
