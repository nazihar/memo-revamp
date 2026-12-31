import PDFKit
import SwiftUI

struct DocumentPage: View {
    let id: String
    @State private var place = PDFPlace()

    var body: some View {
        DocumentView(id: id, reading: .document, place: $place)
            .safeAreaInset(edge: .bottom, spacing: 0) { ActionBar(id: id) }
            .navigationTitle(Text("Document"))
            .toolbar { PageCount(place: place) }
    }
}

struct RecordPage: View {
    let id: String
    @State private var place = PDFPlace()

    var body: some View {
        DocumentView(id: id, reading: .record, place: $place)
            .navigationTitle(Text("Final record"))
            .toolbar { PageCount(place: place) }
    }
}

/// An attachment, read in the app like the document.
struct FilePage: View {
    let file: Attachment
    let memo: String
    @State private var place = PDFPlace()

    var body: some View {
        DocumentView(id: memo, reading: .attachment(file), place: $place)
            .navigationTitle(Text(verbatim: file.name))
            .toolbar { PageCount(place: place) }
    }
}

private struct PageCount: ToolbarContent {
    let place: PDFPlace

    var body: some ToolbarContent {
        if place.pages > 0 {
            ToolbarItem(placement: .topBarTrailing) {
                Text("\(place.page) / \(place.pages)")
                    .font(.subheadline)
                    .foregroundStyle(Palette.quiet)
                    .fixedSize()
                    .accessibilityLabel(Text("Page \(place.page) of \(place.pages)"))
            }
        }
    }
}

struct PDFPlace: Equatable {
    var page = 1
    var pages = 0
}

struct DocumentView: View {
    @Environment(AppModel.self) private var app
    let id: String
    let reading: Reading
    @Binding var place: PDFPlace
    @State private var stage = Stage.loading

    private enum Stage {
        case loading, preparing, failed, unreadable
        case open(PDFDocument)
    }

    var body: some View {
        ZStack {
            switch stage {
            case let .open(document):
                Palette.desk
                PDFPages(document: document, place: $place)
            case .loading: ProgressView()
            case .preparing:
                top { Message(icon: "clock.badge", title: "The document is being prepared", text: "This usually takes less than a minute.") }
            case .failed:
                if app.memos[id]?.offline == true {
                    top {
                        Message(
                            icon: "wifi.slash",
                            title: Device.isTablet ? "This file is not on this tablet" : "This file is not on this phone",
                            text: "It needs a connection the first time you open it."
                        )
                    }
                } else {
                    top { CouldNotLoad(title: "This file could not be loaded") { await load() } }
                }
            case .unreadable: top { UnreadableFile() }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.page)
        .task(id: version) { await load() }
    }

    /// A new version of the document takes the place of the one that is open.
    private var version: FileVersion? {
        if case let .attachment(file) = reading { file.version } else { app.memos[id]?.document }
    }

    private func top(@ViewBuilder _ content: () -> some View) -> some View {
        ScrollView { content() }.scrollBounceBehavior(.basedOnSize)
    }

    /// Opens by itself once the document is ready; asks again every few seconds until then.
    private func load() async {
        stage = .loading
        place = PDFPlace()
        guard let memo = app.memos[id] else { return }
        while !Task.isCancelled {
            do {
                let document = try await app.service.open(reading, of: memo)
                guard !Task.isCancelled else { return }
                place = PDFPlace(page: 1, pages: document.pageCount)
                return stage = .open(document)
            } catch .preparing {
                stage = .preparing
                try? await Task.sleep(for: .seconds(3))
            } catch {
                guard !Task.isCancelled else { return }
                return stage = error == .unreadable ? .unreadable : .failed
            }
        }
    }
}

/// A kind of file the app cannot show. Nothing was downloaded.
private struct UnreadableFile: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL

    var body: some View {
        Message(icon: "doc.text", title: "This file can’t be shown here", text: "Open the memo on the web to download it.") {
            Button { app.webAddress.map { openURL($0) } } label: { Label("Open on the web", systemImage: "globe") }.buttonStyle(.big(.plain))
        }
    }
}

/// What a document says stays in the app: no text is selected, so none is copied, shared or looked up on the web.
/// VoiceOver still reads it.
private final class ReadOnlyPages: PDFView {
    override func canPerformAction(_ action: Selector, withSender sender: Any?) -> Bool { false }
}

/// The system's PDF view: swipe sideways from page to page, pinch to zoom.
struct PDFPages: UIViewRepresentable {
    let document: PDFDocument
    @Binding var place: PDFPlace

    func makeUIView(context: Context) -> PDFView {
        let view = ReadOnlyPages()
        view.usePageViewController(true)
        view.displayMode = .singlePage
        view.displayDirection = .horizontal
        view.autoScales = true
        view.backgroundColor = .clear
        view.document = document
        context.coordinator.watch(view)
        return view
    }

    func updateUIView(_ view: PDFView, context: Context) {
        if view.document !== document { view.document = document }
    }

    static func dismantleUIView(_ view: PDFView, coordinator: Coordinator) {
        coordinator.stop()
    }

