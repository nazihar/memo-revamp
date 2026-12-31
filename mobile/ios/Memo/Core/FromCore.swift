import Foundation
@preconcurrency import MemoCore

// The core's answers in the shape the screens show.

extension KotlinInstant {
    var date: Date { Date(timeIntervalSince1970: Double(toEpochMilliseconds()) / 1000) }

    static func of(_ date: Date) -> KotlinInstant {
        KotlinInstant.companion.fromEpochMilliseconds(epochMilliseconds: Int64(date.timeIntervalSince1970 * 1000))
    }
}

extension Due {
    init(_ at: KotlinInstant, now: Date = .now) {
        let due = DueKt.dueOf(at: at, now: .of(now))
        self = switch due.words {
        case .overdueToday: .overdueSince(at.date)
        case .overdueDays: .overdue(days: Int(due.days))
        case .today: .today(at.date)
        case .tomorrow: .tomorrow
        case .inDays: .inDays(Int(due.days))
        case .onDate: .on(at.date)
        }
    }
}

extension Outcome {
    init?(_ status: MemoStatus) {
        switch status {
        case .approved: self = .approved
        case .rejected: self = .rejected
        case .withdrawn: self = .withdrawn
        case .cancelled: self = .cancelled
        case .closed: self = .closed
        case .discarded: self = .discarded
        case .draft, .inReview, .returned, .other: return nil
        }
    }
}

extension MemoList {
    init(_ waiting: WaitingList) {
        let offline = waiting.savedAt != nil
        rows = waiting.rows.map { MemoRow($0, saved: offline ? SavedCopy(waiting.saved[$0.memoId]) : nil) }
        // Without a connection, what can be read comes first.
        if offline { rows = rows.filter { $0.saved != .notOpened } + rows.filter { $0.saved == .notOpened } }
        waitingCount = Int(waiting.total)
        self.offline = offline
    }

    init(_ page: MemoRows) {
        rows = page.rows.map { MemoRow($0) }
        next = page.next
    }
}

extension SavedCopy {
    init(_ parts: SavedParts?) {
        self = parts.map { .saved(document: $0.document, files: Int($0.files)) } ?? .notOpened
    }
}

extension MemoRow {
    init(_ row: WaitingRow, saved: SavedCopy? = nil) {
        let due = row.dueAt.map { Due($0) }
        let line: Line = switch row.action {
        case _ where row.blocked: .blocked
        case .approve: .task(.approve, due: due)
        case .recommend: .task(.recommend, due: due)
        case .giveOpinion: .task(.opinion, due: due)
        case .answer: .task(.answer, due: due)
        case .changeAndResubmit: .sentBack(by: row.from ?? "", remark: row.remark ?? "", on: row.at.date)
        case .other: .task(.other, due: due)
        }
        self.init(
            id: row.memoId,
            number: row.reference ?? "",
            subject: row.subject ?? String(localized: "Restricted memo"),
            author: row.from ?? "",
            line: line,
            saved: saved,
            canOpen: row.canOpen
        )
    }

    init(_ row: MemoCore.MemoRow, now: Date = .now) {
        let holders = row.withForum ?? row.with.formatted(.list(type: .and))
        let days = Int(DueKt.daysBetween(from: row.since, to: .of(now)))
        let line: Line = if let outcome = Outcome(row.status) {
            .ended(outcome, on: row.since.date)
        } else if row.status == .returned {
            .returned(to: row.author ?? holders)
        } else if holders.isEmpty {
            .moving
        } else {
            .with(holders, days: row.withForum == nil && days > 0 ? days : nil)
        }
        self.init(id: row.memoId, number: row.reference ?? "", subject: row.subject, author: row.mine ? nil : row.author ?? "", line: line)
    }
}

