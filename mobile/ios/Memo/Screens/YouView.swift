import SwiftUI

struct YouView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @State private var leaving = false
    @State private var erasing = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let account = app.account { Who(account: account) }
                switches
                Box {
                    if let saved = app.saved, saved.days > 0 { savedRow(saved) }
                    if let address = app.account?.address {
                        Button { app.webAddress.map { openURL($0) } } label: {
                            BoxRow(icon: "globe", title: Text("Open Memo & Meetings on the web"), detail: Text(verbatim: address)) { Arrow() }
                        }
                        .buttonStyle(.plain)
                    }
                }
                Button { leaving = true } label: {
                    Label(Device.isTablet ? "Sign out of this tablet" : "Sign out of this phone", systemImage: "rectangle.portrait.and.arrow.right")
                }
                .buttonStyle(.big(.danger))
                .confirmationDialog(
                    Device.isTablet ? "Sign out of this tablet?" : "Sign out of this phone?",
                    isPresented: $leaving,
                    titleVisibility: .visible
                ) {
                    Button("Sign out", role: .destructive) { Task { await app.signOut() } }
                    Button("Cancel", role: .cancel) {}
                } message: {
                    Text("Memos saved on it are erased.")
                }
                Text("Version \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")")
                    .font(.subheadline)
                    .foregroundStyle(Palette.quiet)
                    .frame(maxWidth: .infinity)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 8)
            .frame(maxWidth: 640)
            .frame(maxWidth: .infinity)
        }
        .background(Palette.page)
        .navigationTitle(Text("You"))
        .toolbarTitleDisplayMode(.inlineLarge)
        .task { await app.loadAccount() }
    }

    @ViewBuilder private var switches: some View {
        if app.biometrics.kind != .none || app.notifier.available { box }
    }

    private var box: some View {
        Box {
            if app.biometrics.kind != .none {
                let touch = app.biometrics.kind == .touch
                Toggle(isOn: Binding(get: { app.biometrics.on }, set: { on in Task { await app.useBiometrics(on) } })) {
                    BoxRow(icon: touch ? "touchid" : "faceid", title: Text(touch ? "Touch ID" : "Face ID"), detail: Text("Opens the app and confirms decisions"))
                }
                .padding(.trailing, 14)
            }
            if app.notifier.available {
                Toggle(isOn: Binding(get: { app.notifier.on }, set: { on in Task { await app.turnNotifications(on) } })) {
                    BoxRow(
                        icon: "bell",
                        title: Text(Device.isTablet ? "Notifications on this tablet" : "Notifications on this phone"),
                        detail: Text(app.notifier.refused
                            ? Device.isTablet ? "Turned off in your tablet’s settings" : "Turned off in your phone’s settings"
                            : "They never name a memo or a person")
                    )
                }
                .padding(.trailing, 14)
            }
        }
        .tint(Palette.approve)
    }

    private func savedRow(_ saved: SavedMemos) -> some View {
        BoxRow(
            icon: "arrow.down.to.line",
            title: Text(Device.isTablet ? "Memos saved on this tablet" : "Memos saved on this phone"),
            detail: Text("\(saved.count) memos, \(saved.bytes.formatted(.byteCount(style: .file))) · kept \(saved.days) days")
        ) {
            Button { erasing = true } label: { Text("Erase").underline().frame(minWidth: 44, minHeight: 44) }
                .buttonStyle(.plain)
                .foregroundStyle(Palette.link)
                .disabled(saved.count == 0)
                .confirmationDialog("Erase the saved memos?", isPresented: $erasing, titleVisibility: .visible) {
                    Button("Erase", role: .destructive) { Task { await app.eraseSaved() } }
                    Button("Cancel", role: .cancel) {}
                } message: {
                    Text("They stay in Memo & Meetings. You need a connection to read them again.")
                }
        }
    }
}

private struct Who: View {
    let account: Account

    var body: some View {
        HStack(spacing: 13) {
            Initials(text: account.initials, size: 52)
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: account.name).font(.headline)
                Text(verbatim: account.email).font(.subheadline).foregroundStyle(Palette.quiet)
                Text(verbatim: account.organisation).font(.subheadline).foregroundStyle(Palette.quiet)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
