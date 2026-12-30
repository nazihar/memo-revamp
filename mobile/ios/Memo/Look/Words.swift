import Foundation
import SwiftUI

// The words of the app. They follow the web's messages (web/src/i18n/messages/en.json) and the approved boards, and the
// Android app uses the same ones.

extension Due {
    /// On its own, for example in a list.
    var words: LocalizedStringResource {
        switch self {
        case let .overdue(days): "Overdue \(days) days"
        case .today: "Due today"
        case .tomorrow: "Due tomorrow"
        case let .on(date): "Due \(date.dayAndMonth)"
        }
    }

    /// Inside a line of other words.
    var wordsInLine: LocalizedStringResource {
        switch self {
        case let .overdue(days): "overdue \(days) days"
        case .today: "due today"
        case .tomorrow: "due tomorrow"
        case let .on(date): "due \(date.dayAndMonth)"
        }
    }
}

extension TaskKind {
    var words: LocalizedStringResource {
        switch self {
        case .approve: "Approve"
        case .recommend: "Recommend"
        case .opinion: "Give opinion"
        case .answer: "Answer"
        }
    }
}

extension Outcome {
    var words: LocalizedStringResource {
        switch self {
        case .approved: "Approved"
        case .rejected: "Rejected"
        case .withdrawn: "Withdrawn"
        }
    }

    var tone: Palette.Tone {
        switch self {
        case .approved: .good
        case .rejected: .danger
        case .withdrawn: .neutral
        }
    }

    var icon: String? {
        switch self {
        case .approved: "checkmark.circle"
        case .rejected: "xmark.circle"
        case .withdrawn: nil
        }
    }
}

extension MemoSection {
    var words: LocalizedStringResource {
        switch self {
        case .waiting: "Waiting for you"
        case .ongoing: "Ongoing"
        case .ended: "Ended"
        }
    }
}

extension Tab {
    var words: LocalizedStringResource {
        switch self {
        case .memos: "Memos"
        case .notifications: "Notifications"
        case .you: "You"
        }
    }

    var icon: String {
        switch self {
        case .memos: "tray"
        case .notifications: "bell"
        case .you: "person"
        }
    }
}

extension Action {
    var words: LocalizedStringResource {
        switch self {
        case .approve: "Approve"
        case .recommend: "Recommend"
        case .return: "Return"
        case .opinion: "Give your opinion"
        case .answer: "Answer"
        case .reject: "Reject"
        case .sendBack: "Send back"
        case .ask: "Ask a question"
        case .askOpinions: "Ask for opinions"
        case .forward: "Forward"
        case .delegate: "Delegate"
        case .declareInterest: "Declare an interest"
        case .withdraw: "Withdraw"
        case .resubmit: "Resubmit"
        }
    }

    /// The button that sends it, when it differs from the action's name.
    var press: LocalizedStringResource {
        switch self {
        case .ask, .askOpinions: "Ask"
        case .declareInterest: "Declare"
        default: words
        }
    }

    var hint: LocalizedStringResource? {
        switch self {
        case .reject: "Ends the memo"
        case .sendBack: "To an earlier approver in this round"
        case .ask: "The initiator answers before you decide"
        case .askOpinions: "Others advise; you still decide"
        case .forward: "Hand the decision to someone else"
        case .delegate: "Someone acts for you on this memo"
        case .declareInterest: "You can no longer approve this memo"
        default: nil
        }
    }

    var icon: String {
        switch self {
        case .approve, .recommend: "checkmark"
        case .return: "arrowshape.turn.up.backward"
        case .opinion, .answer: "text.bubble"
        case .reject: "xmark.circle"
        case .sendBack: "arrow.uturn.backward"
        case .ask: "questionmark.bubble"
        case .askOpinions: "bubble.left.and.bubble.right"
        case .forward: "arrowshape.turn.up.forward"
        case .delegate: "person.badge.clock"
        case .declareInterest: "hand.raised"
        case .withdraw: "xmark"
        case .resubmit: "arrow.up"
        }
    }

    func title(_ memo: Memo) -> LocalizedStringResource {
        switch self {
        case .approve: "Approve \(memo.number)"
        case .recommend: "Recommend \(memo.number)"
        case .return: "Return to \(memo.author)?"
        case .opinion: "Your opinion on \(memo.number)"
        case .answer: "Your answer on \(memo.number)"
        case .reject: "Reject \(memo.number)?"
        case .sendBack: "Send \(memo.number) back"
        case .ask: "Ask \(memo.author)"
        case .askOpinions: "Ask for opinions"
        case .forward: "Forward \(memo.number)"
        case .delegate: "Delegate \(memo.number)"
        case .declareInterest: "Declare an interest"
        case .withdraw: "Withdraw \(memo.number)?"
        case .resubmit: "Resubmit \(memo.number)?"
        }
    }

    func lead(_ memo: Memo) -> LocalizedStringResource {
        switch self {
        case .approve, .recommend:
            if let next = memo.next {
                "Document version \(memo.version). It goes to \(next) next."
            } else {
                "Document version \(memo.version)."
            }
        case .return: "They can change it and send it again."
        case .opinion, .answer: "It goes on the note sheet. \(memo.question?.by ?? "") still decides."
        case .reject: "This ends the memo. It cannot be sent again."
        case .sendBack: "The step you choose runs again, and the steps after it too."
        case .ask: "They answer before you decide."
        case .askOpinions: "Others advise; you still decide."
        case .forward: "The person you choose holds the step instead of you."
        case .delegate: "The person you choose acts for you on this memo."
        case .declareInterest: "You can no longer approve this memo."
        case .withdraw: "This ends the approval for good."
        case .resubmit: "It goes to the approvers again."
        }
    }

