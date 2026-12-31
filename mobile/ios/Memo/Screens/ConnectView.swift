import SwiftUI

struct ConnectView: View {
    @Environment(AppModel.self) private var app
    @State private var address = ""
    @State private var scanning = false
    @FocusState private var typing: Bool

    var body: some View {
        ScrollView {
            VStack(spacing: 20) {
                AppMark()
                VStack(spacing: 6) {
                    Text("Memo & Meetings").pageHeading()
                    Text("Connect to your organisation to start.").foregroundStyle(Palette.quiet)
                }
                VStack(spacing: 14) {
                    Button { scanning = true } label: { Label("Scan the code", systemImage: "qrcode") }
                        .buttonStyle(.big(.primary))
                        .disabled(app.connecting)
                    Text("or").font(.subheadline).foregroundStyle(Palette.quiet)
                    Labelled(label: "Your organisation’s web address") {
                        TextField(text: $address, prompt: Text(verbatim: "memo.example.org")) { Text("Your organisation’s web address") }
                            .accessibilityLabel(Text("Your organisation’s web address"))
                            .keyboardType(.URL)
                            .textContentType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .submitLabel(.continue)
                            .onSubmit(connect)
                            .focused($typing)
                            .multilineTextAlignment(.leading)
                            .modifier(FieldFrame(focused: typing, wrong: problem != nil))
                        if let problem {
                            Text(problem)
                                .font(.subheadline)
                                .foregroundStyle(Palette.Tone.danger.text)
                                .multilineTextAlignment(.leading)
                        }
                    }
                    Button("Continue", action: connect)
                        .buttonStyle(.big(.plain))
                        .disabled(address.isEmpty || app.connecting)
                }
            }
            .multilineTextAlignment(.center)
            .padding(.horizontal, 20)
            .padding(.vertical, 60)
            .frame(maxWidth: 440)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(Palette.page)
        .fullScreenCover(isPresented: $scanning) {
            ScanView { found in
                scanning = false
                guard let found else { return }
                address = URL(string: found)?.host() ?? found
                Task { await app.connect(to: found) }
            }
        }
    }

    private var problem: LocalizedStringResource? { app.connectError?.words }

    private func connect() {
        guard !address.isEmpty else { return }
        typing = false
        Task { await app.connect(to: address) }
    }
}

struct UseBiometricsView: View {
    @Environment(AppModel.self) private var app

    private var touch: Bool { app.biometrics.kind == .touch }

    var body: some View {
        ScrollView {
            VStack(spacing: 20) {
                Image(systemName: touch ? "touchid" : "faceid")
                    .font(.system(size: 76, weight: .light))
                    .accessibilityHidden(true)
                VStack(spacing: 8) {
                    Text(title).pageHeading()
                    Text("Use it to open the app and to confirm it is you when you approve or recommend a memo.")
                        .foregroundStyle(Palette.quiet)
                }
                Banner(icon: "checkmark.shield", text: Text(touch
                        ? "Your fingerprint never leaves this device. Your organisation only learns that this device checked it."
                        : Device.isTablet
                        ? "Your face never leaves the tablet. Your organisation only learns that this tablet checked it."
                        : "Your face never leaves the phone. Your organisation only learns that this phone checked it."))
                    .multilineTextAlignment(.leading)
            }
            .multilineTextAlignment(.center)
            .padding(.horizontal, 20)
            .padding(.top, 90)
            .frame(maxWidth: 440)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 10) {
                Button(touch ? "Use Touch ID" : "Use Face ID") { Task { await app.useBiometrics(true) } }
                    .buttonStyle(.big(.primary))
                Button("Not now, use a code instead") { Task { await app.useBiometrics(false) } }
                    .buttonStyle(.big(.plain))
            }
            .padding(16)
            .frame(maxWidth: 440)
            .frame(maxWidth: .infinity)
            .background(Palette.page)
        }
        .background(Palette.page)
    }

    private var title: LocalizedStringKey {
        switch (touch, Device.isTablet) {
        case (false, false): "Use Face ID on this iPhone?"
        case (false, true): "Use Face ID on this iPad?"
        case (true, false): "Use Touch ID on this iPhone?"
        case (true, true): "Use Touch ID on this iPad?"
        }
    }
}

/// Reads the code on My security. Answers with nothing when the person would rather type.
struct ScanView: View {
    let done: (String?) -> Void
    @Environment(\.openURL) private var openURL
    @State private var allowed: Bool?

    var body: some View {
        Group {
            if allowed == false {
                MessagePage(
                    icon: "camera.slash",
                    title: "The camera is turned off for this app",
                    text: Device.isTablet
                        ? "Allow it in your tablet’s settings, or type your organisation’s web address."
                        : "Allow it in your phone’s settings, or type your organisation’s web address."
                ) {
                    Button("Open settings") { URL(string: UIApplication.openSettingsURLString).map { openURL($0) } }.buttonStyle(.big(.primary))
                    Button("Type the address instead") { done(nil) }.buttonStyle(.big(.plain))
                }
            } else {
                camera
            }
        }
        .foregroundStyle(Palette.text)
        .task { allowed = await Scanner.allowed() }
    }

