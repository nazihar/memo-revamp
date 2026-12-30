import Foundation
@testable import Memo
import Testing

struct NoticeWordsTests {
    private let words = NoticeWords.fromTheWeb

    @Test func theFormatFillsNamesChoicesAndCounts() {
        let message = "{who} sent {count, plural, =0 {nothing} one {# memo} other {# memos}} {how, select, MAIL {by {who}} other {somehow}}."
        #expect(MessageFormat.fill(message, ["who": "Ali", "count": "0", "how": "MAIL"]) == "Ali sent nothing by Ali.")
        #expect(MessageFormat.fill(message, ["who": "Ali", "count": "1", "how": "?"]) == "Ali sent 1 memo somehow.")
        #expect(MessageFormat.fill(message, ["who": "Ali", "count": "12"]) == "Ali sent 12 memos somehow.")
    }

    /// The server's list and the web's sentences are in this repository, so a kind that the app cannot say fails here.
    @Test func everyKindOfNotificationHasASentence() throws {
        let root = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../..").standardized
        let folder = root.appending(path: "backend/src/main")
        let file = try #require(FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil)?.compactMap { $0 as? URL }.first { $0.lastPathComponent == "Notifications.kt" })
        let source = try String(contentsOf: file, encoding: .utf8)
        let start = try #require(source.range(of: "enum class NotificationKind"))
        let kinds = source[start.upperBound...].prefix { $0 != "}" }.matches(of: /(?m)^\s{4}([A-Z][A-Z_]+)\((.*)/)
            .filter { !$0.2.contains("inApp = false") }.map { String($0.1) }
        #expect(kinds.count > 20)
        for kind in kinds {
            #expect(words.sentences[NoticeWords.key(kind)] != nil, "\(kind) has no sentence")
            #expect(!words.title(kind, [:]).contains("{"))
        }
    }

    @Test func whatTheServerCallsOtherwiseIsSaidAsOnTheWeb() {
        let agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36"
        #expect(words.title("SIGN_IN_ALERT", ["device": agent]).contains("Chrome on Windows"))
        #expect(words.title("SIGN_IN_ALERT", [:]) == words.sentences["signInAlertUnknown"])
        #expect(words.title("A_NEW_KIND", [:]) == words.sentences["unknown"])
    }
}
