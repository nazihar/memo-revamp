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
    /// An attachment of a kind the app cannot show.
    case unreadable(String, memo: String)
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
    var search = "" { didSet { if search.isEmpty { found = nil } } }
    var path: [Route] = []
    /// The memo beside the list on a tablet.
    var selected: String?

    private(set) var list = MemoList()
    private(set) var shown: MemoSection?
    private(set) var listFailed = false
    private(set) var found: [Found]?
    private(set) var memoFailed: String?
    private(set) var connectError: ConnectError?
    private(set) var memos: [String: Memo] = [:]
    private(set) var notices: [Notice] = []
    private(set) var account: Account?
    private(set) var saved: SavedMemos?
    private(set) var connecting = false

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
        lock = AppLock(locked: locked)
        flow = DecisionFlow(service: service, biometrics: biometrics)
        flow.onSignedOut = { [weak self] in self?.removed() }
        flow.onRefused = { [weak self] id in Task { await self?.load(memo: id); await self?.refresh() } }
        flow.onReceipt = { [weak self] in Task { await self?.refresh() } }
    }

    func connect(to address: String) async {
        guard !connecting else { return }
        connecting = true
        defer { connecting = false }
        connectError = nil
        do {
            try await service.connect(to: address)
            phase = biometrics.kind == .none ? .askingForNotifications : .askingForBiometrics
        } catch .cancelled {
            phase = .notConnected
        } catch .appTooOld {
            phase = .appTooOld
        } catch {
            connectError = error
        }
    }

    func useBiometrics(_ on: Bool) async {
        if on, await !biometrics.unlock() { return }
        biometrics.on = on
        if phase == .askingForBiometrics { phase = .askingForNotifications }
    }

    func useNotifications(_ on: Bool) async {
        await notifier.turn(on)
        phase = .signedIn
    }

    func refresh() async {
        let section = section
        listFailed = false
        let worked = await asking { () throws(ServiceError) in
            let list = try await service.list(section)
            guard section == self.section else { return }
            self.list = list
            shown = section
        }
        if !worked, section == self.section, shown != section { listFailed = true }
    }

    func runSearch() async {
        let words = search.trimmingCharacters(in: .whitespaces)
        guard !words.isEmpty else { return }
        await asking { () throws(ServiceError) in
            let found = try await service.search(words)
            // A slow answer to earlier words must not replace a newer one.
            if words == search.trimmingCharacters(in: .whitespaces) { self.found = found }
        }
    }

    func load(memo id: String) async {
        memoFailed = nil
        let worked = await asking { () throws(ServiceError) in memos[id] = try await service.memo(id) }
        if !worked, memos[id] == nil { memoFailed = id }
    }

    func loadNotices() async {
        await asking { () throws(ServiceError) in notices = try await service.notices() }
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
        await read(notices.filter { !$0.read })
    }

    func open(_ notice: Notice) async {
        await read([notice])
        guard let memo = notice.memo else { return }
        tab = .memos
        open(memo: memo)
    }

    /// Where "Open on the web" goes.
    var webAddress: URL? { account.flatMap { URL(string: "https://\($0.address)") } }

    func open(memo id: String) {
        path = [.memo(id)]
        selected = id
    }

    private func read(_ some: [Notice]) async {
        let ids = some.filter { !$0.read }.map(\.id)
        guard !ids.isEmpty else { return }
        await asking { () throws(ServiceError) in
            try await service.markRead(ids)
            for index in notices.indices where ids.contains(notices[index].id) { notices[index].read = true }
        }
    }

    /// After a decision: the next memo, or the list.
    func finish(openNext: Bool) {
        let receipt = flow.receipt
        flow.finish()
        if let receipt { memos = memos.filter { $0.value.number != receipt.number } }
        if openNext, let next = receipt?.next {
            open(memo: next.id)
        } else {
            path = []
            selected = nil
        }
    }

    func signOut() async {
        await service.signOut()
        forget()
        phase = .connecting
    }

    private func removed() {
        forget()
        phase = .signedOut
    }

    private func forget() {
        path = []
        selected = nil
        list = MemoList()
        shown = nil
        found = nil
        searching = false
        memos = [:]
        notices = []
        account = nil
        saved = nil
        search = ""
        section = .waiting
        tab = .memos
        biometrics.on = false
        notifier.forget()
        flow.forget()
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
