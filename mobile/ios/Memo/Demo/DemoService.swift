#if DEBUG
import Foundation
import PDFKit

/// Made-up data for the screens, the same people and memos as on the boards. It behaves like a server where that
/// matters: a decision counts once per key, and a lost answer is not a decision lost.
class DemoService: MemoService {
    enum Scenario: String {
        /// Everything works.
        case normal
        /// Nothing waits for the person.
        case empty
        case offline
        /// The first decision arrives, but its answer is lost.
        case lostReply
        /// The device was removed on the web: the next decision learns of it.
        case removed
        /// Someone else acted first; the person can still decide.
        case changed
        /// The first decision finds the memo decided by someone else.
        case taken
        /// The document is still being converted at the first two questions.
        case preparing
        /// The memo asks for a signature and the person has none.
        case noSignature
        /// Nothing can be loaded.
        case broken
    }

    /// The code the demo accepts.
    static let code = "407913"

    private(set) var decided: [String: Receipt] = [:]
    private(set) var sends: [String] = []
    private var asked = 0
    private let scenario: Scenario
    private let biometrics: DemoBiometrics
    private var rows: [MemoRow]
    private var allNotices: [Notice]
    private var savedMemos = SavedMemos(count: 6, bytes: 14_000_000, days: 7)

    init(_ scenario: Scenario = .normal, _ biometrics: DemoBiometrics = DemoBiometrics("face")) {
        self.scenario = scenario
        self.biometrics = biometrics
        rows = scenario == .empty ? [] : Self.waiting
        allNotices = Self.notices
    }

    /// What each made-up address answers.
    func connect(to address: String) async throws(ConnectError) {
        switch address.lowercased().replacing("https://", with: "") {
        case "old.example.org": throw .appTooOld
        case "no.example.org": throw .cancelled
        case "suspended.example.org": throw .suspended
        case "www.example.org": throw .notMemo
        case "memo.exmaple.org": throw .unreachable
        case let host where !host.contains(".") || host.contains(" "): throw .notAnAddress
        default: return
        }
    }

    /// A second page of what waits.
    var later: [MemoRow] = []
    /// What the server says of this version of the app.
    var tooOld = false

    func returned() async throws(ServiceError) {
        if tooOld { throw .appTooOld }
    }

    func useBiometrics(_ on: Bool) async throws(ServiceError) {
        if on, biometrics.answer != .confirmed { throw .cancelled }
    }

    func account() async throws(ServiceError) -> Account {
        Account(
            name: "Farhana Rahman",
            email: "farhana.rahman@example.org",
            organisation: "[Organisation name]",
            address: "memo.example.org",
            web: URL(string: "https://memo.example.org")
        )
    }

    func search(_ words: String) async throws(ServiceError) -> [Found] {
        if scenario == .broken { throw .offline }
        return MemoSection.allCases.compactMap { section in
            let from = switch section {
            case .waiting: rows
            case .ongoing: Self.ongoing
            case .ended: Self.ended + [Self.oldLoan]
            }
            let rows = from.filter { "\($0.subject) \($0.number)".localizedStandardContains(words) }
            return rows.isEmpty ? nil : Found(section: section, rows: rows)
        }
    }

    func list(_ section: MemoSection, after: String?) async throws(ServiceError) -> MemoList {
        if scenario == .broken { throw .offline }
        if after != nil { return MemoList(rows: later) }
        var list = MemoList(waitingCount: rows.count, offline: scenario == .offline)
        switch section {
        case .waiting:
            list.rows = scenario == .offline ? Self.offline(rows) : rows
            list.ownInProgress = [Self.ongoing[0]]
            list.next = later.isEmpty ? nil : "2"
        case .ongoing: list.rows = scenario == .empty ? [] : Self.ongoing
        case .ended: list.rows = scenario == .empty ? [] : Self.ended
        }
        return list
    }

    func memo(_ id: String) async throws(ServiceError) -> Memo {
        guard var memo = Self.memos(taken: scenario == .taken && !sends.isEmpty).first(where: { $0.id == id }) else { throw .gone }
        if scenario == .offline { memo.savedAt = Self.day(-1, 9, 5) }
        return memo
    }

    func open(_ reading: Reading, of _: Memo) async throws(ServiceError) -> PDFDocument {
        guard case let .attachment(file) = reading else {
            asked += 1
            if scenario == .preparing, asked < 3 { throw .preparing }
            return try pages(DemoFiles.proposal)
        }
        if file.kind == .other { throw .unreadable }
        return try pages(file.kind == .picture ? DemoFiles.picture : DemoFiles.proposal)
    }

    private func pages(_ data: Data) throws(ServiceError) -> PDFDocument {
        guard let document = PDFDocument(reading: data) else { throw .unreadable }
        return document
    }

    func share(_: Memo) async throws(ServiceError) {
        if scenario == .broken { throw .offline }
    }

    func people(matching words: String) async throws(ServiceError) -> [Person] {
        guard !words.isEmpty else { return [] }
        return Self.people.filter { $0.name.localizedStandardContains(words) }
    }

