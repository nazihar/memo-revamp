import Foundation
import Observation

enum Tab: Hashable, CaseIterable {
    case memos, notifications, you
}

enum Route: Hashable {
    case memo(String)
    case document(String)
    case attachments(String)
    case notes(String)
    case record(String)
    case file(Attachment, memo: String)
}

/// Where the person is in the app, and what has been fetched for the screens.
@Observable
final class AppModel {
    enum Phase: Equatable {
        case connecting, notConnected, appTooOld, askingForBiometrics, askingForNotifications, signedIn, signedOut
    }

    var phase: Phase
    var tab = Tab.memos
    var section = MemoSection.waiting
    var searching = false
    var search = "" { didSet { if search.isEmpty { found = nil; searchFailed = false } } }
    var path: [Route] = []
    /// The memo beside the list on a tablet.
    var selected: String?

    private(set) var list = MemoList()
    /// What waits for the person, for the count on the tab, whichever list is open.
    private(set) var waitingCount = 0
    private(set) var shown: MemoSection?
    private(set) var listFailed = false
    private(set) var found: [Found]?
    private(set) var searchFailed = false
    private(set) var memoFailed: String?
    /// The memo that is not there, or that the person may not read any more.
    private(set) var memoGone: String?
    /// The memo on which Claim or Release did not work.
    private(set) var notShared: String?
    private(set) var connectError: ConnectError?
    private(set) var memos: [String: Memo] = [:]
    private(set) var notices = Notices()
    /// Nothing until they were read once, or could not be.
    private(set) var noticesRead: Bool?
    /// Something under You could not be saved.
    var notSaved = false
    /// Turning Face ID on asks for the six-digit code first.
    var askingForCode = false
    private(set) var codeProblem: ServiceError?
    private(set) var confirming = false
    private var fetching = false
    /// Signed in, and the server no longer takes this version of the app.
    private(set) var outdated = false
    private(set) var account: Account?
    private(set) var saved: SavedMemos?
    private(set) var connecting = false
    /// The rows on the screen are more than the first page.
    private var grown = false
    /// The server has answered since the app came to the front.
    private var fresh = false

    /// Looked at again each time the app comes to the front.
    private(set) var hasPasscode: Bool

    let service: MemoService
    let biometrics: Biometrics
    let notifier: Notifier
    let lock: AppLock
    let flow: DecisionFlow

    init(service: MemoService, biometrics: Biometrics, notifier: Notifier, phase: Phase, locked: Bool = false) {
        self.service = service
        self.biometrics = biometrics
        self.notifier = notifier
        self.phase = phase
        hasPasscode = biometrics.hasPasscode
        lock = AppLock(locked: locked)
        flow = DecisionFlow(service: service, biometrics: biometrics)
        flow.onSignedOut = { [weak self] in self?.removed() }
        flow.onRefused = { [weak self] id in Task { await self?.load(memo: id); await self?.refresh() } }
        flow.onReceipt = { [weak self] id in
            Task {
                guard let self else { return }
                // Best effort: "done" stands without it.
                self.flow.offer(try? await self.service.next(after: id), after: id)
                await self.refresh()
            }
        }
    }

    func connect(to address: String) async {
        guard !connecting else { return }
        connecting = true
        defer { connecting = false }
        connectError = nil
        do {
            try await service.connect(to: address)
            await asking { () throws(ServiceError) in try await service.returned() }
            await notifier.cameBack()
            // The sign-in may have ended again already.
            guard phase != .signedOut else { return }
            phase = .askingForBiometrics
            if biometrics.kind == .none { biometricsAnswered() }
        } catch .cancelled {
            phase = .notConnected
        } catch .appTooOld {
            phase = .appTooOld
        } catch {
            connectError = error
        }
    }

    func useBiometrics(_ on: Bool) async {
        let first = phase == .askingForBiometrics
        // "Not now" straight after connecting: there is nothing to switch off yet.
        guard on || !first else { return biometricsAnswered() }
        do {
            try await service.useBiometrics(on)
            biometrics.on = on
            if first { biometricsAnswered() }
        } catch {
            switch error {
            case .cancelled: break
            case .signedOut: removed()
            case .needsCode where !askingForCode:
                codeProblem = nil
                askingForCode = true
            default: notSaved = true
            }
        }
    }

