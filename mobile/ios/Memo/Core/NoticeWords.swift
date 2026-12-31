import Foundation
@preconcurrency import MemoCore

/// The sentence of each kind of notification: the web's own (`notificationKinds.*`), put into the app as it is built.
struct NoticeWords {
    static let fromTheWeb: NoticeWords = {
        let file = Bundle.main.url(forResource: "notification-words", withExtension: "json")
        let words = file.flatMap { try? Data(contentsOf: $0) }.flatMap { try? JSONDecoder().decode([String: String].self, from: $0) }
        return NoticeWords(sentences: words ?? [:])
    }()

    let sentences: [String: String]

    func notice(_ item: AppNotification) -> Notice {
        Notice(id: item.id, title: title(item.kind, item.params), detail: detail(item), on: item.createdAt.date, read: item.read, memo: item.memoId)
    }

    func title(_ kind: String, _ given: [String: String]) -> String {
        var values = given.mapValues(Self.withDays)
        // Where the web gives a value another name than the server does.
        switch kind {
        case "SIGN_IN_ALERT":
            values["device"] = Self.device(given["device"])
            if values["device"] == nil { return sentence("signInAlertUnknown", values) }
        case "MEMO_MEETING_ASKED": values["person"] = values["committee"]
        default: break
        }
        if let closes = given["closesAt"].flatMap({ try? Date($0, strategy: .iso8601) }) {
            values["closes"] = Self.closing(closes, zone: given["closes"]?.split(separator: " ").last.map(String.init))
        }
        return sentence(Self.key(kind), values)
    }

    private func sentence(_ key: String, _ values: [String: String]) -> String {
        (sentences[key] ?? sentences["unknown"]).map { MessageFormat.fill($0, values) } ?? String(localized: "Something changed in your account")
    }

    /// TASK_ASSIGNED is `taskAssigned`; the review rooms go without their first word.
    static func key(_ kind: String) -> String {
        let name = kind.hasPrefix("MEETING_ROOM_") ? String(kind.dropFirst("MEETING_".count)) : kind
        let words = name.lowercased().split(separator: "_")
        return words.enumerated().map { $0 == 0 ? String($1) : $1.capitalized }.joined()
    }

    /// The second line: what the person may read now of what it is about, as on the web (`contextLine`).
    private func detail(_ item: AppNotification) -> String? {
        if item.kind == "SIGN_IN_ALERT" { return String(localized: "Check your devices") }
        guard let context = item.context else { return nil }
        if let excerpt = context.excerpt {
            return context.excerptBy.map { String(localized: "\($0): “\(excerpt)”") } ?? "“\(excerpt)”"
        }
        if let subject = context.subject { return subject }
        if let meeting = context.meeting { return context.startsAt.map { "\(meeting) · \($0.date.dayAndTime())" } ?? meeting }
        return context.actionTitle ?? context.unit
    }

    /// The server's days as people write them: "2026-12-28" is "28 Dec 2026"; a time after it stays.
    private static func withDays(_ value: String) -> String {
        let parts = value.split(separator: " ", maxSplits: 1)
        guard let first = parts.first, first.count == 10,
              let day = try? Date(String(first), strategy: Date.ISO8601FormatStyle(timeZone: .current).year().month().day())
        else { return value }
        return ([day.formatted(.dateTime.day().month(.abbreviated).year())] + parts.dropFirst().map(String.init)).joined(separator: ", ")
    }

    private static func closing(_ date: Date, zone: String?) -> String {
        var style = Date.FormatStyle.dateTime.weekday(.abbreviated).day().month(.abbreviated).hour().minute()
        if let zone = zone.flatMap(TimeZone.init(identifier:)) {
            style.timeZone = zone
            style = style.timeZone(.specificName(.short))
        }
        return date.formatted(style)
    }

    /// "Firefox on Windows" from what the browser calls itself, as on the web (`deviceLabel`).
    static func device(_ agent: String?) -> String? {
        guard let agent else { return nil }
        let browser = [("Edge", "Edg/"), ("Firefox", "Firefox/"), ("Chrome", "Chrome/"), ("Safari", "Safari/")].first { agent.contains($0.1) }?.0
        let systems = [("iOS", ["iPhone", "iPad"]), ("Android", ["Android"]), ("Windows", ["Windows"]), ("macOS", ["Mac OS X", "Macintosh"]), ("Linux", ["Linux"])]
        let system = systems.first { $0.1.contains(where: agent.contains) }?.0
        if let browser, let system { return String(localized: "\(browser) on \(system)") }
        return browser ?? system
    }
}

/// The part of ICU's message format that the web's catalog uses: `{name}`, and `select` and `plural` with choices that
/// can hold more of the same. Foundation has no public one.
enum MessageFormat {
    static func fill(_ message: String, _ values: [String: String]) -> String {
        var rest = Substring(message)
        return text(&rest, values, count: nil)
    }

    /// Up to the end, or to the brace that closes the choice this text is in.
    private static func text(_ rest: inout Substring, _ values: [String: String], count: String?) -> String {
        var out = ""
        while let next = rest.first, next != "}" {
            rest.removeFirst()
            switch next {
            case "{": out += argument(&rest, values, count: count)
            case "#": out += count ?? "#"
            default: out.append(next)
            }
        }
        return out
    }

    private static func argument(_ rest: inout Substring, _ values: [String: String], count: String?) -> String {
        let name = word(&rest, until: ",}")
        let value = values[name] ?? ""
        guard rest.popFirst() == "," else { return value }
        let plural = word(&rest, until: ",") == "plural"
        rest = rest.dropFirst()
        var choices: [String: String] = [:]
        while true {
            let choice = word(&rest, until: "{}")
            // Each is filled as it is read, which is how its end is found.
            guard rest.popFirst() == "{" else { break }
            choices[choice] = text(&rest, values, count: plural ? value : count)
            rest = rest.dropFirst()
        }
        let form = plural ? (choices["=\(value)"] != nil ? "=\(value)" : value == "1" ? "one" : "other") : value
        return choices[form] ?? choices["other"] ?? ""
    }

    private static func word(_ rest: inout Substring, until ends: String) -> String {
        let word = rest.prefix { !ends.contains($0) }
        rest = rest.dropFirst(word.count)
        return word.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
