import Foundation
@testable import Memo
import Testing
import UIKit
import UserNotifications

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

extension AppLockTests {
    @Test func thePromptAloneLeavesTheAppOpenAndLeavingUnderItDoesNot() {
        var time = ContinuousClock.now
        let lock = AppLock(locked: false) { time }
        #expect(!lock.covers(inBackground: false, prompting: true))
        #expect(lock.covers(inBackground: false, prompting: false))
        #expect(lock.covers(inBackground: true, prompting: true))
        time += .seconds(61)
        lock.returned()
        #expect(lock.locked)
    }
}

/// Asks for the code before Face ID can be turned on, as the server does.
private final class CodeService: DemoService {
    var problem: ServiceError?
    private var confirmed = false

    override func useBiometrics(_ on: Bool) async throws(ServiceError) {
        guard confirmed else { throw .needsCode }
        if let problem { throw problem }
        try await super.useBiometrics(on)
    }

    override func confirm(code: String) async throws(ServiceError) {
        try await super.confirm(code: code)
        confirmed = true
    }
}

struct NotifierTests {
    private let line = DemoLine()
    private let checks = DemoBiometrics("face")

    private func model(_ system: DemoNews, phase: AppModel.Phase = .connecting) -> AppModel {
        AppModel(service: DemoService(.normal, checks), biometrics: checks, notifier: Notifier(line: line, system: system), phase: phase)
    }

    @Test func aYesAsksTheSystemAndGivesTheServerTheAddress() async {
        let system = DemoNews(nil)
        let app = model(system)
        await app.connect(to: "memo.example.org")
        await app.useBiometrics(false)
        #expect(app.phase == .askingForNotifications)
        #expect(!system.listening)
        await app.useNotifications(true)
        #expect(app.phase == .signedIn)
        #expect(app.notifier.on)
        #expect(system.listening)
        await app.notifier.arrived(Data([0x0A, 0xFF, 0x00]))
        #expect(line.addresses == ["0aff00"])
    }

    @Test func aNoAsksAppleForNothing() async {
        let system = DemoNews(nil)
        let app = model(system)
        await app.connect(to: "memo.example.org")
        await app.useBiometrics(false)
        await app.useNotifications(false)
        await app.returned()
        #expect(line.asked)
        #expect(!app.notifier.on)
        #expect(!system.listening)
        #expect(system.answer == nil)
    }

    @Test func nobodyIsAskedWhereNoneCanCome() async {
        line.available = false
        let app = model(DemoNews(nil))
        await app.connect(to: "memo.example.org")
        await app.useBiometrics(false)
        #expect(app.phase == .signedIn)
        #expect(!app.notifier.available)

        line.available = true
        let system = DemoNews(nil)
        system.works = false
        let build = model(system)
        await build.connect(to: "memo.example.org")
        await build.useBiometrics(false)
        #expect(build.phase == .signedIn)
    }

    @Test func theSystemsNoSendsThePersonToItsSettings() async {
        let system = DemoNews(false)
        let app = model(system, phase: .signedIn)
        await app.returned()
        #expect(app.notifier.refused)
        await app.turnNotifications(true)
        #expect(system.settingsOpened)
        #expect(!app.notifier.on)
        system.answer = true
        await app.returned()
        #expect(!app.notifier.refused)
        await app.turnNotifications(true)
        #expect(app.notifier.on)
    }

    @Test func theyStayOnUntilTheServerWasTold() async {
        let system = DemoNews()
        let app = model(system, phase: .signedIn)
        await app.returned()
        await app.turnNotifications(true)
        line.problem = .offline
        await app.turnNotifications(false)
        #expect(app.notifier.on)
        #expect(app.notSaved)
        #expect(system.listening)
        line.problem = nil
        await app.turnNotifications(false)
        #expect(!app.notifier.on)
        #expect(!system.listening)
    }

    @Test func touchingOneOpensTheTabAndSigningOutStopsThem() async {
        let system = DemoNews()
        let app = model(system, phase: .signedIn)
        await app.returned()
        await app.turnNotifications(true)
        await app.openNotifications()
        #expect(app.tab == .notifications)
        #expect(!app.notices.items.isEmpty)
        await app.signOut()
        #expect(!system.listening)
        await app.openNotifications()
        #expect(app.tab == .memos, "nobody is signed in")
    }
}

struct LockAfterSigningInTests {
    /// Whoever has just signed in is known.
    @Test func theLockOfTheLastSignInDoesNotAskTheNextOne() async {
        let checks = DemoBiometrics("face")
        let app = AppModel(service: DemoService(.normal, checks), biometrics: checks, notifier: Notifier(line: nil, system: DemoNews()), phase: .signedIn, locked: true)
        app.removed()
        app.signInAgain()
        await app.connect(to: "memo.example.org")
        await app.useBiometrics(false)
        #expect(app.phase == .signedIn)
        #expect(!app.lock.locked)
    }