    private func biometricsAnswered() {
        phase = notifier.shouldAsk ? .askingForNotifications : .signedIn
    }

    /// The code that turning Face ID on asked for.
    func confirm(code: String) async {
        guard !confirming else { return }
        confirming = true
        defer { confirming = false }
        codeProblem = nil
        do {
            try await service.confirm(code: code)
            // The sheet stays until it is on, so that it can say what went wrong.
            try await service.useBiometrics(true)
            biometrics.on = true
            askingForCode = false
            if phase == .askingForBiometrics { biometricsAnswered() }
        } catch {
            switch error {
            case .cancelled: askingForCode = false
            case .signedOut: removed()
            default: codeProblem = error
            }
        }
    }

    /// The passcode may have been turned off, or on, in the device's settings.
    func lookForPasscode() {
        hasPasscode = biometrics.hasPasscode
        if !hasPasscode { askingForCode = false } // Its sheet would lie over the page that says so.
    }

    /// Back in the app after a while, or just started.
    func returned() async {
        guard phase == .signedIn || outdated else { return }
        fresh = false
        do {
            try await service.returned()
            if outdated { phase = .signedIn }
            outdated = false
        } catch .appTooOld {
            outdated = true
            phase = .appTooOld
        } catch .signedOut {
            removed()
        } catch {} // What is on the screen stays, and is asked for again below.
        guard phase == .signedIn else { return }
        if shown != nil { await refresh() }
        // The system can take its time to answer: the memos do not wait for it.
        if phase == .signedIn { await notifier.cameBack() }
    }

    /// From "This device was signed out" to connecting again.
    func signInAgain() {
        service.acknowledge()
        phase = .connecting
    }

    func useNotifications(_ on: Bool) async {
        if on { await notifier.turnOn() } else { notifier.notNow() }
        // The sign-in may have ended while the system asked.
        if phase == .askingForNotifications { phase = .signedIn }
    }

    /// The switch under You.
    func turnNotifications(_ on: Bool) async {
        guard !on else { return await notifier.turnOn() }
        do {
            try await notifier.turnOff()
        } catch {
            if error == .signedOut { removed() } else { notSaved = true }
        }
    }

    /// A notification was touched. It does not say what is new; the tab does.
    func openNotifications() async {
        guard phase == .signedIn else { return }
        tab = .notifications
        await loadNotices()
    }

    /// One came while the app is open. Rows the person has scrolled to stay where they are.
    func newsCame() async {
        guard phase == .signedIn else { return }
        if grown { await countWaiting() } else { await refresh() }
        await asking { () throws(ServiceError) in
            let first = try await service.notices(after: nil)
            let new = first.items.filter { item in !notices.items.contains { $0.id == item.id } }
            // None of them known: there may be more in between, so the list starts again.
            if new.count == first.items.count { notices = first } else { notices.items = new + notices.items }
            noticesRead = true
        }
    }

    /// Takes the notifications away once the person has seen what is new: not behind the lock, and not from saved rows.
    func newsSeen() {
        if fresh, !lock.locked, phase == .signedIn { notifier.seen() }
    }

    func refresh() async {
        let section = section
        listFailed = false
        let worked = await asking { () throws(ServiceError) in
            let list = try await service.list(section, after: nil)
            guard section == self.section else { return }
            self.list = list
            shown = section
            grown = false
            fresh = !list.offline
            newsSeen()
            if let count = list.waitingCount { waitingCount = count }
        }
        if !worked, section == self.section, shown != section { listFailed = true }
        // The count on the tab is of what waits, whichever list is open.
        if worked, section != .waiting { await countWaiting() }
    }

    private func countWaiting() async {
        if phase == .signedIn, let count = try? await service.list(.waiting, after: nil).waitingCount { waitingCount = count }
    }

    /// The rows after the last one, as it comes on the screen.
    func more() async {
        guard let next = list.next, shown == section, !fetching else { return }
        fetching = true
        defer { fetching = false }
        await asking { () throws(ServiceError) in
            let section = section
            let more = try await service.list(section, after: next)
            guard section == self.section, list.next == next else { return }
            list.rows += more.rows.filter { row in !list.rows.contains { $0.id == row.id } }
            list.next = more.next
            grown = true
        }
    }

