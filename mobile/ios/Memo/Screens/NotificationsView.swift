import SwiftUI

/// The same list as the bell on the web.
struct NotificationsView: View {
    @Environment(AppModel.self) private var app

    private var days: [Date] {
        Set(app.notices.items.map { Calendar.current.startOfDay(for: $0.on) }).sorted(by: >)
    }

    var body: some View {
        ScrollView {
            if app.noticesRead == false {
                CouldNotLoad(title: "This list could not be loaded") { await app.loadNotices() }
            } else if app.noticesRead == true, app.notices.items.isEmpty {
                Message(icon: "bell", title: "Nothing here yet.", text: "Notifications about your account and work appear here.")
            }
            LazyVStack(alignment: .leading, spacing: 0) {
                ForEach(days, id: \.self) { day in
                    Text(verbatim: day.day())
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Palette.quiet)
                        .accessibilityAddTraits(.isHeader)
                        .padding(.horizontal, 20)
                        .padding(.top, 16)
                        .padding(.bottom, 6)
                    ForEach(app.notices.items.filter { Calendar.current.isDate($0.on, inSameDayAs: day) }) { notice in
                        Button { Task { await app.open(notice) } } label: { NoticeRow(notice: notice) }
                            .buttonStyle(.plain)
                            .task { if notice.id == app.notices.items.last?.id { await app.moreNotices() } }
                    }
                }
            }
        }
        .background(Palette.page)
        .navigationTitle(Text("Notifications"))
        .toolbarTitleDisplayMode(.inlineLarge)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Mark all as read", systemImage: "checkmark") { Task { await app.markAllRead() } }
                    .disabled(app.notices.items.allSatisfy(\.read))
            }
        }
        .refreshable { await app.loadNotices() }
        .task { await app.loadNotices() }
    }
}

private struct NoticeRow: View {
    let notice: Notice

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Circle()
                .fill(notice.read ? .clear : Palette.link)
                .frame(width: 9, height: 9)
                .accessibilityLabel(notice.read ? Text(verbatim: "") : Text("Unread"))
                .accessibilityHidden(notice.read)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: notice.title).font(.body.weight(notice.read ? .regular : .semibold))
                Text(verbatim: [notice.detail, notice.on.time].compactMap(\.self).joined(separator: " · ")).font(.subheadline).foregroundStyle(Palette.quiet)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 13)
        .contentShape(.rect)
        .overlay(alignment: .bottom) { Palette.border.frame(height: 1) }
        .accessibilityElement(children: .combine)
    }
}