    /// A call that was on its way when the person signed out fails because of it. Nobody removed the device.
    @Test func signingOutYourselfIsNotBeingRemoved() async {
        let checks = DemoBiometrics("face")
        let service = DemoService(.normal, checks)
        let app = AppModel(service: service, biometrics: checks, notifier: Notifier(line: nil, system: DemoNews()), phase: .signedIn)
        service.ended = false
        await app.signOut()
        app.removed()
        #expect(app.phase == .connecting)
    }

    @Test func timeAwayBeforeSigningInDoesNotCount() {
        var time = ContinuousClock.now
        let lock = AppLock(locked: false) { time }
        lock.left()
        lock.opened()
        time += .seconds(120)
        lock.returned()
        #expect(!lock.locked)
    }
}

struct NewsOnTheScreenTests {
    private let checks = DemoBiometrics("face")

    private func model(_ system: DemoNews, _ service: DemoService, phase: AppModel.Phase = .signedIn, locked: Bool = false) -> AppModel {
        AppModel(service: service, biometrics: checks, notifier: Notifier(line: DemoLine(), system: system), phase: phase, locked: locked)
    }

    @Test func theyStayUntilThePersonHasSeenWhatIsNew() async {
        let system = DemoNews()
        let app = model(system, DemoService(.normal, checks), locked: true)
        await app.returned()
        await app.refresh()
        #expect(system.cleared == 0, "the lock covers it")
        app.lock.opened()
        app.newsSeen()
        #expect(system.cleared == 1)
    }

    @Test func theMemosDoNotWaitForTheSystem() async {
        let service = DemoService(.normal, checks)
        let system = DemoNews()
        let app = model(system, service)
        await app.refresh()
        #expect(system.cleared == 1)
        var clearedWhenAsked = 0
        system.meanwhile = { clearedWhenAsked = system.cleared }
        await app.returned()
        #expect(clearedWhenAsked == 2, "the list was read again before the system was asked")
    }

    @Test func savedRowsAreNotNews() async {
        let system = DemoNews()
        let app = model(system, DemoService(.offline, checks))
        await app.returned()
        await app.refresh()
        app.newsSeen()
        #expect(system.cleared == 0)
    }

    @Test func oneThatComesLeavesTheRowsAlone() async {
        let service = DemoService(.normal, checks)
        service.later = DemoService.ended
        let app = model(DemoNews(), service)
        await app.refresh()
        await app.loadNotices()
        let first = app.list.rows.count
        let notices = app.notices.items.map(\.id)
        await app.more()
        #expect(app.list.rows.count > first)
        let all = app.list.rows.map(\.id)
        await app.newsCame()
        #expect(app.list.rows.map(\.id) == all)
        #expect(app.notices.items.map(\.id) == notices)
        #expect(app.waitingCount == first)
    }

    @Test func aSignInThatEndsMeanwhileIsNotHiddenByAQuestion() async {
        let system = DemoNews(nil)
        let app = model(system, DemoService(.normal, checks), phase: .connecting)
        system.meanwhile = { app.removed() }
        await app.connect(to: "memo.example.org")
        #expect(app.phase == .signedOut)

        let asked = model(system, DemoService(.normal, checks), phase: .askingForNotifications)
        system.meanwhile = { asked.removed() }
        await asked.useNotifications(true)
        #expect(asked.phase == .signedOut)
    }
}

struct AppDelegateTests {
    /// The system closes an app that answers late. The work ends only when the test lets it: without the limit this never
    /// comes back.
    @Test func aSlowServerDoesNotHoldUpTheSystem() async {
        let (server, answers) = AsyncStream.makeStream(of: Void.self)
        var ended = false
        await AppDelegate.wait(atMost: .milliseconds(50)) {
            for await _ in server {}
            ended = true
        }
        #expect(!ended)
        answers.finish()
    }

    /// Asked of the delegate the system itself asks. `nil` would mean that it never hears the app's answer.
    @Test func onlyTheSystemsOwnKeyboards() throws {
        let delegate = try #require(UIApplication.shared.delegate)
        #expect(delegate.application?(.shared, shouldAllowExtensionPointIdentifier: .keyboard) == false)
    }

    @Test func aQuickServerEndsTheWait() async {
        var ended = false
        await AppDelegate.wait(atMost: .seconds(3600)) { ended = true }
        #expect(ended)
    }

    /// As the system asks: a handler with another name would never be called, and nothing would say so.
    @Test func theSystemFindsTheHandlers() async throws {
        let delegate = try #require(UIApplication.shared.delegate)
        for name in ["didRegisterForRemoteNotificationsWithDeviceToken:", "didReceiveRemoteNotification:fetchCompletionHandler:"] {
            #expect(delegate.responds(to: NSSelectorFromString("application:\(name)")), "\(name)")
        }
        let own = try #require(UNUserNotificationCenter.current().delegate as? AppDelegate)
        let answer = await own.application(.shared, didReceiveRemoteNotification: ["memo": "other"])
        #expect(answer == .noData)
    }
}