    func signature(for memo: String) async throws(ServiceError) -> SignaturePreview {
        SignaturePreview(picture: DemoFiles.signature, name: "Farhana Rahman", title: "Head of Credit", id: "signature", missing: scenario == .noSignature)
    }

    func send(_ decision: Decision, confirmed: Bool) async throws(ServiceError) -> Receipt {
        if scenario == .removed { throw .signedOut }
        if scenario == .broken { throw .offline }
        if decision.action.advances, !confirmed {
            switch biometrics.on ? biometrics.answer : .useCode {
            case .confirmed: break
            case .cancelled: throw .cancelled
            case .useCode: throw .needsCode
            }
        }
        sends.append(decision.key)
        if scenario == .changed, sends.count == 1 { throw .refused(.changed) }
        if scenario == .taken { throw .refused(.notYours(.init(by: "Kamal Hossain", what: .approved, on: Self.day(0, 9, 38)))) }
        let first = decided[decision.key] == nil
        let receipt = decided[decision.key] ?? record(decision)
        decided[decision.key] = receipt
        if first, scenario == .lostReply { throw .notConfirmed }
        return receipt
    }

    func confirm(code: String) async throws(ServiceError) {
        if code != Self.code { throw .wrongCode }
    }

    func unconfirmed(on _: Memo) async -> Decision? { nil }

    func next(after _: String) async throws(ServiceError) -> MemoRow? { rows.first }

    func notices(after _: String?) async throws(ServiceError) -> Notices {
        if scenario == .broken { throw .offline }
        return Notices(items: scenario == .empty ? [] : allNotices)
    }

    func markRead(_ id: String) async throws(ServiceError) {
        for index in allNotices.indices where allNotices[index].id == id { allNotices[index].read = true }
    }

    func markAllRead() async throws(ServiceError) {
        for index in allNotices.indices { allNotices[index].read = true }
    }

    func saved() async -> SavedMemos? { savedMemos }

    func eraseSaved() async { savedMemos = SavedMemos(count: 0, bytes: 0, days: 7) }

    func signOut() async {}

    var ended = true

    func check() async {}

    func acknowledge() {}

    private func record(_ decision: Decision) -> Receipt {
        let memo = Self.memos().first { $0.id == decision.memo }
        rows.removeAll { $0.id == decision.memo }
        let chosen = decision.people.first.flatMap { id in Self.people.first { $0.id == id }?.name }
        let nowWith: String? = switch decision.action {
        case .approve, .reject, .withdraw: nil
        case .return: memo?.author
        case .opinion, .answer: memo?.question?.by
        default: chosen ?? memo?.next
        }
        return Receipt(action: decision.action, number: memo?.number ?? "", nowWith: nowWith, ended: [.approve, .reject, .withdraw].contains(decision.action))
    }
}

/// Stands in for the system's prompt in tests, which cannot show a face to a simulator.
/// A person's answer about notifications, and what the server was told.
final class DemoLine: NewsLine {
    var available = true
    private(set) var asked: Bool
    private(set) var wanted: Bool
    private(set) var addresses: [String] = []
    var problem: ServiceError?

    init(wanted: Bool = false) {
        asked = wanted
        self.wanted = wanted
    }

    func answer(_ yes: Bool) {
        asked = true
        wanted = yes
    }

    func forget() {
        asked = false
        wanted = false
    }

    func register(address: String) async { if wanted { addresses.append(address) } }

    func stop() async throws(ServiceError) {
        if let problem { throw problem }
        answer(false)
    }
}

/// Tests must not depend on what a simulator was once asked.
final class DemoNews: NewsSystem {
    var works = true
    var answer: Bool?
    /// What the person will say when the system asks.
    var says = true
    private(set) var listening = false
    private(set) var settingsOpened = false
    private(set) var cleared = 0
    /// What happens while the system is asked.
    var meanwhile: () -> Void = {}

    init(_ answer: Bool? = true) { self.answer = answer }

    func allowed() async -> Bool? {
        meanwhile()
        return answer
    }

    func ask() async -> Bool {
        answer = says
        return says
    }

    func openSettings() async { settingsOpened = true }
    func listen() { listening = true }
    func stopListening() { listening = false }
    func clear() { cleared += 1 }
}

final class DemoBiometrics: Biometrics {
    enum Answer {
        case confirmed, cancelled, useCode
    }

    let answer: Answer
    private let has: Kind
    /// A test turns it off, as the person can in the device's settings.
    var passcode: Bool

    init(_ name: String) {
        passcode = name != "nopasscode"
        has = name == "none" || name == "nopasscode" ? .none : name == "touch" ? .touch : .face
        answer = name == "fails" || has == .none ? .useCode : name == "cancelled" ? .cancelled : .confirmed
        super.init()
    }

    override var kind: Kind { has }
    override var hasPasscode: Bool { passcode }
    override func unlock() async -> Bool { answer == .confirmed }
}
#endif
