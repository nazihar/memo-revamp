import SwiftUI

/// A memo's page on a phone.
struct MemoView: View {
    @Environment(AppModel.self) private var app
    let id: String

    var body: some View {
        ScrollView {
            if let memo = app.memos[id] {
                VStack(alignment: .leading, spacing: 14) {
                    FlowBanner(memo: memo.id)
                    MemoHeading(memo: memo)
                    MemoBanners(memo: memo)
                    Box {
                        if memo.document != nil {
                            NavigationLink(value: Route.document(id)) {
                                BoxRow(
                                    icon: "doc.text",
                                    title: Text("Read the document"),
                                    detail: memo.pages.map { Text("\($0) pages · version \(memo.version)") } ?? Text("version \(memo.version)")
                                ) { Arrow() }
                            }
                        }
                        if memo.hasRecord {
                            NavigationLink(value: Route.record(id)) {
                                BoxRow(icon: "archivebox", title: Text("Final record"), detail: Text("The signed copy, with the note sheet")) { Arrow() }
                            }
                        }
                        NavigationLink(value: Route.attachments(id)) {
                            BoxRow(icon: "paperclip", title: Text("Attachments"), detail: Text("\(memo.attachments.count + memo.hiddenAttachments) files")) { Arrow() }
                        }
                        NavigationLink(value: Route.notes(id)) {
                            BoxRow(icon: "text.bubble", title: Text("Note sheet"), detail: Text("\(memo.remarks) remarks")) { Arrow() }
                        }
                    }
                    .buttonStyle(.plain)
                    if !memo.steps.isEmpty {
                        Text("Who approves").font(.headline).accessibilityAddTraits(.isHeader)
                        StepsBox(steps: memo.steps)
                    }
                    if let remark = memo.latestRemark {
                        Banner(icon: "arrowshape.turn.up.backward", text: Text("\(remark.by): “\(remark.text)”"))
                    }
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 14)
            } else if app.memoGone == id {
                MemoGone(id: id)
            } else if app.memoFailed == id {
                CouldNotLoad(title: "This memo could not be loaded") { await app.load(memo: id) }
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { ActionBar(id: id) }
        .navigationTitle(Text(verbatim: app.memos[id]?.number ?? ""))
        .task { await app.load(memo: id) }
    }
}

/// The person may not read it any more, or it is not there. What was sent, or not, is still said above.
struct MemoGone: View {
    let id: String

    var body: some View {
        VStack(spacing: 14) {
            FlowBanner(memo: id)
            Message(icon: "lock", title: "You can no longer open this memo", text: "It may have been given to someone else.")
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 14)
    }
}

struct MemoHeading: View {
    let memo: Memo

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 8) {
                switch memo.state {
                case let .inReview(due):
                    Badge(text: "In review", tone: .info)
                    if let due { quiet(due.words) }
                case let .returned(back):
                    Badge(text: "Returned", icon: "arrow.uturn.backward", tone: .warn)
                    if let back { quiet("\(back.on.day())") }
                case .draft:
                    Badge(text: "Draft")
                case let .ended(outcome, on):
                    Badge(text: outcome.words, icon: outcome.icon, tone: outcome.tone)
                    if let on { quiet("\(on.dayAndTime())") }
                }
            }
            Text(verbatim: memo.subject).pageHeading()
            if case .returned = memo.state {} else {
                (memo.unit.isEmpty ? Text("From \(memo.author)") : Text("From \(memo.author), \(memo.unit)")).foregroundStyle(Palette.quiet)
            }
        }
    }

    private func quiet(_ text: LocalizedStringResource) -> some View {
        Text(text).font(.subheadline).foregroundStyle(Palette.quiet)
    }
}

/// What the person is asked, or who sent their own memo back and why.
struct MemoBanners: View {
    let memo: Memo

