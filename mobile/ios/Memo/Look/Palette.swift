import SwiftUI
import UIKit

/// The web's colours and what they mean: green approves, amber warns, red is overdue or ends something, blue informs.
/// Light and dark values are the ones in docs/design/web-ui/tools/tokens.css.
enum Palette {
    static let page = pair(0xFFFFFF, 0x09090B)
    static let card = pair(0xFFFFFF, 0x121214)
    static let desk = pair(0xEDEDED, 0x1C1C1F)
    static let text = pair(0x0A0A0A, 0xFAFAFA)
    static let quiet = pair(0x5C5C5C, 0xA1A1AA)
    static let border = pair(0xE5E5E5, 0x27272A)
    static let strongBorder = pair(0xD4D4D4, 0x3F3F46)
    static let chip = pair(0xE5E5E5, 0x2E2E33)
    static let primary = pair(0x171717, 0xFAFAFA)
    static let onPrimary = pair(0xFAFAFA, 0x09090B)
    static let approve = pair(0x15803D, 0x15803D)
    static let approved = pair(0x15803D, 0x4ADE80)
    static let link = pair(0x1D4ED8, 0x60A5FA)
    /// Behind the searched words.
    static let found = pair(0xFEF08A, 0x713F12)

    struct Tone {
        let text: Color
        let fill: Color
        let border: Color

        static let neutral = Tone(text: pair(0x262626, 0xF4F4F5), fill: pair(0xF3F3F3, 0x232327), border: pair(0xDCDCDC, 0x3F3F46))
        static let info = Tone(text: pair(0x1D4ED8, 0x60A5FA), fill: pair(0xEFF6FF, 0x151F2C), border: pair(0xBFDBFE, 0x1E3A5F))
        static let good = Tone(text: pair(0x166534, 0x4ADE80), fill: pair(0xF0FDF4, 0x112319), border: pair(0xBBF7D0, 0x1C492E))
        static let warn = Tone(text: pair(0x92400E, 0xFBBF24), fill: pair(0xFFFBEB, 0x261F0E), border: pair(0xFCD34D, 0x524012))
        static let danger = Tone(text: pair(0xB91C1C, 0xF87171), fill: pair(0xFEF2F2, 0x261517), border: pair(0xFECACA, 0x51282A))
    }

    private static func pair(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? hex(dark) : hex(light) })
    }

    private nonisolated static func hex(_ value: UInt32) -> UIColor {
        UIColor(
            red: CGFloat(value >> 16 & 0xFF) / 255,
            green: CGFloat(value >> 8 & 0xFF) / 255,
            blue: CGFloat(value & 0xFF) / 255,
            alpha: 1
        )
    }
}
