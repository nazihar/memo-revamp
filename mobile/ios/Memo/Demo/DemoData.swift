#if DEBUG
import Foundation

extension DemoService {
    static func day(_ offset: Int, _ hour: Int = 9, _ minute: Int = 0) -> Date {
        let calendar = Calendar.current
        let day = calendar.date(byAdding: .day, value: offset, to: .now) ?? .now
        return calendar.date(bySettingHour: hour, minute: minute, second: 0, of: day) ?? day
    }

    static let people = [
        Person(id: "shirin-akter", name: "Shirin Akter", title: "Head of Risk, Head Office"),
        Person(id: "shirin-rahman", name: "Shirin Rahman", title: "Officer, Gulshan Branch"),
        Person(id: "kamal", name: "Kamal Hossain", title: "Head of General Services, Head Office"),
        Person(id: "rafiq", name: "Rafiq Ahmed", title: "Head of IT, Head Office"),
    ]

    static let waiting = [
        MemoRow(id: "generator", number: "GS/2026/0087", subject: "Branch generator replacement", author: "Kamal Hossain", line: .task(.approve, due: .overdue(days: 2))),
        MemoRow(id: "loan", number: "CR/2026/0142", subject: "Term loan, Delta Textiles", author: "Nadia Islam", line: .task(.recommend, due: .tomorrow)),
        MemoRow(id: "switch", number: "IT/2026/0031", subject: "Vendor for the card switch", author: "Rafiq Ahmed", line: .task(.opinion, due: .on(day(10)))),
        MemoRow(id: "review", number: "BR/2026/0064", subject: "Branch network risk review, Q3", line: .sentBack(by: "Shirin Akter", remark: "Add the Sylhet figures.", on: day(-1, 15))),
    ]

    static let ongoing = [
        MemoRow(id: "policy", number: "CR/2026/0139", subject: "Credit policy update for SMEs", line: .with("Shirin Akter", days: 2)),
        MemoRow(id: "khulna", number: "BR/2026/0071", subject: "New branch in Khulna", author: "Nadia Islam", line: .with("Head Office committee", days: nil)),
        MemoRow(id: "laptops", number: "IT/2026/0029", subject: "Laptop purchase, 40 units", author: "Rafiq Ahmed", line: .returned(to: "Rafiq Ahmed")),
    ]

    static let ended = [
        MemoRow(id: "audit", number: "AU/2026/0012", subject: "Annual audit plan", author: "Kamal Hossain", line: .ended(.approved, on: day(-1, 15, 20))),
        MemoRow(id: "cars", number: "GS/2026/0080", subject: "Car hire contract", author: "Rafiq Ahmed", line: .ended(.rejected, on: day(-4))),
        MemoRow(id: "office", number: "GS/2026/0077", subject: "Office move, first floor", line: .ended(.withdrawn, on: day(-8))),
    ]

    static let oldLoan = MemoRow(id: "overdraft", number: "CR/2026/0038", subject: "Overdraft renewal, Delta Textiles", author: "Nadia Islam", line: .ended(.approved, on: day(-241)))

    static func offline(_ rows: [MemoRow]) -> [MemoRow] {
        let saved: [String: SavedCopy] = ["loan": .saved(document: true, files: 3), "generator": .saved(document: true, files: 0)]
        let marked = rows.map { row in
            var row = row
            row.saved = saved[row.id] ?? .notOpened
            return row
        }
        return marked.filter { $0.saved != .notOpened } + marked.filter { $0.saved == .notOpened }
    }

    static let notices = [
        Notice(id: "n1", title: "Memo CR/2026/0142 is waiting for your approval", detail: "Term loan, Delta Textiles", on: day(0, 9, 30), read: false, memo: "loan"),
        Notice(id: "n2", title: "Memo BR/2026/0064 was returned to you", detail: "Branch network risk review, Q3", on: day(0, 8, 5), read: false, memo: "review"),
        Notice(id: "n3", title: "Memo GS/2026/0087 is overdue", detail: "Branch generator replacement", on: day(-1, 17), read: true, memo: "generator"),
        Notice(id: "n4", title: "Memo CR/2026/0139 was approved", detail: "Credit policy update for SMEs", on: day(-1, 14, 15), read: true, memo: "policy"),
    ]

    private static let underMore: [Action] = [.reject, .sendBack, .ask, .askOpinions, .forward, .delegate, .declareInterest]

    private static let paper = FileVersion(file: "paper", version: "1")