    func runSearch() async {
        let words = search.trimmingCharacters(in: .whitespaces)
        guard !words.isEmpty else { return }
        searchFailed = false
        let worked = await asking { () throws(ServiceError) in
            let found = try await service.search(words)
            // A slow answer to earlier words must not replace a newer one.
            if words == search.trimmingCharacters(in: .whitespaces) { self.found = found }
        }
        if !worked, words == search.trimmingCharacters(in: .whitespaces) {
            found = nil
            searchFailed = true
        }
    }

    func load(memo id: String) async {
        memoFailed = nil
        do {
            let memo = try await service.memo(id)
            await flow.learned(about: memo)
            memos[id] = memo
            memoGone = nil
            // There is a connection again: the list beside or behind the memo is out of date.
            if list.offline, !memo.offline { await refresh() }
        } catch .gone {
            memos[id] = nil
            memoGone = id
            flow.drop(id)
        } catch .signedOut {
            removed()
        } catch {
            if memos[id] == nil { memoFailed = id }
        }
    }

    func loadNotices() async {
        let worked = await asking { () throws(ServiceError) in notices = try await service.notices(after: nil) }
        noticesRead = worked || noticesRead == true
    }

    /// Claim, or Release.
    func share(_ memo: Memo) async {
        flow.cancel()
        notShared = nil
        let worked = await asking { () throws(ServiceError) in try await service.share(memo) }
        await load(memo: memo.id)
        if !worked, phase == .signedIn { notShared = memo.id }
    }

    func moreNotices() async {
        guard let next = notices.next, !fetching else { return }
        fetching = true
        defer { fetching = false }
        await asking { () throws(ServiceError) in
            let more = try await service.notices(after: next)
            guard notices.next == next else { return }
            notices.items += more.items.filter { item in !notices.items.contains { $0.id == item.id } }
            notices.next = more.next
        }
    }

    func loadAccount() async {
        await asking { () throws(ServiceError) in account = try await service.account() }
        saved = await service.saved()
    }

    func eraseSaved() async {
        await service.eraseSaved()
        saved = await service.saved()
    }

    func markAllRead() async {
        await asking { () throws(ServiceError) in
            try await service.markAllRead()
            for index in notices.items.indices { notices.items[index].read = true }
        }
    }

    func open(_ notice: Notice) async {
        // The memo opens at once; marking the notice can take its time.
        if let memo = notice.memo {
            tab = .memos
            open(memo: memo)
        }
        guard !notice.read else { return }
        await asking { () throws(ServiceError) in
            try await service.markRead(notice.id)
            if let index = notices.items.firstIndex(where: { $0.id == notice.id }) { notices.items[index].read = true }
        }
    }

    /// Where "Open on the web" goes.
    var webAddress: URL? { account?.web }

    func open(memo id: String) {
        // On a tablet the list stays beside "Approved": another memo takes its place.
        if flow.receipt != nil { settle() }
        notShared = nil
        path = [.memo(id)]
        selected = id
    }

    /// After a decision: the next memo, or the list.
    func finish(openNext: Bool) {
        let next = flow.receipt?.next
        settle()
        if openNext, let next {
            open(memo: next.id)
        } else {
            path = []
            selected = nil
        }
    }

    /// The decided memo is read again when it is next opened.
    private func settle() {
        if let decided = flow.memo?.id { memos[decided] = nil }
        flow.finish()
    }

    func signOut() async {
        await service.signOut()
        forget()
        phase = .connecting
    }

    func removed() {
        guard service.ended else { return }
        forget()
        phase = .signedOut
    }

    private func forget() {
        path = []
        selected = nil
        list = MemoList()
        grown = false
        fresh = false
        waitingCount = 0
        shown = nil
        found = nil
        searching = false
        memos = [:]
        notices = Notices()
        noticesRead = nil
        memoGone = nil
        notShared = nil
        askingForCode = false
        outdated = false
        account = nil
        saved = nil
        search = ""
        section = .waiting
        tab = .memos
        biometrics.on = false
        notifier.forget()
        flow.forget()
        lock.opened()
    }

    /// Whether it worked. What is already on the screen stays there when it did not.
    @discardableResult
    private func asking(_ work: () async throws(ServiceError) -> Void) async -> Bool {
        do {
            try await work()
            return true
        } catch {
            if error == .signedOut { removed() }
            return false
        }
    }
}