    var body: some View {
        if let saved = memo.savedAt {
            let when = saved.dayAndTime(inSentence: true)
            Banner(icon: "wifi.slash", text: Device.isTablet
                ? Text("\(Text("No connection.").bold()) This is the copy saved on this tablet, read \(when).")
                : Text("\(Text("No connection.").bold()) This is the copy saved on this phone, read \(when)."))
        }
        if let question = memo.question {
            Banner(icon: "questionmark.bubble", text: memo.actions.contains(.answer)
                ? Text("\(Text("\(question.by) asks you:").bold()) “\(question.text)”")
                : Text("\(Text("\(question.by) asks for your opinion:").bold()) “\(question.text)”"))
        }
        if case let .returned(back) = memo.state {
            if let back { Banner(icon: "arrowshape.turn.up.backward", text: Text("\(Text("\(back.by):").bold()) “\(back.remark)”"), tone: .warn) }
            if memo.actions.contains(.resubmit) { web }
        }
    }

    private var web: some View {
        Banner(icon: "globe", text: Text("To change the document or attachments, open this memo on the web."))
    }
}

/// A decision that did not go through: not confirmed yet, or not accepted.
struct FlowBanner: View {
    @Environment(AppModel.self) private var app
    let memo: String

    var body: some View {
        if let decision = app.flow.unsent(for: memo) {
            VStack(spacing: 13) {
                Banner(
                    icon: "wifi.slash",
                    text: decision.remark.isEmpty
                        ? Text("\(Text("Not sent yet.").bold()) \(Text(decision.action.unsentWords))")
                        : Text("\(Text("Not sent yet.").bold()) \(Text(decision.action.unsentWords)) \(Text("Your remark is kept."))"),
                    tone: .warn
                )
                Button("Try again") { Task { if let page = app.memos[memo] { await app.flow.retry(on: page) } } }
                    .buttonStyle(.big(.primary))
                    .disabled(app.flow.sending)
            }
        }
        switch app.flow.refusal(for: memo) {
        case .changed:
            Banner(
                icon: "arrow.clockwise",
                text: app.flow.kept?.remark.isEmpty == false
                    ? Text("\(Text("This memo changed, so nothing was sent.").bold()) You are now looking at the latest version. Your remark is kept.")
                    : Text("\(Text("This memo changed, so nothing was sent.").bold()) You are now looking at the latest version."),
                tone: .warn
            )
        case let .notYours(taken):
            let nothing = Text(Device.isTablet ? "Nothing was sent from this tablet." : "Nothing was sent from this phone.")
            let gone = Text("This is no longer waiting for you.").bold()
            Banner(icon: "person.2", text: taken.map { Text("\(gone) \(Text(done($0))) \(nothing)") } ?? Text("\(gone) \(nothing)"))
        case .beingEdited: Banner(icon: "pencil", text: Text("Someone is changing the document right now. Try again when they are done."), tone: .warn)
        case .signatureChanged: Banner(icon: "signature", text: Text("Your signature changed. Check what goes on the memo, then try again."), tone: .warn)
        case .signatureNeeded: SignatureBanner()
        case let .said(sentence):
            Banner(icon: "exclamationmark.triangle", text: Text("\(Text("Nothing was sent.").bold()) \(sentence)"), tone: .warn)
        case nil: EmptyView()
        }
        // Withdraw and Resubmit have no sheet to say it on.
        if app.flow.stage == .idle, app.flow.memo?.id == memo, let problem = app.flow.problem {
            Banner(icon: "exclamationmark.triangle", text: Text(problem.words), tone: .warn)
        }
        if app.notShared == memo { Banner(icon: "exclamationmark.triangle", text: Text("That did not work. Try again."), tone: .warn) }
    }

