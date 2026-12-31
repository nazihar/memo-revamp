import SwiftUI

/// Shown only with the server's confirmation in hand.
struct DoneView: View {
    @Environment(AppModel.self) private var app
    let receipt: Receipt

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                Image(systemName: "checkmark.circle")
                    .font(.system(size: 66, weight: .light))
                    .foregroundStyle(Palette.approved)
                    .accessibilityHidden(true)
                Text(receipt.title).pageHeading()
                if let line = receipt.line { Text(line).foregroundStyle(Palette.quiet) }
                if let next = receipt.next {
                    Labelled(label: "Next for you") {
                        Button { app.finish(openNext: true) } label: { MemoRowLabel(row: next) }
                            .buttonStyle(.plain)
                            .background(Palette.card)
                            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.border))
                    }
                    .padding(.top, 40)
                }
            }
            .multilineTextAlignment(.center)
            .padding(.horizontal, 20)
            .padding(.top, 110)
            .frame(maxWidth: 480)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .safeAreaInset(edge: .bottom, spacing: 0) {
            BottomBar {
                Button("Back to memos") { app.finish(openNext: false) }.buttonStyle(.big(.plain))
                if receipt.next != nil {
                    Button("Open next") { app.finish(openNext: true) }.buttonStyle(.big(.primary))
                }
            }
        }
        .foregroundStyle(Palette.text)
        .background(Palette.page)
    }
}
