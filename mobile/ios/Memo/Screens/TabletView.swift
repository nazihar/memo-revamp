import SwiftUI

extension EnvironmentValues {
    /// The list stands beside the open memo, on a tablet. The size class cannot say so: inside a narrow column it is
    /// the same as on a phone.
    @Entry var besideMemo = false
}

/// The list stays on the left and the memo opens beside it.
struct TabletView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        NavigationSplitView(columnVisibility: .constant(.all)) {
            Group {
                switch app.tab {
                case .memos: MemosView()
                case .notifications: NotificationsView()
                case .you: YouView()
                }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) { SideTabs() }
            .environment(\.besideMemo, true)
            .overlay(alignment: .trailing) { Palette.border.frame(width: 1).ignoresSafeArea() }
            .navigationSplitViewColumnWidth(min: 360, ideal: 360, max: 360)
            .toolbar(removing: .sidebarToggle)
        } detail: {
            ZStack {
                Palette.page.ignoresSafeArea()
                if let receipt = app.flow.receipt {
                    DoneView(receipt: receipt)
                } else if let id = app.selected {
                    TabletMemo(id: id).id(id)
                }
            }
            .toolbar(.hidden, for: .navigationBar)
        }
        .navigationSplitViewStyle(.balanced)
        .modifier(Deciding())
    }
}

/// The three tabs at the foot of the list.
private struct SideTabs: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        HStack {
            ForEach(Tab.allCases, id: \.self) { tab in
                Button { app.tab = tab } label: {
                    VStack(spacing: 3) {
                        Image(systemName: tab.icon)
                            .symbolVariant(app.tab == tab ? .fill : .none)
                            .font(.title3)
                            .overlay(alignment: .topTrailing) { count(tab) }
                        Text(tab.words).font(.caption.weight(.medium))
                    }
                    .foregroundStyle(app.tab == tab ? Palette.text : Palette.quiet)
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityShowsLargeContentViewer { Label(String(localized: tab.words), systemImage: tab.icon) }
                .accessibilityAddTraits(app.tab == tab ? .isSelected : [])
                .accessibilityValue(tab == .memos && app.waitingCount > 0 ? Text("\(app.waitingCount) waiting") : Text(verbatim: ""))
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.xxLarge) // As the system's own tab bar: it keeps room for the list.
        .padding(.horizontal, 10)
        .padding(.vertical, 6)
        .background(Palette.page)
        .overlay(alignment: .top) { Divider().overlay(Palette.border) }
    }

    @ViewBuilder private func count(_ tab: Tab) -> some View {
        if tab == .memos, app.waitingCount > 0 {
            Text(verbatim: "\(app.waitingCount)")
                .font(.system(size: 11, weight: .semibold))
                .foregroundStyle(.white)
                .padding(.horizontal, 5)
                .frame(minWidth: 17, minHeight: 17)
                .background(Color(red: 0.725, green: 0.11, blue: 0.11), in: .capsule)
                .offset(x: 12, y: -7)
                .accessibilityHidden(true)
        }
    }
}

struct TabletMemo: View {
    enum Part: Hashable, CaseIterable {
        case document, record, attachments, notes, steps
    }

    @Environment(AppModel.self) private var app
    let id: String
    @State private var part = Part.document
    @State private var place = PDFPlace()

    var body: some View {
        VStack(spacing: 0) {
            if let memo = app.memos[id] {
                header(memo)
                VStack(spacing: 13) {
                    FlowBanner(memo: id)
                    MemoBanners(memo: memo)
                }
                .padding(.horizontal, 24)
                parts(memo)
                Divider().overlay(Palette.border)
                switch shown(memo).contains(part) ? part : .notes {
                case .document: DocumentView(id: id, reading: .document, place: $place)
                case .record: DocumentView(id: id, reading: .record, place: $place)
                case .attachments: scrolling { AttachmentsBox(memo: memo) }
                case .notes: scrolling { NoteSheet(notes: memo.notes) }
                case .steps: scrolling { StepsBox(steps: memo.steps) }
                }
            } else if app.memoGone == id {
                MemoGone(id: id)
            } else if app.memoFailed == id {
                CouldNotLoad(title: "This memo could not be loaded") { await app.load(memo: id) }
            }
        }
        .task { await app.load(memo: id) }
    }

    private func header(_ memo: Memo) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 14) {
                heading(memo).fixedSize(horizontal: false, vertical: true).frame(minWidth: 240, maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 10) { buttons(memo) }.fixedSize()
            }
            VStack(alignment: .leading, spacing: 12) {
                heading(memo)
                HStack(spacing: 10) { buttons(memo) }
            }
            VStack(alignment: .leading, spacing: 12) {
                heading(memo)
                buttons(memo)
            }
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private func buttons(_ memo: Memo) -> some View {
        if !memo.actions.isEmpty, app.flow.unsent(for: id) == nil { ActionButtons(memo: memo, wide: false) }
    }

    private func heading(_ memo: Memo) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(line(memo)).font(.subheadline).foregroundStyle(Palette.quiet)
            Text(verbatim: memo.subject).pageHeading()
        }
    }

    private func line(_ memo: Memo) -> LocalizedStringResource {
        switch memo.state {
        case let .inReview(due?): "\(memo.number) · from \(memo.author) · \(String(localized: due.wordsInLine))"
        case let .returned(back?): "\(memo.number) · returned \(back.on.day(inSentence: true))"
        case let .ended(outcome, on?): "\(memo.number) · \(String(localized: outcome.words)) · \(on.dayAndMonth)"
        case let .ended(outcome, nil): "\(memo.number) · \(String(localized: outcome.words))"
        case .inReview(nil), .returned(nil), .draft: "\(memo.number) · from \(memo.author)"
        }
    }

    private func shown(_ memo: Memo) -> [Part] {
        Part.allCases.filter { part in
            switch part {
            case .document: memo.document != nil
            case .record: memo.hasRecord
            case .steps: !memo.steps.isEmpty
            case .attachments, .notes: true
            }
        }
    }

    private func parts(_ memo: Memo) -> some View {
        ScrollView(.horizontal) {
            HStack(spacing: 26) {
                ForEach(shown(memo), id: \.self) { each in
                    Button { part = each } label: {
                        Text(words(each, memo))
                            .font(.body.weight(.medium))
                            .foregroundStyle(part == each ? Palette.text : Palette.quiet)
                            .frame(minHeight: 46)
                            .overlay(alignment: .bottom) { if part == each { Palette.text.frame(height: 3) } }
                            .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(part == each ? .isSelected : [])
                }
            }
            .padding(.horizontal, 24)
        }
        .scrollIndicators(.hidden)
    }

    private func words(_ part: Part, _ memo: Memo) -> LocalizedStringResource {
        switch part {
        case .document: "Document"
        case .record: "Final record"
        case .attachments: "Attachments (\(memo.attachments.count + memo.hiddenAttachments))"
        case .notes: "Note sheet (\(memo.remarks))"
        case .steps: "Who approves"
        }
    }

    private func scrolling(@ViewBuilder _ content: () -> some View) -> some View {
        ScrollView { content().padding(24).frame(maxWidth: 720).frame(maxWidth: .infinity) }
    }
}
