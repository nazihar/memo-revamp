import SwiftUI

struct RootView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.scenePhase) private var scenePhase
    @State private var cover = CoverWindow()
    /// Started, or gone to another app: what is saved and allowed is looked at again.
    @State private var away = true

    var body: some View {
        Group {
            switch app.phase {
            case _ where !app.hasPasscode: NoPasscodeView()
            case .connecting: ConnectView()
            case .notConnected: NotConnectedView()
            case .appTooOld: AppTooOldView()
            case .askingForNotifications: AskNotificationsView()
            case .askingForBiometrics: UseBiometricsView()
            case .signedIn: SignedInView()
            case .signedOut: SignedOutView()
            }
        }
        .foregroundStyle(Palette.text)
        .background(Palette.page)
        .modifier(SavingBiometrics())
        .onChange(of: scenePhase, initial: true) { _, phase in changed(to: phase) }
        .onChange(of: app.lock.locked) {
            guard !app.lock.locked else { return }
            cover.hide()
            app.newsSeen()
        }
        .onChange(of: app.phase) {
            // Back from "Update the app": the lock went on counting meanwhile.
            if app.phase != .signedIn { cover.hide() } else if app.lock.locked, app.hasPasscode { showCover() }
        }
    }

    private func changed(to phase: ScenePhase) {
        if phase == .background { away = true }
        if phase == .active { app.lookForPasscode() }
        if phase == .active, away {
            away = false
            Task { await app.returned() }
        }
        guard app.phase == .signedIn || app.outdated else { return }
        if phase == .active {
            app.lock.returned()
            if app.lock.locked, !app.outdated, app.hasPasscode { showCover() } else { cover.hide() }
        } else if app.lock.covers(inBackground: phase == .background, prompting: app.biometrics.prompting) {
            showCover()
        }
    }

    private func showCover() {
        cover.show(LockView(lock: app.lock, biometrics: app.biometrics))
    }
}

/// What turning Face ID on can ask for, or say when it did not work.
private struct SavingBiometrics: ViewModifier {
    @Environment(AppModel.self) private var app

    func body(content: Content) -> some View {
        @Bindable var app = app
        content
            .sheet(isPresented: $app.askingForCode) {
                FittingSheet(busy: app.confirming) {
                    CodeEntry(
                        title: "Continue",
                        sending: app.confirming,
                        problem: app.codeProblem,
                        send: { await app.confirm(code: $0) },
                        cancel: { app.askingForCode = false }
                    )
                }
            }
            .alert("That was not saved. Try again.", isPresented: $app.notSaved) {}
    }
}

struct SignedInView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.horizontalSizeClass) private var width

    var body: some View {
        Group {
            if width == .regular { TabletView() } else { PhoneView() }
        }
        .task { await app.loadAccount() }
    }
}

struct PhoneView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        @Bindable var app = app
        TabView(selection: $app.tab) {
            NavigationStack(path: $app.path) {
                MemosView()
                    .navigationDestination(for: Route.self) { RouteView(route: $0) }
            }
            .tabItem { Label(String(localized: Tab.memos.words), systemImage: Tab.memos.icon) }
            .badge(app.waitingCount)
            .tag(Tab.memos)

            NavigationStack { NotificationsView() }
                .tabItem { Label(String(localized: Tab.notifications.words), systemImage: Tab.notifications.icon) }
                .tag(Tab.notifications)

            NavigationStack { YouView() }
                .tabItem { Label(String(localized: Tab.you.words), systemImage: Tab.you.icon) }
                .tag(Tab.you)
        }
        .tint(Palette.text)
        .modifier(Deciding())
        .fullScreenCover(isPresented: .constant(app.flow.receipt != nil)) {
            if let receipt = app.flow.receipt { DoneView(receipt: receipt) }
        }
        .onChange(of: app.flow.stage) { showUnsent() }
    }

    /// A decision that did not go through is shown on the memo's own page, also when it was sent from the document.
    private func showUnsent() {
        switch app.flow.stage {
        case let .unsent(decision), let .refused(_, decision): app.path = [.memo(decision.memo)]
        default: break
        }
    }
}

struct RouteView: View {
    let route: Route

    var body: some View {
        Group {
            switch route {
            case let .memo(id): MemoView(id: id)
            case let .document(id): DocumentPage(id: id)
            case let .attachments(id): AttachmentsPage(id: id)
            case let .notes(id): NotesPage(id: id)
            case let .record(id): RecordPage(id: id)
            case let .file(file, memo): FilePage(file: file, memo: memo)
            }
        }
        .id(route) // "Open next" puts another memo in the same place: it starts afresh.
        .toolbar(.hidden, for: .tabBar)
        .navigationBarTitleDisplayMode(.inline)
        .background(Palette.page)
        .tint(Palette.link)
    }
}

/// The sheet with the decision being made.
struct Deciding: ViewModifier {
    @Environment(AppModel.self) private var app

    func body(content: Content) -> some View {
        content.sheet(isPresented: Binding(get: { app.flow.asking }, set: { if !$0 { app.flow.cancel() } })) {
            DecisionSheet().environment(app)
        }
    }
}
