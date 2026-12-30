#if DEBUG
import UIKit

/// Files for the made-up memos, drawn here so that no sample document has to be kept in the repository.
enum DemoFiles {
    static let proposal: Data = {
        let page = CGRect(x: 0, y: 0, width: 420, height: 594)
        let body = UIFont(name: "TimesNewRomanPSMT", size: 13) ?? .systemFont(ofSize: 13)
        let bold = UIFont(name: "TimesNewRomanPS-BoldMT", size: 17) ?? .boldSystemFont(ofSize: 17)
        let texts = [
            ("Credit proposal: Term loan, Delta Textiles", "A term loan of BDT 60 million for five years, to buy new spinning machines. Security cover is 104% on the values of March 2026; it must be restored to 120% before the first payment.\n\nThe company has banked with us since 2014 and has met every payment on time.\n\nThe loan is repaid in 54 equal monthly instalments after a six-month grace period."),
            ("The company", "Delta Textiles spins cotton yarn for the local market and employs 640 people at one site."),
            ("Security", "The land and the buildings of the factory were valued again in October 2026. The report is attached."),
            ("What is asked", "Approval of the loan on the terms of page 1."),
        ]
        return UIGraphicsPDFRenderer(bounds: page).pdfData { context in
            for (index, (title, text)) in texts.enumerated() {
                context.beginPage()
                title.draw(in: CGRect(x: 36, y: 40, width: 348, height: 60), withAttributes: [.font: bold])
                text.draw(in: CGRect(x: 36, y: 92, width: 348, height: 420), withAttributes: [.font: body])
                "\(index + 1)".draw(at: CGPoint(x: 206, y: 556), withAttributes: [.font: body])
            }
        }
    }()

    static let signature: Data = {
        let size = CGSize(width: 220, height: 62)
        return UIGraphicsImageRenderer(size: size).pngData { _ in
            let path = UIBezierPath()
            path.move(to: CGPoint(x: 12, y: 52))
            for (end, one, two) in [
                (CGPoint(x: 48, y: 10), CGPoint(x: 24, y: 28), CGPoint(x: 40, y: 4)),
                (CGPoint(x: 32, y: 56), CGPoint(x: 56, y: 16), CGPoint(x: 26, y: 54)),
                (CGPoint(x: 64, y: 24), CGPoint(x: 38, y: 58), CGPoint(x: 52, y: 22)),
                (CGPoint(x: 68, y: 50), CGPoint(x: 76, y: 26), CGPoint(x: 58, y: 48)),
                (CGPoint(x: 98, y: 32), CGPoint(x: 78, y: 52), CGPoint(x: 90, y: 26)),
                (CGPoint(x: 108, y: 46), CGPoint(x: 106, y: 38), CGPoint(x: 96, y: 48)),
                (CGPoint(x: 168, y: 24), CGPoint(x: 120, y: 44), CGPoint(x: 148, y: 18)),
                (CGPoint(x: 206, y: 26), CGPoint(x: 188, y: 30), CGPoint(x: 190, y: 32)),
            ] { path.addCurve(to: end, controlPoint1: one, controlPoint2: two) }
            path.lineWidth = 3
            path.lineCapStyle = .round
            path.lineJoinStyle = .round
            UIColor(red: 0.12, green: 0.23, blue: 0.54, alpha: 1).setStroke()
            path.stroke()
        }
    }()

    static let picture: Data = UIGraphicsImageRenderer(size: CGSize(width: 800, height: 500)).pngData { context in
        UIColor(red: 0.80, green: 0.88, blue: 0.95, alpha: 1).setFill()
        context.fill(CGRect(x: 0, y: 0, width: 800, height: 500))
        UIColor(red: 0.55, green: 0.58, blue: 0.62, alpha: 1).setFill()
        context.fill(CGRect(x: 120, y: 200, width: 560, height: 220))
        UIColor(red: 0.42, green: 0.52, blue: 0.40, alpha: 1).setFill()
        context.fill(CGRect(x: 0, y: 420, width: 800, height: 80))
    }
}
#endif
