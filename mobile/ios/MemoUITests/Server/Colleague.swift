import CryptoKit
import Foundation

/// What `ci/e2e-stack.sh` made for the demo organisation's people.
struct Demo {
    let server: String
    let password: String
    let authenticator: String

    static func given() throws -> Demo {
        let given = ProcessInfo.processInfo.environment
        return try Demo(server: given["MEMO_SERVER"].orThrow(), password: given["MEMO_DEMO_PASSWORD"].orThrow(), authenticator: given["MEMO_DEMO_TOTP_SECRET"].orThrow())
    }
}

/// Someone's authenticator app (RFC 6238). The server takes the code of each half minute once, and the next one a little early.
@MainActor
final class Authenticator {
    private static var used: [String: Int] = [:]
    private static let step = 30.0

    static func code(for person: String, _ demo: Demo) async throws -> String {
        let step = max(Int(Date.now.timeIntervalSince1970 / Self.step), used[person, default: 0] + 1)
        used[person] = step
        let early = Double(step - 1) * Self.step + 1 - Date.now.timeIntervalSince1970
        if early > 0 { try await Task.sleep(for: .seconds(early)) } // Until the server's clock has reached it.
        let counter = withUnsafeBytes(of: UInt64(step).bigEndian) { Data($0) }
        let hash = Array(HMAC<Insecure.SHA1>.authenticationCode(for: counter, using: SymmetricKey(data: base32(demo.authenticator))))
        let at = Int(hash[19] & 0x0F)
        let number = hash[at ..< at + 4].reduce(0) { $0 << 8 | Int($1) } & 0x7FFF_FFFF
        return String(format: "%06d", number % 1_000_000)
    }

    private static func base32(_ text: String) -> Data {
        let alphabet = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567")
        var (bits, value, key) = (0, 0, Data())
        for letter in text {
            value = (value << 5 | (alphabet.firstIndex(of: letter) ?? 0)) & 0xFFFF
            bits += 5
            if bits >= 8 { bits -= 8; key.append(UInt8(truncatingIfNeeded: value >> bits)) }
        }
        return key
    }
}

/// Someone of the demo organisation at a computer: what the web does for them, over the same addresses.
@MainActor
final class Colleague {
    struct Refused: Error { let what: String }
    typealias Fields = [String: Any]

    let email: String
    private(set) var id = ""
    private let demo: Demo
    /// Keeps this person's cookies, in memory only.
    private let web = URLSession(configuration: .ephemeral)

    init(_ name: String, _ demo: Demo) async throws {
        email = "\(name)@demo.example"
        self.demo = demo
        try await call("POST", "/auth/login", ["email": email, "password": demo.password])
        try await call("POST", "/auth/mfa", ["code": Authenticator.code(for: email, demo)])
        id = try await (fields("GET", "/auth/session")["user"] as? Fields)?["id"] as? String ?? ""
    }

    func phones() async throws -> [String] { try await list("/me/app-devices").compactMap { $0["id"] as? String } }

    /// Takes every phone of theirs away, as on My security.
    func removePhones() async throws {
        for phone in try await phones() { try await call("DELETE", "/me/app-devices/\(phone)") }
    }

    /// Ends every other browser of theirs, as on My security.
    func signOutElsewhere() async throws {
        for session in try await list("/me/sessions") where session["current"] as? Bool != true {
            try await call("DELETE", "/me/sessions/\((session["id"] as? String).orThrow())")
        }
    }

    /// Writes a memo with a document and an attachment, and sends it to `approver`.
    func sendMemo(_ subject: String, to approver: Colleague, attachment: Data, pages: [String] = ["Version 1"]) async throws -> String {
        let type = try await list("/memo-types").first { $0["name"] as? String == "General memo" }?["id"] as? String
        let memo = try await (fields("POST", "/memos", ["subject": subject, "typeId": type.orThrow()])["id"] as? String).orThrow()
        try await upload("/files?purpose=memo.document&owner=\(memo)", "memo.docx", WordFile.with(pages))
        try await upload("/files?purpose=memo.attachment&owner=\(memo)", "annex.pdf", attachment)
        let version = try await self.memo(memo)["version"] as? Int
        try await call("PUT", "/memos/\(memo)/route", ["approvers": [approver.id]], version: version)
        try await call("POST", "/memos/\(memo)/submit", [:])
        return memo
    }

    /// Puts a new version in, and sends it again.
    func sendAgain(_ memo: String) async throws {
        let document = try await (self.memo(memo)["document"] as? Fields).orThrow()
        let file = try (document["fileId"] as? String).orThrow()
        try await upload("/files/\(file)/versions", "memo.docx", WordFile.with(["Version 2, with the annex"]), version: document["fileVersion"] as? Int)
        try await call("POST", "/memos/\(memo)/resubmit", [:])
    }

    /// Whether the signed copy can be read. The server makes it after the last decision.
    func hasRecord(_ memo: String) async throws -> Bool { try await self.memo(memo)["rendition"] as? String == "READY" }

    func status(of memo: String) async throws -> String? { try await self.memo(memo)["status"] as? String }

