import SwiftUI

/// A sheet as tall as its content.
struct FittingSheet<Content: View>: View {
    let busy: Bool
    @ViewBuilder let content: Content
    @State private var height: CGFloat = 420

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) { content }
                .padding(.horizontal, 20)
                .padding(.top, 28)
                .padding(.bottom, 16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { if $0 > 100 { height = $0 } }
        }
        .scrollBounceBehavior(.basedOnSize)
        .foregroundStyle(Palette.text)
        .presentationDetents([.height(height)])
        .presentationDragIndicator(.visible)
        .presentationBackground(Palette.page)
        .interactiveDismissDisabled(busy)
    }
}

/// The sheet over a memo: the list under ⋯, the page to write on, or the six-digit code.
struct DecisionSheet: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        FittingSheet(busy: app.flow.sending) {
            if let memo = app.flow.memo {
                switch app.flow.stage {
                case .choosing: MoreActions(memo: memo)
                case let .writing(action): WriteDecision(memo: memo, action: action)
                case let .code(decision):
                    CodeEntry(
                        title: decision.action.words,
                        icon: decision.action.icon,
                        sending: app.flow.sending,
                        problem: app.flow.codeProblem,
                        send: { await app.flow.submit(code: $0) },
                        cancel: { app.flow.cancel() }
                    )
                case .idle, .unsent, .refused, .done: EmptyView()
                }
            }
        }
    }
}

private struct MoreActions: View {
    @Environment(AppModel.self) private var app
    let memo: Memo

