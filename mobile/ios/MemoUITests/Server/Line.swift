import Foundation
import Network

/// The app's connection to the server at `port` on this computer, which can be cut. A simulator has no switch for that.
nonisolated final class Line: @unchecked Sendable {
    /// Everything below is touched on this queue only.
    private let queue = DispatchQueue(label: "line")
    private let server: NWEndpoint.Port
    private let door: NWListener
    private var open: [NWConnection] = []
    private var isCut = false
    private var losing: Data?

    init(to port: UInt16) throws {
        server = try NWEndpoint.Port(rawValue: port).orThrow()
        door = try NWListener(using: .tcp)
        door.newConnectionHandler = { [weak self] in self?.join($0) }
    }

    /// Opens the door; the address the app connects to.
    func address() async throws -> String {
        let ready = AsyncStream.makeStream(of: UInt16?.self)
        door.stateUpdateHandler = { [door] state in
            switch state {
            case .ready: ready.continuation.yield(door.port?.rawValue)
            case .failed, .cancelled: ready.continuation.finish()
            default: break
            }
        }
        door.start(queue: queue)
        var ports = ready.stream.makeAsyncIterator()
        let port = await ports.next()
        return try "http://localhost:\((port ?? nil).orThrow())"
    }

    func cut() { queue.sync { hangUp() } }

    func mend() { queue.sync { isCut = false } }

    /// The next request with these words in it reaches the server, whose answer never arrives; then the line is cut.
    func loseAnswer(to words: String) { queue.sync { losing = Data(words.utf8) } }

    func close() {
        cut()
        door.cancel()
    }

    private func hangUp() {
        isCut = true
        open.forEach { $0.cancel() }
        open = []
    }

    private func join(_ app: NWConnection) {
        if isCut { return app.cancel() }
        let there = NWConnection(host: "localhost", port: server, using: .tcp)
        open += [app, there]
        nonisolated(unsafe) var lost = false // On the queue, as all of this.
        for end in [app, there] { end.start(queue: queue) }
        pump(from: app, to: there) { [self] piece in
            if let words = losing, piece.range(of: words) != nil {
                losing = nil
                lost = true
            }
            return true
        }
        pump(from: there, to: app) { [self] _ in
            if lost { hangUp() }
            return !lost
        }
    }

    /// `passes` sees each piece before it goes on.
    private func pump(from: NWConnection, to: NWConnection, passes: @escaping @Sendable (Data) -> Bool) {
        from.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [self] piece, _, ended, problem in
            if let piece, !piece.isEmpty {
                guard passes(piece) else { return }
                to.send(content: piece, completion: .idempotent)
            }
            if ended || problem != nil {
                to.send(content: nil, contentContext: .finalMessage, isComplete: true, completion: .contentProcessed { _ in from.cancel() })
            } else {
                pump(from: from, to: to, passes: passes)
            }
        }
    }
}

nonisolated struct Missing: Error {}

nonisolated extension Optional {
    func orThrow() throws -> Wrapped {
        guard let self else { throw Missing() }
        return self
    }
}