    private func memo(_ id: String) async throws -> Fields { try await fields("GET", "/memos/\(id)") }

    // MARK: The addresses

    private func fields(_ method: String, _ path: String, _ body: Fields? = nil) async throws -> Fields {
        try await (JSONSerialization.jsonObject(with: call(method, path, body)) as? Fields).orThrow()
    }

    private func list(_ path: String) async throws -> [Fields] {
        let all = try await JSONSerialization.jsonObject(with: call("GET", path))
        return try (all as? [Fields] ?? (all as? Fields)?["items"] as? [Fields]).orThrow()
    }

    @discardableResult
    private func call(_ method: String, _ path: String, _ body: Fields? = nil, version: Int? = nil) async throws -> Data {
        let json = try body.map { try JSONSerialization.data(withJSONObject: $0) }
        return try await send(method, path, json, version, body == nil ? [:] : ["Content-Type": "application/json"])
    }

    private func upload(_ path: String, _ name: String, _ bytes: Data, version: Int? = nil) async throws {
        _ = try await send("POST", path, bytes, version, ["Content-Type": "application/octet-stream", "Content-Disposition": "attachment; filename=\"\(name)\""])
    }

    private var token: String? {
        web.configuration.httpCookieStorage?.cookies?.first { $0.name == "XSRF-TOKEN" }?.value.removingPercentEncoding
    }

    private func send(_ method: String, _ path: String, _ body: Data?, _ version: Int?, _ more: [String: String]) async throws -> Data {
        var request = try URLRequest(url: URL(string: "\(demo.server)/api/v1\(path)").orThrow())
        request.httpMethod = method
        request.httpBody = body
        request.allHTTPHeaderFields = more
        request.setValue(UUID().uuidString, forHTTPHeaderField: "Idempotency-Key")
        if let version { request.setValue("\"\(version)\"", forHTTPHeaderField: "If-Match") }
        if method != "GET" {
            // Signing in takes the last one away.
            if token == nil { try await call("GET", "/auth/csrf") }
            request.setValue(token, forHTTPHeaderField: "X-XSRF-TOKEN")
        }
        let (answer, response) = try await web.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200 ..< 400).contains(status) else {
            throw Refused(what: "\(email): \(method) \(path) answered \(status) \(String(decoding: answer.prefix(500), as: UTF8.self))")
        }
        return answer
    }
}

/// The smallest Word document. Its words make each version's bytes different.
private enum WordFile {
    static func with(_ pages: [String]) -> Data {
        let text = pages.map { "<w:p><w:r><w:t>\($0)</w:t></w:r></w:p>" }.joined(separator: #"<w:p><w:r><w:br w:type="page"/></w:r></w:p>"#)
        let head = #"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"#
        let kinds = "application/vnd.openxmlformats"
        let schemas = "http://schemas.openxmlformats.org"
        return zip([
            ("[Content_Types].xml", head + #"<Types xmlns="\#(schemas)/package/2006/content-types"><Default Extension="rels" ContentType="\#(kinds)-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="\#(kinds)-officedocument.wordprocessingml.document.main+xml"/></Types>"#),
            ("_rels/.rels", head + #"<Relationships xmlns="\#(schemas)/package/2006/relationships"><Relationship Id="rId1" Type="\#(schemas)/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>"#),
            ("word/document.xml", head + #"<w:document xmlns:w="\#(schemas)/wordprocessingml/2006/main"><w:body>\#(text)</w:body></w:document>"#),
        ])
    }

    /// A zip file without compression; iOS has no call that makes one.
    private static func zip(_ files: [(name: String, text: String)]) -> Data {
        var (all, list) = (Data(), Data())
        for file in files {
            let (name, bytes, start) = (Data(file.name.utf8), Data(file.text.utf8), all.count)
            let size = UInt32(bytes.count)
            // Version 2.0, no flags, stored, 1 January 1980.
            let about = le(UInt16(20)) + le(UInt16(0)) + le(UInt16(0)) + le(UInt16(0)) + le(UInt16(33))
                + le(crc(bytes)) + le(size) + le(size) + le(UInt16(name.count)) + le(UInt16(0))
            all += le(UInt32(0x0403_4B50)) + about + name + bytes
            list += le(UInt32(0x0201_4B50)) + le(UInt16(20)) + about + Data(count: 10) + le(UInt32(start)) + name
        }
        let count = UInt16(files.count)
        return all + list + le(UInt32(0x0605_4B50)) + Data(count: 4) + le(count) + le(count) + le(UInt32(list.count)) + le(UInt32(all.count)) + Data(count: 2)
    }

    private static func le(_ number: some FixedWidthInteger) -> Data { withUnsafeBytes(of: number.littleEndian) { Data($0) } }

    private static func crc(_ bytes: Data) -> UInt32 {
        ~bytes.reduce(~UInt32(0)) { sum, byte in
            (0 ..< 8).reduce(sum ^ UInt32(byte)) { value, _ in value & 1 == 1 ? value >> 1 ^ 0xEDB8_8320 : value >> 1 }
        }
    }
}