    static func memos(taken: Bool = false) -> [Memo] {
        [
            Memo(
                id: "loan", number: "CR/2026/0142", subject: "Term loan, Delta Textiles",
                state: .inReview(due: .tomorrow), author: "Nadia Islam", unit: "Credit Division", pages: 4, version: 2, document: paper,
                attachments: [
                    Attachment(id: "valuation", name: "Valuation of land and buildings", kind: .pdf, bytes: 1_200_000),
                    Attachment(id: "cash", name: "Cash flow 2024 to 2026", kind: .excel, bytes: 310_000),
                    Attachment(id: "factory", name: "Factory, east side", kind: .picture, bytes: 2_400_000),
                ],
                hiddenAttachments: 1,
                notes: [
                    Note(id: "4", round: 2, by: "Kamal Hossain", what: .recommended, on: day(-1, 16, 12), text: "Cover must be restored before the first payment."),
                    Note(id: "3", round: 2, by: "Nadia Islam", what: .sentAgain, on: day(-2, 11, 5), text: "The new valuation is attached."),
                    Note(id: "2", round: 1, by: "Kamal Hossain", what: .returned, on: day(-5, 14, 40), text: "Please attach the new valuation of the land and buildings.", corrected: true),
                    Note(id: "5", round: 1, by: "Kamal Hossain", what: .note, on: day(-5, 15, 2), text: "Only the valuation of the land is needed.", correction: true, reason: "The buildings are not part of the security"),
                    Note(id: "1", round: 1, by: "Nadia Islam", what: .submitted, on: day(-7, 9, 20), text: nil),
                ],
                remarks: 3,
                steps: taken ? [] : [
                    Step(id: "1", name: "Kamal Hossain", state: .recommended(day(-1, 16, 12))),
                    Step(id: "2", name: "Farhana Rahman", state: .yourTurn(step: 2, of: 3)),
                    Step(id: "3", name: "Shirin Akter", state: .next),
                ],
                latestRemark: taken ? nil : .init(by: "Kamal Hossain", text: "Cover must be restored before the first payment."),
                actions: taken ? [] : [.return, .recommend] + underMore, next: "Shirin Akter",
                earlier: [people[2], Person(id: "tanvir", name: "Tanvir Ahmed", title: "Credit officer")]
            ),
            Memo(
                id: "generator", number: "GS/2026/0087", subject: "Branch generator replacement",
                state: .inReview(due: .overdue(days: 2)), author: "Kamal Hossain", unit: "General Services", pages: 4, version: 1, document: paper,
                attachments: [Attachment(id: "survey", name: "Site survey.zip", kind: .other, bytes: 5_300_000)],
                notes: [Note(id: "1", round: 1, by: "Kamal Hossain", what: .submitted, on: day(-6, 10), text: nil)],
                steps: [Step(id: "1", name: "Farhana Rahman", state: .yourTurn(step: 1, of: 1))],
                actions: [.return, .approve] + underMore.filter { $0 != .sendBack }
            ),
            Memo(
                id: "switch", number: "IT/2026/0031", subject: "Vendor for the card switch",
                state: .inReview(due: .on(day(10))), author: "Rafiq Ahmed", unit: "IT Division", pages: 6, version: 1, document: paper,
                attachments: [
                    Attachment(id: "offers", name: "Offers compared", kind: .excel, bytes: 88000),
                    Attachment(id: "contract", name: "Support contract", kind: .pdf, bytes: 420_000),
                ],
                notes: [Note(id: "1", round: 1, by: "Rafiq Ahmed", what: .submitted, on: day(-3, 13), text: nil)],
                question: .init(by: "Kamal Hossain", text: "Is the support contract long enough?"),
                actions: [.opinion, .declareInterest]
            ),
            Memo(
                id: "review", number: "BR/2026/0064", subject: "Branch network risk review, Q3",
                state: .returned(.init(by: "Shirin Akter", remark: "Add the Sylhet figures.", on: day(-1, 15))),
                author: "Farhana Rahman", unit: "Credit Division", pages: 9, version: 1, document: paper,
                attachments: [Attachment(id: "map", name: "Branches on the map", kind: .picture, bytes: 900_000)],
                notes: [
                    Note(id: "2", round: 1, by: "Shirin Akter", what: .returned, on: day(-1, 15), text: "Add the Sylhet figures."),
                    Note(id: "1", round: 1, by: "Farhana Rahman", what: .submitted, on: day(-4, 12), text: nil),
                ],
                remarks: 1, actions: [.withdraw, .resubmit], next: "Shirin Akter"
            ),
            Memo(
                id: "policy", number: "CR/2026/0139", subject: "Credit policy update for SMEs",
                state: .inReview(due: nil), author: "Farhana Rahman", unit: "Credit Division", pages: 4, version: 3, document: paper,
                notes: [Note(id: "1", round: 1, by: "Farhana Rahman", what: .submitted, on: day(-2, 9), text: nil)],
                steps: [Step(id: "1", name: "Shirin Akter", state: .theirTurn(step: 1, of: 1))]
            ),
            Memo(
                id: "audit", number: "AU/2026/0012", subject: "Annual audit plan",
                state: .ended(.approved, on: day(-1, 15, 20)), author: "Kamal Hossain", unit: "Internal Audit", pages: 12, version: 3, document: paper,
                attachments: [Attachment(id: "calendar", name: "Audit calendar", kind: .pdf, bytes: 260_000)],
                notes: [
                    Note(id: "2", round: 1, by: "Shirin Akter", what: .approved, on: day(-1, 15, 20), text: "Agreed."),
                    Note(id: "1", round: 1, by: "Kamal Hossain", what: .submitted, on: day(-9), text: nil),
                ],
                remarks: 4, hasRecord: true
            ),
        ]
    }
}
#endif
