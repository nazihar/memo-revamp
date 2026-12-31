import SwiftUI

struct MemosView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        Group {
            if app.searching { SearchView() } else { MemoLists() }
        }
        .background(Palette.page)
    }
}

private struct MemoLists: View {
    @Environment(AppModel.self) private var app
    @Environment(\.besideMemo) private var besideMemo

    var body: some View {
        @Bindable var app = app
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if app.list.offline {
                    Banner(icon: "wifi.slash", text: Text("\(Text("No connection.").bold()) Memos you opened in the last \(app.saved?.days ?? 7) days can still be read. Decisions need a connection."))
                        .padding(.horizontal, 20)
                        .padding(.vertical, 10)
                    Divider().overlay(Palette.border)
                } else {
                    Picker("Memos", selection: $app.section) {
                        ForEach(MemoSection.allCases, id: \.self) { section in
                            Text(besideMemo && section == .waiting ? "Waiting" : section.words).tag(section)
                        }
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 20)
                    .padding(.vertical, 6)
                }
                if app.shown == app.section {
                    if app.list.rows.isEmpty { empty }
                    ForEach(app.list.rows) { row in
                        MemoRowButton(row: row).task { if row.id == app.list.rows.last?.id { await app.more() } }
                    }
                } else if app.listFailed {
                    CouldNotLoad(title: "This list could not be loaded") { await app.refresh() }
                }
            }
        }
        .navigationTitle(Text("Memos"))
        .toolbarTitleDisplayMode(.inlineLarge)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Search memos", systemImage: "magnifyingglass") { app.searching = true }
            }
        }
        .refreshable { await app.refresh() }
        .task(id: app.section) { await app.refresh() }
    }

    @ViewBuilder private var empty: some View {
        switch app.section {
        case .waiting:
            Message(icon: "checkmark.circle", title: "Nothing is waiting for you", text: "New memos appear here.", tint: Palette.approved)
            if !app.list.ownInProgress.isEmpty {
                Text("Your memos in progress")
                    .font(.headline)
                    .accessibilityAddTraits(.isHeader)
                    .padding(.horizontal, 20)
                    .padding(.bottom, 6)
                Divider().overlay(Palette.border)
                ForEach(app.list.ownInProgress) { MemoRowButton(row: $0) }
            }
        case .ongoing:
            Message(icon: "tray", title: "No ongoing memos", text: "Memos you wrote, approved or follow appear here while they are moving.")
        case .ended:
            Message(icon: "tray", title: "No ended memos yet", text: "Memos you had a part in appear here once they end.")
        }
    }
}

struct CouldNotLoad: View {
    let title: LocalizedStringResource
    let again: () async -> Void

    var body: some View {
        Message(icon: "wifi.slash", title: title, text: "Check your connection and try again.") {
            Button("Try again") { Task { await again() } }.buttonStyle(.big(.plain))
        }
    }
}

/// Looks in all three lists at once.
private struct SearchView: View {
    @Environment(AppModel.self) private var app
    @FocusState private var typing: Bool

    var body: some View {
        @Bindable var app = app
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if app.searchFailed { CouldNotLoad(title: "This list could not be loaded") { await app.runSearch() } }
                if let found = app.found {
                    if found.isEmpty {
                        Message(icon: "magnifyingglass", title: "No memos match “\(app.search)”", text: "Check the spelling, or try a word from the subject or part of the number.")
                    }
                    ForEach(found) { group in
                        Text(group.section.words)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Palette.quiet)
                            .accessibilityAddTraits(.isHeader)
                            .padding(.horizontal, 20)
                            .padding(.top, 16)
                            .padding(.bottom, 2)
                        ForEach(group.rows) { MemoRowButton(row: $0, words: app.search) }
                    }
                }
            }
        }
        .scrollDismissesKeyboard(.immediately)
        .safeAreaInset(edge: .top, spacing: 0) {
            HStack(spacing: 8) {
                Button {
                    app.search = ""
                    app.searching = false
                } label: {
                    Label("Back", systemImage: "chevron.backward")
                        .labelStyle(.iconOnly)
                        .font(.title3)
                        .frame(width: 44, height: 44)
                        .contentShape(.rect)
                }
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass").foregroundStyle(Palette.quiet).accessibilityHidden(true)
                    TextField("Search memos", text: $app.search)
                        .autocorrectionDisabled()
                        .submitLabel(.search)
                        .focused($typing)
                }
                .modifier(FieldFrame(focused: typing))
            }
            .padding(.leading, 6)
            .padding(.trailing, 20)
            .padding(.vertical, 8)
            .background(Palette.page)
        }
        .toolbar(.hidden, for: .navigationBar)
        .onAppear { typing = app.search.isEmpty }
        .task(id: app.search) {
            // Waits for a short pause in the typing; the next letter cancels this one.
            guard await (try? Task.sleep(for: .milliseconds(250))) != nil else { return }
            await app.runSearch()
        }
    }
}

