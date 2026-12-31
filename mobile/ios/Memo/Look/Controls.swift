import SwiftUI

struct BigButton: ButtonStyle {
    enum Kind {
        case primary, plain, approve, warn, danger
    }

    let kind: Kind
    var wide = true
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.medium))
            .multilineTextAlignment(.center)
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .frame(maxWidth: wide ? .infinity : nil, minHeight: 50)
            .foregroundStyle(text)
            .background(fill, in: shape)
            .overlay(shape.strokeBorder(border))
            .contentShape(shape)
            .opacity(enabled ? (configuration.isPressed ? 0.7 : 1) : 0.45)
    }

    private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: 12) }

    private var text: Color {
        switch kind {
        case .primary: Palette.onPrimary
        case .plain: Palette.text
        case .approve: .white
        case .warn: Palette.Tone.warn.text
        case .danger: Palette.Tone.danger.text
        }
    }

    private var fill: Color {
        switch kind {
        case .primary: Palette.primary
        case .plain, .danger: Palette.card
        case .approve: Palette.approve
        case .warn: Palette.Tone.warn.fill
        }
    }

    private var border: Color {
        switch kind {
        case .primary, .approve: .clear
        case .plain: Palette.strongBorder
        case .warn: Palette.Tone.warn.border
        case .danger: Palette.Tone.danger.border
        }
    }
}

extension ButtonStyle where Self == BigButton {
    static func big(_ kind: BigButton.Kind, wide: Bool = true) -> BigButton { BigButton(kind: kind, wide: wide) }
}

struct Badge: View {
    let text: LocalizedStringResource
    var icon: String?
    var tone = Palette.Tone.neutral

    var body: some View {
        HStack(spacing: 4) {
            if let icon { Image(systemName: icon).imageScale(.small).accessibilityHidden(true) }
            Text(text)
        }
        .font(.footnote.weight(.medium))
        .foregroundStyle(tone.text)
        .padding(.horizontal, 7)
        .padding(.vertical, 2)
        .background(tone.fill, in: .rect(cornerRadius: 6))
        .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(tone.border))
    }
}

/// A short message set apart from the page.
struct Banner: View {
    let icon: String
    let text: Text
    var tone = Palette.Tone.neutral

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Image(systemName: icon).accessibilityHidden(true)
            text.frame(maxWidth: .infinity, alignment: .leading)
        }
        .font(.subheadline)
        .foregroundStyle(tone.text)
        .padding(12)
        .background(tone.fill, in: .rect(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(tone.border))
        .accessibilityElement(children: .combine)
    }
}

/// Rows in one bordered box with lines between them.
struct Box<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        VStack(spacing: 0) {
            Group(subviews: content) { rows in
                ForEach(rows) { row in
                    row
                    if row.id != rows.last?.id { Divider().overlay(Palette.border) }
                }
            }
        }
        .background(Palette.card)
        .clipShape(.rect(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.border))
    }
}

struct BoxRow<Trailing: View>: View {
    let icon: String
    let title: Text
    var detail: Text?
    @ViewBuilder let trailing: Trailing
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        // With the largest text the words need the whole width.
        let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))
        layout {
            Image(systemName: icon)
                .font(.title3)
                .frame(minWidth: 26)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                title.font(.body.weight(.medium))
                if let detail { detail.font(.subheadline).foregroundStyle(Palette.quiet) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            trailing
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .frame(minHeight: 44)
        .contentShape(.rect)
    }
}

extension BoxRow where Trailing == EmptyView {
    init(icon: String, title: Text, detail: Text? = nil) {
        self.init(icon: icon, title: title, detail: detail) {}
    }
}

/// The arrow of a row that opens something. It turns round in a right-to-left layout.
struct Arrow: View {
    var body: some View {
        Image(systemName: "chevron.forward")
            .font(.footnote.weight(.semibold))
            .foregroundStyle(Palette.quiet)
            .accessibilityHidden(true)
    }
}

/// A page or a part of one that has only something to say.
struct Message<Buttons: View>: View {
    let icon: String
    let title: LocalizedStringResource
    let text: LocalizedStringResource
    var tint = Palette.quiet
    @ViewBuilder let buttons: Buttons

    var body: some View {
        VStack(spacing: 10) {
            Image(systemName: icon).font(.system(size: 44)).foregroundStyle(tint).accessibilityHidden(true)
            Text(title).pageHeading().padding(.top, 4)
            Text(text).foregroundStyle(Palette.quiet)
            buttons.padding(.top, 34)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: 320)
        .padding(.horizontal, 24)
        .padding(.vertical, 48)
        .frame(maxWidth: .infinity)
    }
}

extension Message where Buttons == EmptyView {
    init(icon: String, title: LocalizedStringResource, text: LocalizedStringResource, tint: Color = Palette.quiet) {
        self.init(icon: icon, title: title, text: text, tint: tint) {}
    }
}

/// A message on the whole screen, with its buttons at the bottom.
struct MessagePage<Buttons: View>: View {
    let icon: String
    let title: LocalizedStringResource
    let text: LocalizedStringResource
    @ViewBuilder let buttons: Buttons

    var body: some View {
        ScrollView {
            Message(icon: icon, title: title, text: text, tint: Palette.text)
                .containerRelativeFrame(.vertical, alignment: .center) { height, _ in max(height * 0.8, 320) }
        }
        .scrollBounceBehavior(.basedOnSize)
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 10) { buttons }
                .padding(16)
                .frame(maxWidth: 440)
                .frame(maxWidth: .infinity)
                .background(Palette.page)
        }
        .background(Palette.page)
    }
}

struct Labelled<Content: View>: View {
    let label: LocalizedStringResource
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.subheadline.weight(.semibold))
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct FieldFrame: ViewModifier {
    let focused: Bool
    var wrong = false

    func body(content: Content) -> some View {
        content
            .padding(12)
            .frame(minHeight: 48)
            .background(Palette.card, in: .rect(cornerRadius: 10))
            .overlay(
                RoundedRectangle(cornerRadius: 10)
                    .strokeBorder(wrong ? Palette.Tone.danger.text : focused ? Palette.link : Palette.strongBorder, lineWidth: focused && !wrong ? 2 : 1)
            )
    }
}

struct Initials: View {
    let text: String
    var size: CGFloat = 36

    var body: some View {
        Text(verbatim: text)
            .font(.system(size: size * 0.36, weight: .semibold))
            .frame(width: size, height: size)
            .background(Palette.chip, in: .circle)
            .accessibilityHidden(true)
    }
}

struct AppMark: View {
    var body: some View {
        Text(verbatim: "M")
            .font(.system(size: 30, weight: .bold))
            .foregroundStyle(Palette.onPrimary)
            .frame(width: 64, height: 64)
            .background(Palette.primary, in: .rect(cornerRadius: 16))
            .accessibilityHidden(true)
    }
}

/// Buttons that stay at the bottom of the screen; one above the other when the text is too large for a row.
struct BottomBar<Content: View>: View {
    var line = true
    @ViewBuilder let content: Content

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) { content }
            VStack(spacing: 10) { content }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity)
        .background(Palette.page)
        .overlay(alignment: .top) { if line { Divider().overlay(Palette.border) } }
    }
}

extension View {
    /// The heading of a page inside its content.
    func pageHeading() -> some View {
        font(.title2.weight(.bold)).accessibilityAddTraits(.isHeader)
    }
}