struct AppModelTests {
    private func model(_ scenario: DemoService.Scenario = .normal, phase: AppModel.Phase = .signedIn) -> AppModel {
        let checks = DemoBiometrics("face")
        return AppModel(service: DemoService(scenario, checks), biometrics: checks, notifier: Notifier(line: DemoLine(), system: DemoNews(nil)), phase: phase)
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

    @Test func whatCannotBeLoadedSaysSo() async throws {
        let app = model(.broken)
        app.search = "delta"
        await app.runSearch()
        #expect(app.searchFailed)
        #expect(app.found == nil)
        await app.loadNotices()
        #expect(app.noticesRead == false)
        await app.load(memo: "loan")
        try await app.share(#require(app.memos["loan"]))
        #expect(app.notShared == "loan")
        app.open(memo: "generator")
        #expect(app.notShared == nil)
        app.search = ""
        #expect(!app.searchFailed)

        let new = model(.empty)
        #expect(new.noticesRead == nil)
        await new.loadNotices()
        #expect(new.noticesRead == true)
        #expect(new.notices.items.isEmpty)
    }

    @Test func theCodeSheetSaysWhatWentWrongAndStays() async {
        let checks = DemoBiometrics("face")
        let service = CodeService(.normal, checks)
        let app = AppModel(service: service, biometrics: checks, notifier: Notifier(line: nil, system: DemoNews()), phase: .signedIn)
        await app.useBiometrics(true)
        #expect(app.askingForCode)
        await app.confirm(code: "000000")
        #expect(app.codeProblem == .wrongCode)
        service.problem = .offline
        await app.confirm(code: DemoService.code)
        #expect(app.askingForCode)
        #expect(app.codeProblem == .offline, "the code was right, but turning it on did not work")
        #expect(!app.notSaved)
        service.problem = nil
        await app.confirm(code: DemoService.code)
        #expect(!app.askingForCode)
        #expect(app.biometrics.on)
    }

    @Test func aTooOldAppSaysSoUntilTheServerTakesItAgain() async {
        let checks = DemoBiometrics("face")
        let service = DemoService(.normal, checks)
        let app = AppModel(service: service, biometrics: checks, notifier: Notifier(line: nil, system: DemoNews()), phase: .signedIn)
        service.tooOld = true
        await app.returned()
        #expect(app.phase == .appTooOld)
        service.tooOld = false
        await app.returned()
        #expect(app.phase == .signedIn)
    }

    @Test func aDeviceWithoutAPasscodeIsRefusedUntilItHasOne() {
        let checks = DemoBiometrics("face")
        let app = AppModel(service: DemoService(.normal, checks), biometrics: checks, notifier: Notifier(line: nil, system: DemoNews()), phase: .signedIn)
        #expect(app.hasPasscode)
        checks.passcode = false
        app.askingForCode = true
        app.lookForPasscode()
        #expect(!app.hasPasscode)
        #expect(!app.askingForCode)
        #expect(app.phase == .signedIn, "nothing is lost")
        checks.passcode = true
        app.lookForPasscode()
        #expect(app.hasPasscode)
    }

    @Test func aMemoThatIsGoneLeavesTheScreen() async {
        let app = model()
        await app.load(memo: "nowhere")
        #expect(app.memoGone == "nowhere")
        #expect(app.memoFailed == nil)
    }

    @Test func theCountIsOfWhatWaitsWhicheverListIsOpen() async {
        let app = model()
        app.section = .ended
        await app.refresh()
        #expect(app.waitingCount > 0)
    }

    @Test func anotherMemoFromTheListTakesThePlaceOfApproved() async throws {
        let app = model()
        app.biometrics.on = true
        app.open(memo: "loan")
        await app.load(memo: "loan")
        try app.flow.start(.recommend, on: #require(app.memos["loan"]))
        await app.flow.submit(.recommend)
        #expect(app.flow.receipt != nil)
        app.open(memo: "switch")
        #expect(app.flow.receipt == nil)
        #expect(app.selected == "switch")
        #expect(app.memos["loan"] == nil)
    }

    @Test func aNotificationIsReadAndOpensItsMemo() async throws {
        let app = model()
        await app.loadNotices()
        app.tab = .notifications
        try await app.open(#require(app.notices.items.first))
        #expect(app.notices.items.first?.read == true)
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
        while app.flow.receipt?.next == nil { await Task.yield() } // It comes a moment after "done".
        app.finish(openNext: true)
        #expect(app.path == [.memo("generator")])
        #expect(app.memos["loan"] == nil)
        #expect(app.flow.stage == .idle)
    }
}