struct MemoRowButton: View {
    @Environment(AppModel.self) private var app
    @Environment(\.besideMemo) private var besideMemo
    let row: MemoRow
    /// What was searched for, marked in the subject.
    var words = ""

    private var selected: Bool { besideMemo && app.selected == row.id }

    var body: some View {
        Button { app.open(memo: row.id) } label: { MemoRowLabel(row: row, search: words) }
            .buttonStyle(.plain)
            .disabled(row.saved == .notOpened || !row.canOpen)
            .background(selected ? Palette.Tone.info.fill : .clear)
            .overlay(alignment: .leading) { if selected { Palette.link.frame(width: 3) } }
            .overlay(alignment: .bottom) { Divider().overlay(Palette.border) }
            .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

struct MemoRowLabel: View {
    let row: MemoRow
    var search = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            ViewThatFits(in: .horizontal) {
                HStack { what; Spacer(minLength: 8); mark }
                VStack(alignment: .leading, spacing: 4) { what; mark }
            }
            Text(subject).font(.headline)
            if let detail { Text(detail).font(.subheadline).foregroundStyle(Palette.quiet) }
        }
        .multilineTextAlignment(.leading)
        .padding(.horizontal, 20)
        .padding(.vertical, 13)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }

    private var subject: AttributedString {
        var text = AttributedString(row.subject)
        if let range = text.range(of: search, options: [.caseInsensitive, .diacriticInsensitive]) {
            text[range].backgroundColor = Palette.found
        }
        return text
    }

    private var what: some View {
        Text(words).font(.subheadline).foregroundStyle(Palette.quiet)
    }

    private var words: LocalizedStringResource {
        switch row.line {
        case let .task(kind, _): kind.words
        case .sentBack: "Change and resubmit"
        case .blocked: "Waiting for reassignment"
        case .moving: "In review"
        case let .with(holder, days?): "With \(holder) for \(days) days"
        case let .with(holder, nil): "With \(holder)"
        case let .returned(to): "Sent back to \(to)"
        case let .ended(_, on): "\(on.day())"
        }
    }

    @ViewBuilder private var mark: some View {
        if case .saved = row.saved {
            Badge(text: Device.isTablet ? "On this tablet" : "On this phone", icon: "arrow.down.to.line")
        } else if row.saved == nil {
            switch row.line {
            case let .task(_, due): if let due { DueView(due: due) }
            case let .sentBack(_, _, on):
                Text("Sent back \(on.day(inSentence: true))").font(.subheadline).foregroundStyle(Palette.quiet)
            case .with, .moving, .blocked: EmptyView()
            case .returned: Badge(text: "Returned", icon: "arrow.uturn.backward", tone: .warn)
            case let .ended(outcome, _): Badge(text: outcome.words, icon: outcome.icon, tone: outcome.tone)
            }
        }
    }

    private var detail: LocalizedStringResource? {
        switch (row.saved, row.line) {
        case (.notOpened, _): "Not opened yet. Needs a connection."
        case (.saved(document: true, files: 0), _): "\(row.number) · document"
        case let (.saved(document: true, files), _): "\(row.number) · document and \(files) files"
        case (.saved, _): "\(row.number)"
        case let (nil, .sentBack(by, remark, _)) where !remark.isEmpty: "\(by): “\(remark)”"
        case (nil, _):
            switch (row.number, row.author) {
            case ("", ""): nil // A memo above the person's clearance has neither.
            case let ("", author?): "\(author)"
            case let (number, ""): "\(number)"
            case let (number, author?): "\(number) · \(author)"
            case let (number, nil): "\(number) · yours"
            }
        }
    }
}

struct DueView: View {
    let due: Due

    var body: some View {
        switch due {
        case .overdue, .overdueSince: Badge(text: due.words, icon: "exclamationmark.triangle", tone: .danger)
        case .today, .tomorrow: Badge(text: due.words, icon: "clock", tone: .warn)
        case .inDays, .on: Text(due.words).font(.subheadline).foregroundStyle(Palette.quiet)
        }
    }
}