    var body: some View {
        VStack(spacing: 0) {
            ForEach(memo.actions.filter { !$0.hasButton }, id: \.self) { action in
                Button { app.flow.start(action, on: memo) } label: {
                    BoxRow(icon: action.icon, title: Text(action.words), detail: action.hint.map { Text($0) })
                }
                .buttonStyle(.plain)
                .foregroundStyle(action == .reject ? Palette.Tone.danger.text : Palette.text)
                Divider().overlay(Palette.border)
            }
            if let sharing = memo.sharing {
                Button { Task { await app.share(memo) } } label: {
                    sharing == .canClaim
                        ? BoxRow(icon: "person.crop.circle.badge.checkmark", title: Text("Claim"), detail: Text("Others can act on this too"))
                        : BoxRow(icon: "person.2", title: Text("Release"), detail: Text("Let others take it"))
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, -14)
    }
}

private struct WriteDecision: View {
    @Environment(AppModel.self) private var app
    let memo: Memo
    let action: Action
    @State private var remark = ""
    @State private var chosen: [Person] = []
    @FocusState private var writing: Bool

    var body: some View {
        if action.signs, signature?.missing == true { SignatureMissing(memo: memo, action: action) } else { form }
    }

    private var signature: SignaturePreview? {
        if case let .ready(signature) = app.flow.signing { signature } else { nil }
    }

    /// The person sees what goes on the memo before they can send it. When it did not load, the button asks for it again.
    private var waiting: Bool { action.signs && app.flow.signing == .loading }

    @ViewBuilder private var form: some View {
        Text(action.title(memo)).pageHeading().onAppear { remark = app.flow.keptRemark(for: action, on: memo) }
        Text(action.lead(memo)).foregroundStyle(Palette.quiet)
        if action == .sendBack {
            ChooseStep(earlier: memo.earlier, chosen: $chosen)
        } else if let limit = action.people {
            ChoosePeople(limit: limit.upperBound, chosen: $chosen)
        }
        Labelled(label: action.remarkLabel) {
            TextField(text: $remark, prompt: Text(action.placeholder), axis: .vertical) { Text(action.remarkLabel) }
                .lineLimit(action.advances ? 2 ... 6 : 4 ... 8)
                .accessibilityLabel(Text(action.remarkLabel)) // A field with several lines and a prompt drops its own.
                .focused($writing)
                .modifier(FieldFrame(focused: writing))
        }
        if action.signs, let signature { SignatureBox(signature: signature) }
        if action.signs, app.flow.signing == .failed {
            Text("What goes on the memo could not be loaded. Check your connection and try again.")
                .font(.subheadline)
                .foregroundStyle(Palette.Tone.danger.text)
        }
        if let problem = app.flow.problem {
            Text(problem.words).font(.subheadline).foregroundStyle(Palette.Tone.danger.text)
        }
        Button { Task { await app.flow.submit(action, remark: remark, people: chosen.map(\.id)) } } label: { pressLabel }
            .buttonStyle(.big(kind))
            .disabled(app.flow.sending || waiting || !DecisionFlow.ready(action, remark: remark, people: chosen.map(\.id)))
        Button("Cancel") { app.flow.cancel() }
            .buttonStyle(.big(.plain))
            .disabled(app.flow.sending)
    }

    private var confirming: Biometrics.Kind { action.advances ? app.biometrics.inUse : .none }

    @ViewBuilder private var pressLabel: some View {
        if app.flow.sending {
            ProgressView().tint(action.advances ? .white : nil).accessibilityLabel(Text("Sending"))
        } else {
            Label {
                Text(action.press(with: confirming))
            } icon: {
                switch confirming {
                case .face: Image(systemName: "faceid")
                case .touch: Image(systemName: "touchid")
                case .none: if action.advances || action == .return { Image(systemName: action.icon) }
                }
            }
        }
    }

    private var kind: BigButton.Kind {
        switch action {
        case .approve, .recommend: .approve
        case .return, .sendBack: .warn
        case .reject: .danger
        default: .primary
        }
    }
}

/// The person sees their signature before it goes on the memo. It is always on white, as it will be on paper.
private struct SignatureBox: View {
    let signature: SignaturePreview

    var body: some View {
        Labelled(label: "What goes on the memo") {
            VStack(alignment: .leading, spacing: 2) {
                if let image = signature.picture.flatMap(UIImage.init(data:)) {
                    Image(uiImage: image).resizable().scaledToFit().frame(height: 62).accessibilityLabel(Text("Your signature"))
                }
                (signature.title.isEmpty ? Text(verbatim: signature.name).bold() : Text("\(Text(verbatim: signature.name).bold()), \(signature.title)")).font(.subheadline)
                if let other = signature.actingFor { Text("Acting for \(other)").font(.subheadline) }
            }
            .foregroundStyle(.black)
            .padding(.horizontal, 14)
            .padding(.vertical, 9)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(.white, in: .rect(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.border))
        }
    }
}

struct SignatureBanner: View {
    var body: some View {
        Banner(
            icon: "signature",
            text: Text("\(Text("This memo needs your signature.").bold()) Add it once on the web, under Your signature, then approve here."),
            tone: .warn
        )
    }
}

/// The memo type asks for a signature and the person has none.
private struct SignatureMissing: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    let memo: Memo
    let action: Action

    var body: some View {
        Text(action.title(memo)).pageHeading()
        SignatureBanner()
        Button { app.webAddress.map { openURL($0) } } label: { Label("Open on the web", systemImage: "globe") }.buttonStyle(.big(.primary))
        Button("Cancel") { app.flow.cancel() }.buttonStyle(.big(.plain))
    }
}

/// One of the earlier steps of this round.
private struct ChooseStep: View {
    let earlier: [Person]
    @Binding var chosen: [Person]

    var body: some View {
        Box {
            ForEach(earlier) { person in
                Button { chosen = [person] } label: {
                    BoxRow(
                        icon: chosen == [person] ? "largecircle.fill.circle" : "circle",
                        title: Text(verbatim: person.name),
                        detail: Text(verbatim: person.title)
                    )
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(chosen == [person] ? .isSelected : [])
            }
        }
    }
}

private struct ChoosePeople: View {
    @Environment(AppModel.self) private var app
    let limit: Int
    @Binding var chosen: [Person]
    @State private var words = ""
    @State private var found: [Person] = []
    @FocusState private var typing: Bool

    private var shown: [Person] { found.filter { !chosen.contains($0) } }

