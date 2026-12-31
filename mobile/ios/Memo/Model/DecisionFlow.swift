import Foundation
import Observation

/// One decision from the first press to the server's confirmation. It says "done" only once there is a receipt.
@Observable
final class DecisionFlow {
    enum Stage: Equatable {
        case idle
        /// The list under the ⋯ button.
        case choosing
        case writing(Action)
        case code(Decision)
        case unsent(Decision)
        case refused(Refusal, Decision)
        case done(Receipt)
    }

    private(set) var stage = Stage.idle
    private(set) var sending = false
    /// Why the last code did not count.
    private(set) var codeProblem: ServiceError?
    /// Why the last decision never left the device. The person can press again.
    private(set) var problem: ServiceError?
    private(set) var memo: Memo?
    /// Decisions the server has not confirmed, by memo. Each stays until it is confirmed or refused, also while another
    /// memo is being decided, because sending it again must carry the same key.
    private var unconfirmed: [String: Decision] = [:]

    /// What an approval puts on the memo, asked for as its sheet opens.
    enum Signing: Equatable {
        case loading, failed
        case ready(SignaturePreview)
    }

    private(set) var signing = Signing.loading
    private var asked: Task<Void, Never>?

    private let service: MemoService
    private let biometrics: Biometrics
    var onSignedOut: () -> Void = {}
    var onReceipt: (String) -> Void = { _ in }
    var onRefused: (String) -> Void = { _ in }

    init(service: MemoService, biometrics: Biometrics) {
        self.service = service
        self.biometrics = biometrics
    }

    /// Whether the sheet over the memo is up.
    var asking: Bool {
        switch stage {
        case .choosing, .writing, .code: true
        case .idle, .unsent, .refused, .done: false
        }
    }

    var receipt: Receipt? {
        if case let .done(receipt) = stage { receipt } else { nil }
    }

    func unsent(for memo: String) -> Decision? {
        unconfirmed[memo]
    }

    func refusal(for memo: String) -> Refusal? {
        if case let .refused(refusal, decision) = stage, decision.memo == memo { refusal } else { nil }
    }

    /// What the person wrote for a decision that was refused, to begin again with.
    private(set) var kept: Decision?

    func keptRemark(for action: Action, on memo: Memo) -> String {
        if let kept, kept.memo == memo.id, kept.action == action { kept.remark } else { "" }
    }

    func choose(on memo: Memo) {
        guard free(memo) else { return }
        self.memo = memo
        problem = nil
        stage = .choosing
    }

    func start(_ action: Action, on memo: Memo) {
        guard free(memo) else { return }
        self.memo = memo
        problem = nil
        stage = .writing(action)
        guard action.signs else { return }
        readSigning(of: memo)
    }

    private func readSigning(of memo: Memo) {
        signing = .loading
        asked = Task {
            let answer = try? await service.signature(for: memo.id)
            // A slow answer for a memo that was left meanwhile must not stand on another one.
            if self.memo?.id == memo.id { signing = answer.map(Signing.ready) ?? .failed }
        }
    }

    /// What reading the memo again says about a decision that got no answer: whether it is still open, or has arrived.
    func learned(about memo: Memo) async {
        guard !sending, !memo.offline else { return }
        let kept = await service.unconfirmed(on: memo)
        guard !sending else { return }
        if let kept {
            unconfirmed[memo.id] = kept
        } else if let mine = unconfirmed[memo.id], !memo.actions.contains(mine.action) || memo.task != mine.task {
            unconfirmed[memo.id] = nil
            if case let .unsent(decision) = stage, decision.memo == memo.id { stage = .idle }
        }
    }

    /// The person may not open the memo any more, so nothing on it can be sent again.
    func drop(_ memo: String) {
        guard !sending else { return }
        unconfirmed[memo] = nil
        if case let .unsent(decision) = stage, decision.memo == memo { stage = .idle }
    }

    /// Withdraw and Resubmit have nothing to write; the system's question comes before this.
    func submitAtOnce(_ action: Action, on memo: Memo) async {
        guard free(memo), receipt == nil else { return }
        self.memo = memo
        await confirmAndSend(action, on: memo, remark: "", people: [])
    }

