import Foundation

/// Made-up data for the screens, the same people and memos as on the boards. It behaves like a server where that
/// matters: a decision counts once per key, and a lost answer is not a decision lost.
final class DemoService: MemoService {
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
        /// Nothing can be loaded.
        case broken
    }

    /// The code the demo accepts.
    static let code = "407913"

    private(set) var decided: [UUID: Receipt] = [:]
    private(set) var sends: [UUID] = []
    private var asked = 0
    private let scenario: Scenario
    private var rows: [MemoRow]
    private var allNotices: [Notice]
    private var savedMemos = SavedMemos(count: 6, bytes: 14_000_000, days: 7)

    init(_ scenario: Scenario = .normal) {
        self.scenario = scenario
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

    func account() async throws(ServiceError) -> Account {
        Account(
            name: "Farhana Rahman",
            email: "farhana.rahman@example.org",
            organisation: "[Organisation name]",
            address: "memo.example.org",
            initials: "FR"
        )
    }

    func search(_ words: String) async throws(ServiceError) -> [Found] {
        MemoSection.allCases.compactMap { section in
            let from = switch section {
            case .waiting: rows
            case .ongoing: Self.ongoing
            case .ended: Self.ended + [Self.oldLoan]
            }
            let rows = from.filter { "\($0.subject) \($0.number)".localizedStandardContains(words) }
            return rows.isEmpty ? nil : Found(section: section, rows: rows)
        }
    }

    func list(_ section: MemoSection) async throws(ServiceError) -> MemoList {
        if scenario == .broken { throw .notConfirmed }
        var list = MemoList(waitingCount: rows.count, offline: scenario == .offline)
        switch section {
        case .waiting:
            list.rows = scenario == .offline ? Self.offline(rows) : rows
            list.ownInProgress = [Self.ongoing[0]]
        case .ongoing: list.rows = scenario == .empty ? [] : Self.ongoing
        case .ended: list.rows = scenario == .empty ? [] : Self.ended
        }
        return list
    }

    func memo(_ id: String) async throws(ServiceError) -> Memo {
        guard let memo = Self.memos(taken: scenario == .taken && !sends.isEmpty).first(where: { $0.id == id }) else { throw .notConfirmed }
        return memo
    }

    func document(of memo: String) async throws(ServiceError) -> Data {
        asked += 1
        if scenario == .preparing, asked < 3 { throw .preparing }
        return DemoFiles.proposal
    }

    func record(of memo: String) async throws(ServiceError) -> Data { DemoFiles.proposal }

    func file(_ attachment: Attachment) async throws(ServiceError) -> Data {
        switch attachment.kind {
        case .picture: DemoFiles.picture
        case .excel: Data("Year,Cash in,Cash out\n2024,41,33\n2025,47,36\n2026,52,38\n".utf8)
        default: DemoFiles.proposal
        }
    }

    func people(matching words: String) async throws(ServiceError) -> [Person] {
        guard !words.isEmpty else { return [] }
        return Self.people.filter { $0.name.localizedStandardContains(words) }
    }

    func send(_ decision: Decision) async throws(ServiceError) -> Receipt {
        if scenario == .removed { throw .signedOut }
        sends.append(decision.key)
        if scenario == .changed, sends.count == 1 { throw .refused(.changed) }
        if scenario == .taken { throw .refused(.notYours(by: "Kamal Hossain", outcome: .approved, on: Self.day(0, 9, 38))) }
        let first = decided[decision.key] == nil
        let receipt = decided[decision.key] ?? record(decision)
        decided[decision.key] = receipt
        if first, scenario == .lostReply { throw .notConfirmed }
        return receipt
    }

    func confirm(code: String) async throws(ServiceError) {
        if code != Self.code { throw .wrongCode }
    }

    func notices() async throws(ServiceError) -> [Notice] { allNotices }

    func markRead(_ ids: [String]) async throws(ServiceError) {
        for index in allNotices.indices where ids.contains(allNotices[index].id) { allNotices[index].read = true }
    }

    func saved() async -> SavedMemos { savedMemos }

    func eraseSaved() async { savedMemos = SavedMemos(count: 0, bytes: 0, days: 7) }

    func signOut() async {}

    private func record(_ decision: Decision) -> Receipt {
        let memo = Self.memos().first { $0.id == decision.memo }
        rows.removeAll { $0.id == decision.memo }
        let chosen = decision.people.first.flatMap { id in Self.people.first { $0.id == id }?.name }
        let nowWith: String? = switch decision.action {
        case .approve, .reject, .withdraw: nil
        case .return, .ask: memo?.author
        case .opinion, .answer: memo?.question?.by
        default: chosen ?? memo?.next
        }
        return Receipt(action: decision.action, number: memo?.number ?? "", nowWith: nowWith, next: rows.first)
    }
}