    private var camera: some View {
        ZStack {
            Color(white: 0.11).ignoresSafeArea()
            if allowed == true { Scanner(found: done).ignoresSafeArea() }
            VStack(spacing: 28) {
                Spacer()
                RoundedRectangle(cornerRadius: 28).strokeBorder(.white, lineWidth: 4).frame(width: 250, height: 250).accessibilityHidden(true)
                Text(Device.isTablet
                    ? "On your computer, open My security and point your tablet at the code."
                    : "On your computer, open My security and point your phone at the code.")
                    .multilineTextAlignment(.center)
                    .padding(12)
                    .background(.black.opacity(0.6), in: .rect(cornerRadius: 12))
                Spacer()
                Spacer()
                Button { done(nil) } label: {
                    Text("Type the address instead")
                        .font(.body.weight(.medium))
                        .padding(12)
                        .frame(minHeight: 50)
                        .background(.black.opacity(0.6), in: .rect(cornerRadius: 12))
                }
            }
            .foregroundStyle(.white)
            .padding(24)
        }
    }
}

struct AppTooOldView: View {
    @Environment(\.openURL) private var openURL

    var body: some View {
        MessagePage(icon: "arrow.up.circle", title: "Update the app to continue", text: "Your organisation needs a newer version of Memo & Meetings.") {
            // The app has no page in the App Store yet: this opens the store itself.
            Button("Update") { URL(string: "itms-apps://apps.apple.com").map { openURL($0) } }.buttonStyle(.big(.primary))
        }
    }
}

struct NoPasscodeView: View {
    @Environment(\.openURL) private var openURL

    var body: some View {
        MessagePage(
            icon: "lock",
            title: "Set a screen lock to continue",
            text: Device.isTablet
                ? "It protects the memos on this tablet. Set a PIN, password, fingerprint or face in your tablet’s settings, then come back."
                : "It protects the memos on this phone. Set a PIN, password, fingerprint or face in your phone’s settings, then come back."
        ) {
            Button("Open settings") { URL(string: UIApplication.openSettingsURLString).map { openURL($0) } }.buttonStyle(.big(.primary))
        }
    }
}

struct NotConnectedView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        MessagePage(
            icon: Device.isTablet ? "ipad" : "iphone",
            title: Device.isTablet ? "This tablet was not connected" : "This phone was not connected",
            text: "Nothing was changed. You can try again whenever you like."
        ) {
            Button("Try again") { app.phase = .connecting }.buttonStyle(.big(.primary))
        }
    }
}

struct AskNotificationsView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        MessagePage(
            icon: "bell.and.waves.left.and.right",
            title: "Know when something needs you?",
            text: Device.isTablet
                ? "Your tablet only says how many new items you have. It never names a memo or a person."
                : "Your phone only says how many new items you have. It never names a memo or a person."
        ) {
            Button("Turn on notifications") { Task { await app.useNotifications(true) } }.buttonStyle(.big(.primary))
            Button("Not now") { Task { await app.useNotifications(false) } }.buttonStyle(.big(.plain))
        }
    }
}

struct SignedOutView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        MessagePage(
            icon: "rectangle.portrait.and.arrow.right",
            title: Device.isTablet ? "This tablet was signed out" : "This phone was signed out",
            text: "Memos saved on it have been erased. If this was not you, tell your administrator."
        ) {
            Button("Sign in again") { app.signInAgain() }.buttonStyle(.big(.primary))
        }
    }
}

/// Shown over the app when it is locked and in the list of open apps. It takes what it needs directly, because it lives
/// in a window of its own.
struct LockView: View {
    let lock: AppLock
    let biometrics: Biometrics

    var body: some View {
        VStack(spacing: 20) {
            Spacer()
            AppMark()
            VStack(spacing: 6) {
                Text("Memo & Meetings").pageHeading()
                Text("Locked").foregroundStyle(Palette.quiet)
            }
            Spacer()
            Spacer()
            Button(action: open) {
                switch biometrics.inUse {
                case .face: Label("Open with Face ID", systemImage: "faceid")
                case .touch: Label("Open with Touch ID", systemImage: "touchid")
                case .none: Text("Open")
                }
            }
            .buttonStyle(.big(.primary))
            .opacity(lock.locked ? 1 : 0)
            .accessibilityHidden(!lock.locked)
        }
        .multilineTextAlignment(.center)
        .padding(16)
        .frame(maxWidth: 440, maxHeight: .infinity)
        .frame(maxWidth: .infinity)
        .foregroundStyle(Palette.text)
        .background(Palette.page)
    }

    private func open() {
        guard !biometrics.prompting else { return }
        Task { if await biometrics.unlock() { lock.opened() } }
    }
}