    /// Whether a decision on this memo may begin: none is on its way, and none is waiting to be sent again.
    private func free(_ memo: Memo) -> Bool {
        !sending && unconfirmed[memo.id] == nil
    }

    /// Leaves the sheet. Not while a decision is on its way, and not once the sheet has closed by itself: the system
    /// reports that as well, and it must not take a refusal or a receipt off the screen.
    func cancel() {
        guard !sending, asking else { return }
        problem = nil
        stage = .idle
    }

    /// The next memo, which comes a moment after the receipt.
    func offer(_ next: MemoRow?, after memo: String) {
        guard case var .done(receipt) = stage, self.memo?.id == memo else { return }
        receipt.next = next
        stage = .done(receipt)
    }

    func finish() {
        stage = .idle
        kept = nil
        problem = nil
    }

    /// Signed out: nothing of the person's stays.
    func forget() {
        finish()
        unconfirmed = [:]
        memo = nil
        codeProblem = nil
    }

    static func ready(_ action: Action, remark: String, people: [String]) -> Bool {
        let named = action.people.map { $0.contains(people.count) } ?? true
        return named && (!action.needsRemark || !remark.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
    }

    func submit(_ action: Action, remark: String = "", people: [String] = []) async {
        // Only from the open sheet: a second press that comes after the first was sent is not a second decision.
        guard let memo, !sending, stage == .writing(action), Self.ready(action, remark: remark, people: people) else { return }
        await confirmAndSend(action, on: memo, remark: remark, people: people)
    }

    private func confirmAndSend(_ action: Action, on memo: Memo, remark: String, people: [String]) async {
        sending = true
        defer { sending = false }
        problem = nil
        var signature: String?
        if action.signs {
            await asked?.value
            guard case let .ready(preview) = signing else {
                // It did not load the first time. The person sees it before anything is signed: this press only asks again.
                readSigning(of: memo)
                await asked?.value
                return
            }
            guard !preview.missing else { return }
            signature = preview.id
        }
        await send(Decision(
            key: UUID().uuidString.lowercased(),
            memo: memo.id,
            action: action,
            remark: remark.trimmingCharacters(in: .whitespacesAndNewlines),
            people: people,
            task: memo.task,
            signature: signature,
            seen: memo.notes.map(\.on).max()
        ))
    }

    func submit(code: String) async {
        guard case let .code(decision) = stage, !sending else { return }
        sending = true
        defer { sending = false }
        codeProblem = nil
        do {
            try await service.confirm(code: code)
        } catch {
            // Only the code was on its way: the sheet stays.
            return failed(decision, error)
        }
        await send(decision, confirmed: true)
    }

    /// Sends the same decision again, with the same key.
    func retry(on memo: Memo) async {
        guard let decision = unconfirmed[memo.id], !sending else { return }
        self.memo = memo
        sending = true
        defer { sending = false }
        await send(decision)
    }

    private func send(_ decision: Decision, confirmed: Bool = false) async {
        biometrics.reason = decision.action.confirmReason(memo?.number ?? "")
        do {
            let receipt = try await service.send(decision, confirmed: confirmed)
            unconfirmed[decision.memo] = nil
            stage = .done(receipt)
            kept = nil
            onReceipt(decision.memo)
        } catch {
            failed(decision, error)
        }
    }

    private func failed(_ decision: Decision, _ error: ServiceError) {
        switch error {
        case .cancelled: break // The sheet stays, or the decision goes on waiting to be sent again.
        case .needsCode:
            codeProblem = nil
            stage = .code(decision)
        case .signedOut:
            forget()
            onSignedOut()
        case let .refused(refusal):
            unconfirmed[decision.memo] = nil
            kept = decision
            stage = .refused(refusal, decision)
            onRefused(decision.memo)
        case .notConfirmed:
            // It may have arrived: the core keeps such a decision, also when a code is asked for next.
            var waiting = decision
            waiting.unconfirmed = true
            unconfirmed[decision.memo] = waiting
            stage = .unsent(waiting)
        default:
            // It never left the device. What the person was looking at stays, and says why.
            if case .code = stage {
                codeProblem = error
            } else if let waiting = unconfirmed[decision.memo] {
                stage = .unsent(waiting)
            } else {
                problem = error
            }
        }
    }
}