    var remarkLabel: LocalizedStringResource {
        switch self {
        case .approve, .recommend: "Remark (optional)"
        case .return: "What needs to change"
        case .opinion: "Your opinion"
        case .answer: "Your answer"
        case .reject: "Reason"
        case .ask: "Your question"
        case .declareInterest: "Your interest"
        default: "Remark"
        }
    }

    var placeholder: LocalizedStringResource {
        switch self {
        case .return: "What needs to change…"
        case .opinion: "Your opinion…"
        case .answer: "Your answer…"
        case .reject: "Why it is rejected…"
        case .sendBack: "Why it needs another look…"
        case .ask: "Your question…"
        case .askOpinions: "What you want their view on…"
        case .forward: "Why you are handing it on…"
        case .delegate: "Anything they should know…"
        case .declareInterest: "Your interest in this memo…"
        default: "Add a remark for the note sheet…"
        }
    }

    func confirmReason(_ number: String) -> String {
        self == .approve
            ? String(localized: "Confirm it is you to approve \(number)")
            : String(localized: "Confirm it is you to recommend \(number)")
    }

    func press(with kind: Biometrics.Kind) -> LocalizedStringResource {
        switch (self, kind) {
        case (.approve, .face): "Approve with Face ID"
        case (.approve, .touch): "Approve with Touch ID"
        case (.recommend, .face): "Recommend with Face ID"
        case (.recommend, .touch): "Recommend with Touch ID"
        default: press
        }
    }

    var unsentWords: LocalizedStringResource {
        switch self {
        case .approve: "Your approval was not confirmed."
        case .recommend: "Your recommendation was not confirmed."
        default: "What you sent was not confirmed."
        }
    }
}

extension Receipt {
    var title: LocalizedStringResource {
        switch action {
        case .approve: "Approved"
        case .recommend: "Recommended"
        case .return: "Returned"
        case .opinion: "Opinion given"
        case .answer: "Answered"
        case .reject: "Rejected"
        case .sendBack: "Sent back"
        case .ask: "Question sent"
        case .askOpinions: "Asked for opinions"
        case .forward: "Forwarded"
        case .delegate: "Delegated"
        case .declareInterest: "Interest declared"
        case .withdraw: "Withdrawn"
        case .resubmit: "Resubmitted"
        }
    }

    var line: LocalizedStringResource {
        if let nowWith, action == .opinion || action == .answer { return "\(nowWith) can read it on the note sheet of \(number)." }
        if let nowWith { return "\(number) is now with \(nowWith)." }
        return switch action {
        case .approve: "\(number) is approved."
        case .reject: "\(number) is rejected."
        case .withdraw: "\(number) is withdrawn."
        default: "\(number) is on its way."
        }
    }
}

extension ConnectError {
    /// Under the address. The other two have a page of their own.
    var words: LocalizedStringResource? {
        switch self {
        case .notAnAddress: "Type the address you use on the web, for example memo.example.org."
        case .unreachable: "We could not reach this address. Check it and your connection, then try again."
        case .notMemo: "This address is not Memo & Meetings. Check it with your administrator."
        case .suspended: "Your organisation’s account is suspended. Ask your administrator."
        case .cancelled, .appTooOld: nil
        }
    }
}

extension Note.What {
    /// Decisions carry a badge; the author's own steps are said in words.
    var badge: (LocalizedStringResource, String, Palette.Tone)? {
        switch self {
        case .recommended: ("Recommended", "checkmark", .good)
        case .approved: ("Approved", "checkmark", .good)
        case .returned: ("Returned", "arrow.uturn.backward", .warn)
        case .submitted, .sentAgain: nil
        }
    }

    var words: LocalizedStringResource? {
        switch self {
        case .submitted: "submitted it"
        case .sentAgain: "sent it again"
        default: nil
        }
    }
}

extension Attachment.Kind {
    var words: LocalizedStringResource {
        switch self {
        case .pdf: "PDF"
        case .word: "Word"
        case .excel: "Excel"
        case .picture: "Picture"
        case .other: "File"
        }
    }

    var icon: String {
        switch self {
        case .pdf, .word, .other: "doc.text"
        case .excel: "tablecells"
        case .picture: "photo"
        }
    }
}

/// "this iPhone" or "this iPad", where the text names the device.
enum Device {
    static var isTablet: Bool { UIDevice.current.userInterfaceIdiom == .pad }
}

extension Date {
    /// "20 Nov", in the order of the person's region.
    var dayAndMonth: String { formatted(.dateTime.day().month(.abbreviated)) }

    /// "Yesterday" or "8 November".
    func day(inSentence: Bool = false) -> String {
        let formatter = DateFormatter()
        formatter.formattingContext = inSentence ? .middleOfSentence : .standalone
        if Calendar.current.isDateInToday(self) || Calendar.current.isDateInYesterday(self) {
            formatter.dateStyle = .medium
            formatter.doesRelativeDateFormatting = true
        } else {
            formatter.setLocalizedDateFormatFromTemplate("dMMMM")
        }
        return formatter.string(from: self)
    }

    /// "Yesterday, 4:12 PM".
    func dayAndTime(inSentence: Bool = false) -> String {
        "\(day(inSentence: inSentence)), \(time)"
    }

    var time: String { formatted(date: .omitted, time: .shortened) }
}