extension Memo {
    init(_ page: MemoPage) {
        let memo = page.memo
        let entries = page.sheet.flatMap(\.entries)
        let state: State = if let outcome = Outcome(memo.status) {
            .ended(outcome, on: memo.endedAt?.date)
        } else if memo.status == .returned {
            .returned(entries.first { $0.kind == .return }.map { .init(by: $0.by.name, remark: $0.remark ?? "", on: $0.at.date) })
        } else if memo.status == .draft {
            .draft
        } else {
            .inReview(due: memo.dueAt.map { Due($0) })
        }
        self.init(
            id: memo.id,
            number: memo.reference ?? String(localized: "Unnumbered"),
            subject: memo.subject,
            state: state,
            author: memo.initiator?.name ?? "",
            unit: memo.originUnit?.name ?? "",
            pages: page.documentPages?.intValue,
            version: Int(memo.document?.number ?? 1),
            document: memo.document.map { FileVersion(file: $0.fileId, version: $0.versionId) },
            task: memo.myTask?.id,
            savedAt: page.savedAt?.date
        )
        attachments = page.attachments.filter { !$0.restricted }.map { Attachment($0) }
        hiddenAttachments = page.attachments.count(where: \.restricted)
        notes = page.sheet.flatMap { round in round.entries.enumerated().map { Note($1, round: Int(round.round), place: $0) } }
        remarks = notes.count { $0.text != nil }
        steps = Step.all(memo.progress, me: page.me)
        next = memo.progress.first { $0.state == .upcoming }?.holder
        if case .returned = state {} else if let remark = page.latestRemark() {
            latestRemark = .init(by: remark.by.name, text: remark.remark ?? "")
        }
        question = page.asked.map { .init(by: $0.by.name, text: $0.text) }
        let choices = Set(memo.choices.map(Action.init))
        actions = Action.order.filter(choices.contains)
        if let mine = memo.myTask, mine.shared {
            sharing = mine.claimedBy == nil ? .canClaim : actions.isEmpty ? nil : .canRelease
        }
        hasRecord = memo.rendition == .ready
        earlier = memo.sendBackTargets.map { Person(id: $0.stepId, name: $0.holder.name, title: $0.name ?? "") }
    }
}

extension Attachment {
    init(_ file: MemoCore.Attachment) {
        self.init(
            id: file.id,
            name: file.title ?? "",
            kind: Kind(file.mediaType ?? ""),
            bytes: file.sizeBytes?.int64Value ?? 0,
            version: file.fileId.flatMap { id in file.versionId.map { FileVersion(file: id, version: $0) } }
        )
    }
}

extension Attachment.Kind {
    init(_ mediaType: String) {
        self = switch mediaType.lowercased() {
        case "application/pdf": .pdf
        case let type where type.hasPrefix("image/"): .picture
        case let type where type.contains("word") || type.contains("opendocument.text"): .word
        case let type where type.contains("excel") || type.contains("spreadsheet") || type == "text/csv": .excel
        default: .other
        }
    }
}

extension Note {
    init(_ entry: SheetEntry, round: Int, place: Int) {
        let remark = entry.remark?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        self.init(
            id: "\(round).\(place)",
            round: round,
            by: entry.by.name,
            what: What(entry.kind),
            on: entry.at.date,
            text: remark.isEmpty ? nil : remark,
            to: entry.to.isEmpty ? nil : entry.to.map(\.name).formatted(.list(type: .and)),
            actingFor: entry.actingFor?.name,
            corrected: entry.corrected,
            correction: entry.correction,
            reason: entry.reason
        )
    }
}

extension Note.What {
    init(_ kind: ActionKind) {
        self = switch kind {
        case .submit: .submitted
        case .resubmit: .sentAgain
        case .approve: .approved
        case .recommend: .recommended
        case .return: .returned
        case .reject: .rejected
        case .withdraw: .withdrew
        case .sendBack: .sentBack
        case .forward: .forwarded
        case .delegate: .delegated
        case .ask: .asked
        case .answer: .answered
        case .refer: .askedOpinions
        case .opinion: .opinion
        case .recuse: .declaredInterest
        case .recall: .recalled
        case .forumDecided: .committeeDecided
        case .note, .other: .note
        }
    }
}

extension MemoCore.Step {
    /// Who has the step, will have it, or decided it.
    var holder: String {
        let names = who.map(\.name).formatted(.list(type: .and))
        return forum?.name ?? (names.isEmpty ? title : names)
    }
}