    var body: some View {
        Labelled(label: "To") {
            if !chosen.isEmpty {
                Box {
                    ForEach(chosen) { person in
                        Button { chosen.removeAll { $0 == person } } label: {
                            PersonRow(person: person) { Image(systemName: "xmark").foregroundStyle(Palette.quiet) }
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(Text("Remove \(person.name)"))
                    }
                }
            }
            if chosen.count < limit {
                TextField(text: $words, prompt: Text("Name")) { Text("To") }
                    .accessibilityLabel(Text("To"))
                    .textContentType(.name)
                    .autocorrectionDisabled()
                    .focused($typing)
                    .modifier(FieldFrame(focused: typing))
                    .task(id: words) { found = await (try? app.service.people(matching: words)) ?? [] }
                if !shown.isEmpty {
                    Box {
                        ForEach(shown) { person in
                            Button { choose(person) } label: { PersonRow(person: person) {} }.buttonStyle(.plain)
                        }
                    }
                }
            }
        }
    }

    private func choose(_ person: Person) {
        chosen.append(person)
        words = ""
        found = []
        if chosen.count == limit { typing = false }
    }
}

private struct PersonRow<Trailing: View>: View {
    let person: Person
    @ViewBuilder let trailing: Trailing

    var body: some View {
        HStack(spacing: 12) {
            Initials(text: person.initials)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: person.name).font(.body.weight(.medium))
                Text(verbatim: person.title).font(.subheadline).foregroundStyle(Palette.quiet)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            trailing
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
}

struct CodeEntry: View {
    let title: LocalizedStringResource
    var icon: String?
    let sending: Bool
    let problem: ServiceError?
    let send: (String) async -> Void
    let cancel: () -> Void
    @State private var code = ""
    @FocusState private var typing: Bool

    var body: some View {
        Text("Confirm it is you").pageHeading()
        Text("Type the six-digit code from your authenticator app.").foregroundStyle(Palette.quiet)
        // One real field under six boxes, so that pasting, autofill and VoiceOver work as in any field.
        TextField(text: $code, prompt: Text(verbatim: "")) { Text("Six-digit code") }
            .accessibilityLabel(Text("Six-digit code"))
            .keyboardType(.numberPad)
            .textContentType(.oneTimeCode)
            .focused($typing)
            .foregroundStyle(.clear)
            .tint(.clear)
            .frame(maxWidth: .infinity, minHeight: 56)
            .overlay { boxes.allowsHitTesting(false).accessibilityHidden(true) }
            .onChange(of: code) { code = String(code.filter(\.isASCII).filter(\.isNumber).prefix(6)) }
            .onAppear { typing = true }
        if let problem {
            Text(problem.words)
                .font(.subheadline)
                .foregroundStyle(Palette.Tone.danger.text)
        }
        Button { press() } label: {
            if sending {
                ProgressView().tint(.white).accessibilityLabel(Text("Sending"))
            } else {
                Label { Text(title) } icon: { if let icon { Image(systemName: icon) } }
            }
        }
        .buttonStyle(.big(.approve))
        .disabled(code.count < 6 || sending)
        Button("Cancel", action: cancel)
            .buttonStyle(.big(.plain))
            .disabled(sending)
        Text("Codes change every 30 seconds.")
            .font(.subheadline)
            .foregroundStyle(Palette.quiet)
            .frame(maxWidth: .infinity)
    }

    private var boxes: some View {
        HStack(spacing: 9) {
            ForEach(0 ..< 6, id: \.self) { index in
                let digits = Array(code)
                Text(verbatim: index < digits.count ? String(digits[index]) : "")
                    .font(.system(size: 24, weight: .semibold))
                    .frame(maxWidth: 46, minHeight: 56)
                    .background(Palette.card, in: .rect(cornerRadius: 10))
                    .overlay(
                        RoundedRectangle(cornerRadius: 10).strokeBorder(
                            typing && index == digits.count ? Palette.link : Palette.strongBorder,
                            lineWidth: typing && index == digits.count ? 2 : 1
                        )
                    )
            }
        }
        // Digits run left to right in every language.
        .environment(\.layoutDirection, .leftToRight)
    }

    private func press() {
        Task {
            await send(code)
            code = ""
        }
    }
}
