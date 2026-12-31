import Foundation
import Network

/// A server on this computer that answers as the API does, for as long as a test runs. What it was asked is kept.
final class StandIn {
    struct Asked {
        let call: String
        let headers: [String: String]
        let body: String
    }

    enum Reply {
        case json(String, status: Int = 200)
        case bytes(Data)
        /// The connection breaks after the server got the request.
        case lost
    }

    private(set) var asked: [Asked] = []
    private var answers: [String: (Asked) -> Reply] = [:]
    private let listener: NWListener
    private var port: UInt16 = 0

    var address: String { "http://localhost:\(port)" }

    init() async throws {
        listener = try NWListener(using: .tcp, on: .any)
        listener.newConnectionHandler = { connection in
            MainActor.assumeIsolated {
                connection.start(queue: .main)
                self.read(connection, Data())
            }
        }
        await withCheckedContinuation { ready in
            listener.stateUpdateHandler = { if $0 == .ready { ready.resume() } }
            listener.start(queue: .main)
        }
        port = listener.port?.rawValue ?? 0
        on("GET /api/v1/app/server", #"{"product":"memo","organisation":"Example Bank","clientId":"memo-app","redirectUri":"com.memo.app:/connected","authorizationPath":"/api/v1/app/oauth/authorize","tokenPath":"/api/v1/app/oauth/token","minimumAppVersion":"0.1"}"#)
        on("POST /api/v1/app/oauth/token", #"{"access_token":"access","refresh_token":"refresh","expires_in":600,"token_type":"DPoP"}"#)
        on("GET /api/v1/app/device", #"{"id":"d1","name":"Farhana's iPhone","biometricOn":false,"biometricAllowed":true,"savedMemoDays":7}"#)
        on("GET /api/v1/me", #"{"id":"me","displayName":"Farhana Rahman","email":"farhana@example.org","mfaEnrolled":true,"tenantAdmin":false}"#)
    }

    func stop() { listener.cancel() }

    func on(_ call: String, _ json: String) { answers[call] = { _ in .json(json) } }

    func on(_ call: String, _ answer: @escaping (Asked) -> Reply) { answers[call] = answer }

    func calls(_ call: String) -> [Asked] { asked.filter { $0.call == call } }

    private func read(_ connection: NWConnection, _ before: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 1 << 16) { data, _, ended, _ in
            MainActor.assumeIsolated {
                let all = before + (data ?? Data())
                if let request = Self.request(all) {
                    self.answer(request, connection)
                } else if !ended {
                    self.read(connection, all)
                }
            }
        }
    }

    /// Nothing until all of it has arrived.
    private static func request(_ data: Data) -> Asked? {
        guard let end = data.range(of: Data("\r\n\r\n".utf8)) else { return nil }
        let lines = String(decoding: data[..<end.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
        let headers = lines.dropFirst().reduce(into: [String: String]()) { all, line in
            let parts = line.split(separator: ":", maxSplits: 1)
            if parts.count == 2 { all[parts[0].lowercased()] = parts[1].trimmingCharacters(in: .whitespaces) }
        }
        let body = data[end.upperBound...]
        guard body.count >= Int(headers["content-length"] ?? "0") ?? 0 else { return nil }
        let first = lines[0].split(separator: " ")
        let path = first[1].split(separator: "?")[0]
        return Asked(call: "\(first[0]) \(path)", headers: headers, body: String(decoding: body, as: UTF8.self))
    }

    private func answer(_ request: Asked, _ connection: NWConnection) {
        asked.append(request)
        let missing = Reply.json(#"{"type":"urn:memo:problem:not-found","status":404}"#, status: 404)
        let (status, body): (Int, Data)
        switch answers[request.call]?(request) ?? missing {
        case let .json(text, code): (status, body) = (code, Data(text.utf8))
        case let .bytes(data): (status, body) = (200, data)
        case .lost: return connection.cancel()
        }
        let head = "HTTP/1.1 \(status) Answer\r\nContent-Length: \(body.count)\r\nConnection: close\r\n\r\n"
        connection.send(content: Data(head.utf8) + body, isComplete: true, completion: .contentProcessed { _ in connection.cancel() })
    }
}
