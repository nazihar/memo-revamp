import PDFKit
import QuickLook
import SwiftUI

struct DocumentPage: View {
    let id: String
    @State private var place = PDFPlace()

    var body: some View {
        DocumentView(id: id, place: $place)
            .safeAreaInset(edge: .bottom, spacing: 0) { ActionBar(id: id) }
            .navigationTitle(Text("Document"))
            .toolbar { PageCount(place: place) }
    }
}

struct RecordPage: View {
    let id: String
    @State private var place = PDFPlace()

    var body: some View {
        DocumentView(id: id, record: true, place: $place)
            .navigationTitle(Text("Final record"))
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
    /// The signed copy instead of the document.
    var record = false
    @Binding var place: PDFPlace
    @State private var stage = Stage.loading

    private enum Stage {
        case loading, preparing, failed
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
                top { CouldNotLoad(title: "The document could not be loaded") { await load() } }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.page)
        .task(id: id) { await load() }
    }

    private func top(@ViewBuilder _ content: () -> some View) -> some View {
        ScrollView { content() }.scrollBounceBehavior(.basedOnSize)
    }

    /// Opens by itself once the document is ready; asks again every few seconds until then.
    private func load() async {
        stage = .loading
        place = PDFPlace()
        while !Task.isCancelled {
            do {
                let data = try await record ? app.service.record(of: id) : app.service.document(of: id)
                guard let document = PDFDocument(data: data) else { return stage = .failed }
                place = PDFPlace(page: 1, pages: document.pageCount)
                return stage = .open(document)
            } catch ServiceError.preparing {
                stage = .preparing
                try? await Task.sleep(for: .seconds(3))
            } catch {
                return stage = .failed
            }
        }
    }
}

/// An attachment of a kind the app cannot show. Nothing is downloaded.
struct UnreadableFile: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    let name: String

    var body: some View {
        ScrollView {
            Message(icon: "doc.text", title: "This file can’t be shown here", text: "Open the memo on the web to download it.") {
                Button { app.webAddress.map { openURL($0) } } label: { Label("Open on the web", systemImage: "globe") }.buttonStyle(.big(.plain))
            }
        }
        .navigationTitle(Text(verbatim: name))
    }
}

/// The system's PDF view: swipe sideways from page to page, pinch to zoom.
struct PDFPages: UIViewRepresentable {
    let document: PDFDocument
    @Binding var place: PDFPlace

    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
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
        }

        func stop() { NotificationCenter.default.removeObserver(self) }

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
    @State private var open: URL?
    @State private var fetching: String?
    @State private var unreadable: String?

    var body: some View {
        if memo.attachments.isEmpty, memo.hiddenAttachments == 0 {
            Text("No attachments.").foregroundStyle(Palette.quiet).frame(maxWidth: .infinity, alignment: .leading)
        } else {
            Box {
                ForEach(memo.attachments) { file in
                    Button { Task { await show(file) } } label: {
                        BoxRow(
                            icon: file.kind.icon,
                            title: Text(verbatim: file.name),
                            detail: Text("\(Text(file.kind.words)) · \(file.bytes.formatted(.byteCount(style: .file)))")
                        ) {
                            if fetching == file.id { ProgressView() } else { Arrow() }
                        }
                    }
                    .buttonStyle(.plain)
                    .disabled(fetching != nil)
                }
                if memo.hiddenAttachments > 0 {
                    BoxRow(icon: "lock", title: Text("\(memo.hiddenAttachments) files you can’t open"), detail: Text("Your clearance does not cover it"))
                        .accessibilityElement(children: .combine)
                }
            }
            .quickLookPreview($open)
            .sheet(isPresented: Binding(get: { unreadable != nil }, set: { if !$0 { unreadable = nil } })) {
                NavigationStack {
                    UnreadableFile(name: unreadable ?? "")
                        .navigationBarTitleDisplayMode(.inline)
                        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { unreadable = nil } } }
                }
                .environment(app)
            }
            .onChange(of: open) { if open == nil { OpenedFile.erase() } }
        }
    }

    private func show(_ file: Attachment) async {
        if file.kind == .other {
            if Device.isTablet { unreadable = file.name } else { app.path.append(.unreadable(file.name, memo: memo.id)) }
            return
        }
        fetching = file.id
        defer { fetching = nil }
        guard let data = try? await app.service.file(file) else { return }
        open = try? OpenedFile.write(data, as: file)
    }
}

/// The system's viewer reads from a file, so the open attachment is on disk while it is open: encrypted by the system,
/// left out of backups and erased when the viewer closes.
enum OpenedFile {
    private static var folder: URL { FileManager.default.temporaryDirectory.appending(path: "opened", directoryHint: .isDirectory) }

    static func write(_ data: Data, as file: Attachment) throws -> URL {
        erase()
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let kind = switch file.kind {
        case .pdf: "pdf"
        case .word: "docx"
        case .excel: data.starts(with: Data("PK".utf8)) ? "xlsx" : "csv"
        case .picture: "png"
        case .other: "bin"
        }
        let name = file.name.map { "/\\:".contains($0) ? "-" : String($0) }.joined()
        let url = folder.appending(path: "\(name).\(kind)")
        try data.write(to: url, options: .completeFileProtection)
        return url
    }

    static func erase() {
        try? FileManager.default.removeItem(at: folder)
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
            Text(verbatim: note.on.dayAndTime()).font(.subheadline).foregroundStyle(Palette.quiet)
            if let text = note.text { Text(verbatim: text).padding(.top, 3) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.leading, 14)
        .overlay(alignment: .leading) { Palette.strongBorder.frame(width: 3) }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var who: some View {
        if let words = note.what.words {
            Text("\(Text(verbatim: note.by).bold()) \(Text(words).foregroundStyle(Palette.quiet))").font(.subheadline)
        } else {
            Text(verbatim: note.by).font(.subheadline.bold())
        }
        if let (text, icon, tone) = note.what.badge { Badge(text: text, icon: icon, tone: tone) }
    }
}
