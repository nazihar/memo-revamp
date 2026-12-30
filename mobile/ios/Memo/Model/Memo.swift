import Foundation

// What the screens show. The shared core works these out from the server's answers; the screens never decide on their
// own what a person may do, how late a memo is or who comes next.

struct Person: Identifiable, Hashable {
    let id: String
    let name: String
    /// Position and unit, for example "Head of Risk, Head Office".
    let title: String

    var initials: String {
        let words = name.split(separator: " ")
        return [words.first, words.count > 1 ? words.last : nil].compactMap { $0?.first.map(String.init) }.joined()
    }
}

enum Due: Hashable {
    case overdue(days: Int)
    case today
    case tomorrow
    case on(Date)
}

/// What a person is asked to do with a memo waiting for them.
enum TaskKind: Hashable {
    case approve, recommend, opinion, answer
}

nonisolated enum Outcome: Hashable {
    case approved, rejected, withdrawn
}

/// The saved copy of a memo on this device, shown when there is no connection.
enum SavedCopy: Hashable {
    case saved(files: Int)
    case notOpened
}

struct MemoRow: Identifiable, Hashable {
    enum Line: Hashable {
        case task(TaskKind, due: Due?)
        case sentBack(by: String, remark: String, on: Date)
        case with(String, days: Int?)
        case returned(to: String)
        case ended(Outcome, on: Date)
    }

    let id: String
    let number: String
    let subject: String
    /// Nobody when it is the person's own memo.
    var author: String?
    let line: Line
    var saved: SavedCopy?
}

enum MemoSection: Hashable, CaseIterable {
    case waiting, ongoing, ended
}

struct MemoList: Equatable {
    var rows: [MemoRow] = []
    /// The person's own memos on their way, shown when nothing is waiting.
    var ownInProgress: [MemoRow] = []
    var waitingCount = 0
    var offline = false
}

/// What a search found in one of the three lists.
struct Found: Equatable, Identifiable {
    let section: MemoSection
    let rows: [MemoRow]

    var id: MemoSection { section }
}

struct Step: Identifiable, Hashable {
    enum State: Hashable {
        case recommended(Date)
        case approved(Date)
        case yourTurn(step: Int, of: Int)
        case theirTurn(step: Int, of: Int)
        case next
        case later
    }

    let id: String
    let name: String
    let state: State
}

struct Attachment: Identifiable, Hashable {
    enum Kind: Hashable {
        case pdf, word, excel, picture, other
    }

    let id: String
    let name: String
    let kind: Kind
    let bytes: Int64
}

struct Note: Identifiable, Hashable {
    enum What: Hashable {
        case recommended, approved, returned, submitted, sentAgain
    }

    let id: String
    let round: Int
    let by: String
    let what: What
    let on: Date
    let text: String?
}

/// What goes on the memo when the person approves or recommends.
struct SignaturePreview: Hashable {
    let picture: Data?
    let name: String
    let title: String
}

struct Memo: Identifiable, Hashable {
    enum State: Hashable {
        case inReview(due: Due?)
        case returned(by: String, remark: String, on: Date)
        case ended(Outcome, on: Date)
    }

    let id: String
    let number: String
    let subject: String
    let state: State
    let author: String
    let unit: String
    let pages: Int
    let version: Int
    var attachments: [Attachment] = []
    /// Files the person's clearance does not cover: counted, never named.
    var hiddenAttachments = 0
    var notes: [Note] = []
    var remarks = 0
    var steps: [Step] = []
    var latestRemark: Remark?
    /// The question this person is asked, on a memo someone else decides.
    var question: Remark?
    /// What the server lets this person do now, in the order it is offered.
    var actions: [Action] = []
    /// Whether recommending or approving asks for a fresh confirmation (ADR-0036).
    var confirms = false
    var next: String?
    var signature: SignaturePreview?
    /// The memo type asks for a signature and the person has none yet.
    var signatureMissing = false
    /// The approved memo's signed copy can be read.
    var hasRecord = false
    /// The approvers of this round the memo can be sent back to.
    var earlier: [Person] = []

    struct Remark: Hashable {
        let by: String
        let text: String
    }
}

enum Action: Hashable, CaseIterable {
    case approve, recommend, `return`
    case opinion, answer
    case reject, sendBack, ask, askOpinions, forward, delegate, declareInterest
    case withdraw, resubmit

    /// The green button of a memo waiting for a decision.
    var advances: Bool { self == .approve || self == .recommend }

    /// How many people the action names.
    var people: ClosedRange<Int>? {
        switch self {
        case .sendBack, .forward, .delegate: 1 ... 1
        case .askOpinions: 1 ... 10
        default: nil
        }
    }

    var needsRemark: Bool {
        switch self {
        case .approve, .recommend, .delegate, .withdraw, .resubmit: false
        default: true
        }
    }

    /// Actions with a button of their own on the memo; the rest are under the ⋯ button.
    var hasButton: Bool {
        switch self {
        case .approve, .recommend, .return, .opinion, .answer, .withdraw, .resubmit: true
        default: false
        }
    }
}

/// One decision, as sent. The key is made at the first press and stays with it through every retry, so the server can
/// tell a retry from a second decision.
struct Decision: Hashable {
    let key: UUID
    let memo: String
    let action: Action
    let remark: String
    let people: [String]
}

/// The server's confirmation that a decision is on the record.
struct Receipt: Hashable {
    let action: Action
    let number: String
    let nowWith: String?
    let next: MemoRow?
}

/// Why the server did not accept a decision. Nothing was sent, and trying the same again would not help.
nonisolated enum Refusal: Hashable {
    /// Someone else acted first or there is a new version; the person can still decide.
    case changed
    case notYours(by: String, outcome: Outcome, on: Date)
}

struct Notice: Identifiable, Hashable {
    let id: String
    let title: String
    let detail: String
    let on: Date
    var read: Bool
    let memo: String?
}

struct Account: Hashable {
    let name: String
    let email: String
    let organisation: String
    let address: String
    let initials: String
}

struct SavedMemos: Equatable {
    var count: Int
    var bytes: Int64
    var days: Int
}