    func makeCoordinator() -> Coordinator { Coordinator(place: $place) }

    final class Coordinator: NSObject {
        private let place: Binding<PDFPlace>

        init(place: Binding<PDFPlace>) { self.place = place }

        func watch(_ view: PDFView) {
            NotificationCenter.default.addObserver(self, selector: #selector(turned), name: .PDFViewPageChanged, object: view)
            NotificationCenter.default.addObserver(self, selector: #selector(selected), name: .PDFViewSelectionChanged, object: view)
        }

        func stop() { NotificationCenter.default.removeObserver(self) }

        @objc private func selected(_ notification: Notification) {
            guard let view = notification.object as? PDFView, view.currentSelection != nil else { return }
            view.clearSelection()
        }

        @objc private func turned(_ notification: Notification) {
            guard let view = notification.object as? PDFView, let page = view.currentPage, let document = view.document else { return }
            place.wrappedValue = PDFPlace(page: document.index(for: page) + 1, pages: document.pageCount)
        }
    }
}

struct AttachmentsPage: View {
    @Environment(AppModel.self) private var app
    let id: String

    var body: some View {
        ScrollView {
            if let memo = app.memos[id] { AttachmentsBox(memo: memo).padding(.horizontal, 20).padding(.vertical, 14) }
        }
        .navigationTitle(Text("Attachments"))
    }
}

struct AttachmentsBox: View {
    @Environment(AppModel.self) private var app
    let memo: Memo
    /// On a tablet the list stays where it is and the file opens over it.
    @State private var open: Attachment?

    var body: some View {
        if memo.attachments.isEmpty, memo.hiddenAttachments == 0 {
            Text("No files").foregroundStyle(Palette.quiet).frame(maxWidth: .infinity, alignment: .leading)
        } else {
            Box {
                ForEach(memo.attachments) { file in
                    Button { show(file) } label: {
                        BoxRow(
                            icon: file.kind.icon,
                            title: Text(verbatim: file.name),
                            detail: Text("\(Text(file.kind.words)) · \(file.bytes.formatted(.byteCount(style: .file)))")
                        ) { Arrow() }
                    }
                    .buttonStyle(.plain)
                }
                if memo.hiddenAttachments > 0 {
                    BoxRow(icon: "lock", title: Text("\(memo.hiddenAttachments) files you can’t open"), detail: Text("Your clearance does not cover it"))
                        .accessibilityElement(children: .combine)
                }
            }
            .sheet(item: $open) { file in
                NavigationStack {
                    FilePage(file: file, memo: memo.id)
                        .navigationBarTitleDisplayMode(.inline)
                        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { open = nil } } }
                }
                .presentationSizing(.page)
                .environment(app)
            }
        }
    }

    private func show(_ file: Attachment) {
        if Device.isTablet { open = file } else { app.path.append(.file(file, memo: memo.id)) }
    }
}

struct NotesPage: View {
    @Environment(AppModel.self) private var app
    let id: String

    var body: some View {
        ScrollView {
            if let memo = app.memos[id] { NoteSheet(notes: memo.notes).padding(.horizontal, 20).padding(.vertical, 14) }
        }
        .navigationTitle(Text("Note sheet"))
    }
}

/// Every remark and decision, the newest round first. A record: nothing here can be changed.
struct NoteSheet: View {
    let notes: [Note]

    private var rounds: [Int] { Set(notes.map(\.round)).sorted(by: >) }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            ForEach(rounds, id: \.self) { round in
                Text("Round \(round)")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Palette.quiet)
                    .accessibilityAddTraits(.isHeader)
                ForEach(notes.filter { $0.round == round }) { NoteView(note: $0) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct NoteView: View {
    let note: Note

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) { who }
                VStack(alignment: .leading, spacing: 3) { who }
            }
            when.font(.subheadline).foregroundStyle(Palette.quiet)
            if let text = note.text { Text(verbatim: text).foregroundStyle(note.corrected ? Palette.quiet : Palette.text).padding(.top, 3) }
            if let reason = note.reason { Text("Reason: \(reason)").font(.subheadline).foregroundStyle(Palette.quiet) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.leading, 14)
        .overlay(alignment: .leading) { Palette.strongBorder.frame(width: 3) }
        .accessibilityElement(children: .combine)
    }

    private var when: Text {
        guard let other = note.actingFor else { return Text(verbatim: note.on.dayAndTime()) }
        return Text("\(note.on.dayAndTime()) · for \(other)")
    }

    @ViewBuilder private var who: some View {
        if let words = note.words {
            Text("\(Text(verbatim: note.by).bold()) \(Text(words).foregroundStyle(Palette.quiet))").font(.subheadline)
        } else {
            Text(verbatim: note.by).font(.subheadline.bold())
        }
        if let (text, icon, tone) = note.badge { Badge(text: text, icon: icon, tone: tone) }
        if note.correction { Badge(text: "Correction", tone: .neutral) }
        if note.corrected { Badge(text: "Corrected ↓", tone: .warn) }
    }
}