    private func done(_ taken: Refusal.Taken) -> LocalizedStringResource {
        let by = taken.by
        let when = Calendar.current.isDateInToday(taken.on) ? String(localized: "at \(taken.on.time)") : taken.on.dayAndTime(inSentence: true)
        return switch taken.what {
        case .approved: "\(by) approved it \(when)."
        case .recommended: "\(by) recommended it \(when)."
        case .returned: "\(by) returned it \(when)."
        case .rejected: "\(by) rejected it \(when)."
        default: "\(by) withdrew it \(when)."
        }
    }
}

struct StepsBox: View {
    let steps: [Step]

    var body: some View {
        Box {
            ForEach(steps) { step in
                switch step.state {
                case let .recommended(on): row(step, "checkmark.circle", "Recommended \(on.dayAndTime(inSentence: true))")
                case let .approved(on): row(step, "checkmark.circle", "Approved \(on.dayAndTime(inSentence: true))")
                case let .returned(on): row(step, "arrow.uturn.backward", "Returned it \(on.dayAndTime(inSentence: true))")
                case let .rejected(on): row(step, "xmark.circle", "Rejected \(on.dayAndTime(inSentence: true))")
                case .done: row(step, "checkmark.circle", "Done")
                case .notReached: row(step, "minus.circle", "Not reached")
                case let .yourTurn(n, of): row(step, "smallcircle.filled.circle", "Your turn · step \(n) of \(of)", you: true)
                case let .theirTurn(n, of): row(step, "smallcircle.filled.circle", "Has it now · step \(n) of \(of)")
                case .next: row(step, "clock", "Next")
                case .later: row(step, "clock", "Later")
                }
            }
        }
    }

    private func row(_ step: Step, _ icon: String, _ detail: LocalizedStringResource, you: Bool = false) -> some View {
        BoxRow(icon: icon, title: you ? Text("You") : Text(verbatim: step.name), detail: Text(detail))
            .accessibilityElement(children: .combine)
    }
}

/// The decision buttons. Nothing here while a decision is unconfirmed: it must be sent again, not made again.
struct ActionBar: View {
    @Environment(AppModel.self) private var app
    let id: String

    var body: some View {
        if let memo = app.memos[id], !memo.actions.isEmpty, app.flow.unsent(for: id) == nil {
            BottomBar { ActionButtons(memo: memo) }
        }
    }
}

struct ActionButtons: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dynamicTypeSize) private var size
    let memo: Memo
    var wide = true
    @State private var asking: Action?

    var body: some View {
        Group {
            ForEach(memo.actions.filter(\.hasButton), id: \.self) { action in
                Button { press(action) } label: {
                    Group {
                        if action.advances { Label(title: { Text(action.words) }, icon: { Image(systemName: action.icon) }) } else { Text(action.words) }
                    }
                    .fixedSize(horizontal: !size.isAccessibilitySize, vertical: false) // One line beside its neighbour.
                }
                .buttonStyle(.big(action.advances ? .approve : [.resubmit, .opinion, .answer].contains(action) ? .primary : .plain, wide: wide))
            }
            if memo.hasMore {
                Button { app.flow.choose(on: memo) } label: { Image(systemName: "ellipsis").frame(minWidth: 22) }
                    .buttonStyle(.big(.plain, wide: false))
                    .accessibilityLabel(Text("More decisions"))
            }
        }
        .disabled(memo.offline || app.flow.sending)
        .confirmationDialog(
            Text(asking?.title(memo) ?? ""),
            isPresented: Binding(get: { asking != nil }, set: { if !$0 { asking = nil } }),
            titleVisibility: .visible,
            presenting: asking
        ) { action in
            Button(role: action == .withdraw ? .destructive : nil) { Task { await app.flow.submitAtOnce(action, on: memo) } } label: { Text(action.words) }
            Button("Cancel", role: .cancel) {}
        } message: { action in
            Text(action.lead(memo))
        }
    }

    private func press(_ action: Action) {
        // The system's own question is enough for these two; there is nothing to write.
        if action == .withdraw || action == .resubmit { asking = action } else { app.flow.start(action, on: memo) }
    }
}
