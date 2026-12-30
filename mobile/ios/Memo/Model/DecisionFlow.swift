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
    private(set) var wrongCode = false
    private(set) var memo: Memo?
    /// Decisions the server has not confirmed, by memo. Each stays until it is confirmed or refused, also while another
    /// memo is being decided, because sending it again must carry the same key.
    private var unconfirmed: [String: Unconfirmed] = [:]

    private struct Unconfirmed {
        let decision: Decision
        /// The person has not been checked yet: the code could not reach the server.
        let needsCode: Bool
    }

    private let service: MemoService
    private let biometrics: Biometrics
    var onSignedOut: () -> Void = {}
    var onReceipt: () -> Void = {}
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
        unconfirmed[memo]?.decision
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
        stage = .choosing
    }

    func start(_ action: Action, on memo: Memo) {
        guard free(memo) else { return }
        self.memo = memo
        wrongCode = false
        stage = .writing(action)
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
        stage = .idle
    }

    func finish() {
        stage = .idle
        kept = nil
    }

    /// Signed out: nothing of the person's stays.
    func forget() {
        finish()
        unconfirmed = [:]
        memo = nil
        wrongCode = false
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
        let decision = Decision(
            key: UUID(),
            memo: memo.id,
            action: action,
            remark: remark.trimmingCharacters(in: .whitespacesAndNewlines),
            people: people
        )
        sending = true
        defer { sending = false }
        guard action.advances, memo.confirms else { return await send(decision) }
        switch await biometrics.confirm(reason: action.confirmReason(memo.number)) {
        case .confirmed: await send(decision)
        case .cancelled: break
        case .useCode: stage = .code(decision)
        }
    }

    func submit(code: String) async {
        guard case let .code(decision) = stage, !sending else { return }
        sending = true
        defer { sending = false }
        wrongCode = false
        do {
            try await service.confirm(code: code)
        } catch .wrongCode {
            wrongCode = true
            return
        } catch {
            return failed(decision, error, needsCode: true)
        }
        await send(decision)
    }

    /// Sends the same decision again, with the same key.
    func retry(on memo: String) async {
        guard let waiting = unconfirmed[memo], !sending else { return }
        let decision = waiting.decision
        if waiting.needsCode {
            unconfirmed[memo] = nil
            stage = .code(decision)
            return
        }
        sending = true
        defer { sending = false }
        await send(decision)
    }

    private func send(_ decision: Decision) async {
        do {
            let receipt = try await service.send(decision)
            unconfirmed[decision.memo] = nil
            stage = .done(receipt)
            kept = nil
            onReceipt()
        } catch {
            failed(decision, error)
        }
    }

    private func failed(_ decision: Decision, _ error: ServiceError, needsCode: Bool = false) {
        switch error {
        case .signedOut:
            forget()
            onSignedOut()
        case let .refused(refusal):
            unconfirmed[decision.memo] = nil
            kept = decision
            stage = .refused(refusal, decision)
            onRefused(decision.memo)
        default:
            unconfirmed[decision.memo] = Unconfirmed(decision: decision, needsCode: needsCode)
            stage = .unsent(decision)
        }
    }
}