extension Step {
    static func all(_ steps: [MemoCore.Step], me: String) -> [Step] {
        let next = steps.first { $0.state == .upcoming }?.ordinal
        return steps.map { step in
            let state: State = switch step.state {
            case .done, .returned, .rejected: ended(step)
            case .current: step.who.contains { $0.id == me } ? .yourTurn(step: Int(step.ordinal), of: Int(step.of)) : .theirTurn(step: Int(step.ordinal), of: Int(step.of))
            case .upcoming: step.ordinal == next ? .next : .later
            case .stopped, .notReached: .notReached
            case .planned, .other: .later
            }
            return Step(id: "\(step.ordinal)", name: step.actedBy?.name ?? step.holder, state: state)
        }
    }

    private static func ended(_ step: MemoCore.Step) -> State {
        guard let on = step.actedAt?.date else { return .done }
        return switch (step.state, step.outcome) {
        case (.returned, _), (_, .returned): .returned(on)
        case (.rejected, _), (_, .rejected): .rejected(on)
        case (_, .approved): .approved(on)
        case (_, .recommended): .recommended(on)
        default: .done
        }
    }
}

extension Refusal.Taken {
    /// Who acted while the person was deciding, for "Kamal Hossain approved it at 9:38". Nobody when it left them in
    /// another way: what was on the note sheet before is not why.
    init?(_ page: MemoPage, after seen: Date?) {
        let entry = page.sheet.first?.entries.first { [.approve, .recommend, .return, .reject, .withdraw].contains($0.kind) }
        guard let entry, let seen, entry.at.date > seen, entry.by.id != page.me else { return nil }
        self.init(by: entry.by.name, what: .init(entry.kind), on: entry.at.date)
    }
}

extension Action {
    init(_ kind: DecisionKind) {
        self = switch kind {
        case .approve: .approve
        case .recommend: .recommend
        case .opinion: .opinion
        case .answer: .answer
        case .return: .return
        case .reject: .reject
        case .sendBack: .sendBack
        case .ask: .ask
        case .refer: .askOpinions
        case .forward: .forward
        case .delegate: .delegate
        case .recuse: .declareInterest
        case .withdraw: .withdraw
        case .resubmit: .resubmit
        }
    }

    var forCore: DecisionKind {
        switch self {
        case .approve: .approve
        case .recommend: .recommend
        case .opinion: .opinion
        case .answer: .answer
        case .return: .return
        case .reject: .reject
        case .sendBack: .sendBack
        case .ask: .ask
        case .askOpinions: .refer
        case .forward: .forward
        case .delegate: .delegate
        case .declareInterest: .recuse
        case .withdraw: .withdraw
        case .resubmit: .resubmit
        }
    }
}

extension Decision {
    init(_ kept: MemoCore.Decision) {
        self.init(
            key: kept.key,
            memo: kept.memoId,
            action: Action(kept.kind),
            remark: kept.remark,
            people: kept.stepId.map { [$0] } ?? kept.to,
            task: kept.taskId,
            signature: kept.signatureId,
            unconfirmed: kept.unconfirmed
        )
    }

    /// Nothing when the memo no longer gives the person a task to decide on.
    var forCore: MemoCore.Decision? {
        let kind = action.forCore
        if kind.place != .author, task == nil { return nil }
        return MemoCore.Decision(
            memoId: memo,
            taskId: kind.place == .author ? nil : task,
            kind: kind,
            remark: remark,
            to: action == .sendBack ? [] : people,
            stepId: action == .sendBack ? people.first : nil,
            signatureId: signature,
            key: key,
            unconfirmed: unconfirmed
        )
    }
}

extension Receipt {
    init(_ decision: Decision, _ memo: MemoCore.Memo) {
        let ended = Outcome(memo.status) != nil
        let mine = memo.myTask != nil
        let holders = memo.withForum ?? memo.holders.map(\.name).formatted(.list(type: .and))
        // After a question or a request for opinions the person holds it still.
        let nowWith = ended || mine || holders.isEmpty ? nil : holders
        self.init(action: decision.action, number: memo.reference ?? "", nowWith: nowWith, ended: ended)
    }
}
