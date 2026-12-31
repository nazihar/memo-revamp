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
    /// It ended earlier today.
    case overdueSince(Date)
    case overdue(days: Int)
    case today(Date)
    case tomorrow
    case inDays(Int)
    case on(Date)
}

/// What a person is asked to do with a memo waiting for them.
enum TaskKind: Hashable {
    case approve, recommend, opinion, answer
    /// Something this version of the app does not know.
    case other
}

nonisolated enum Outcome: Hashable {
    case approved, rejected, withdrawn, cancelled, closed, discarded
}

/// The saved copy of a memo on this device, shown when there is no connection.
enum SavedCopy: Hashable {
    case saved(document: Bool, files: Int)
    case notOpened
}

struct MemoRow: Identifiable, Hashable {
    enum Line: Hashable {
        case task(TaskKind, due: Due?)
        case sentBack(by: String, remark: String, on: Date)
        /// It waits for an administrator to give it to someone else.
        case blocked
        case with(String, days: Int?)
        case moving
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
    /// Not when the person's clearance no longer covers the memo.
    var canOpen = true
}

enum MemoSection: Hashable, CaseIterable {
    case waiting, ongoing, ended
}

struct MemoList: Equatable {
    var rows: [MemoRow] = []
    /// The person's own memos on their way, shown when nothing is waiting.
    var ownInProgress: [MemoRow] = []
    /// Only the first list knows it.
    var waitingCount: Int?
    var offline = false
    /// Asks for the rows after these.
    var next: String?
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
        case returned(Date)
        case rejected(Date)
        /// Done, in a way or at a time this version of the app does not know.
        case done
        case yourTurn(step: Int, of: Int)
        case theirTurn(step: Int, of: Int)
        case next
        case later
        /// The memo ended or went back before this step.
        case notReached
    }

    let id: String
    let name: String
    let state: State
}

/// One version of a file on the server.
struct FileVersion: Hashable {
    let file: String
    let version: String
}

/// What can be opened to read.
enum Reading: Hashable {
    case document
    /// The signed copy of a memo that has ended.
    case record
    case attachment(Attachment)
}

struct Attachment: Identifiable, Hashable {
    enum Kind: Hashable {
        case pdf, word, excel, picture, other
    }

    let id: String
    let name: String
    let kind: Kind
    let bytes: Int64
    var version: FileVersion?
}

struct Note: Identifiable, Hashable {
    nonisolated enum What: Hashable {
        case recommended, approved, returned, rejected, submitted, sentAgain, withdrew, recalled, answered, opinion, declaredInterest
        case sentBack, forwarded, delegated, asked, askedOpinions
        case committeeDecided
        /// Written on its own, not with a decision.
        case note
    }

    let id: String
    let round: Int
    let by: String
    let what: What
    let on: Date
    let text: String?
    /// Whom it was handed to or asked of.
    var to: String?
    var actingFor: String?
    /// A later note corrects this one: it no longer stands.
    var corrected = false
    /// It corrects an earlier note, for this reason.
    var correction = false
    var reason: String?
}

/// What goes on the memo when the person approves.
struct SignaturePreview: Hashable {
    let picture: Data?
    let name: String
    let title: String
    var actingFor: String?
    /// Which signature the person was shown; it is sent with the decision.
    var id: String?
    /// The memo type asks for a signature and the person has none yet.
    var missing = false
}

struct Memo: Identifiable, Hashable {
    enum State: Hashable {
        case inReview(due: Due?)
        case returned(Returned?)
        case ended(Outcome, on: Date?)
        case draft
    }

    struct Returned: Hashable {
        let by: String
        let remark: String
        let on: Date
    }

    let id: String
    let number: String
    let subject: String
    let state: State
    let author: String
    let unit: String
    /// Nothing while the server is still counting them, or without a connection.
    let pages: Int?
    let version: Int
    var document: FileVersion?
    /// The task a decision of this person is made on.
    var task: String?
    /// When the copy saved on the device was read. It can be read again and not decided.
    var savedAt: Date?
    /// Others can act on it too: the person can take it, or give it back.
    var sharing: Sharing?

    enum Sharing: Hashable {
        case canClaim, canRelease
    }

    var offline: Bool { savedAt != nil }
    /// Something for the list under ⋯.
    var hasMore: Bool { sharing != nil || actions.contains { !$0.hasButton } }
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
    var next: String?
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

    /// Buttons first, in the order of the boards; then the list under ⋯.
    static let order: [Action] = [.return, .opinion, .answer, .recommend, .approve, .withdraw, .resubmit, .reject, .sendBack, .ask, .askOpinions, .forward, .delegate, .declareInterest]

    /// The green button of a memo waiting for a decision.
    var advances: Bool { self == .approve || self == .recommend }

    /// Puts the person's name and signature on the memo. A recommendation does not.
    var signs: Bool { self == .approve }

    /// How many people the action names.
    var people: ClosedRange<Int>? {
        switch self {
        case .sendBack, .ask, .forward, .delegate: 1 ... 1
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
    let key: String
    let memo: String
    let action: Action
    let remark: String
    /// The people it names; for "Send back", the step.
    let people: [String]
    var task: String?
    var signature: String?
    /// The newest entry on the note sheet when the person decided: what is newer happened meanwhile.
    var seen: Date?
    /// It was sent and no answer came: it may or may not have been recorded.
    var unconfirmed = false
}

/// The server's confirmation that a decision is on the record.
struct Receipt: Hashable {
    let action: Action
    let number: String
    let nowWith: String?
    /// The memo ended with it.
    var ended = false
    /// Comes a moment later, with the list read again.
    var next: MemoRow?
}

/// Why the server did not accept a decision. Nothing was sent, and trying the same again would not help.
nonisolated enum Refusal: Hashable {
    /// Someone else acted first or there is a new version; the person can still decide.
    case changed
    case notYours(Taken?)
    /// Someone has the document open to change it.
    case beingEdited
    /// The person's signature is not the one they were shown.
    case signatureChanged
    /// The memo type asks for a signature and the person has none.
    case signatureNeeded
    /// The server's own sentence.
    case said(String)

    struct Taken: Hashable {
        let by: String
        let what: Note.What
        let on: Date
    }
}

struct Notice: Identifiable, Hashable {
    let id: String
    let title: String
    /// What the person may read of it now.
    let detail: String?
    let on: Date
    var read: Bool
    let memo: String?
}

struct Notices: Equatable {
    var items: [Notice] = []
    var next: String?
}

struct Account: Hashable {
    let name: String
    let email: String
    let organisation: String
    let address: String
    let web: URL?

    var initials: String { Person(id: "", name: name, title: "").initials }
}

struct SavedMemos: Equatable {
    var count: Int
    var bytes: Int64
    var days: Int
}
