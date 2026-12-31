import Foundation
import SQLite3

/// What the app has left on the simulator, looked at from outside the app: its files, and its rows in the Keychain.
struct OnDisk {
    private let app: URL
    private let device: URL

    init(_ bundle: String = "com.memo.app") throws {
        // A simulator's apps are folders beside each other on the computer: this test's own is one of them.
        let mine = URL(filePath: NSHomeDirectory())
        let all = try FileManager.default.contentsOfDirectory(at: mine.deletingLastPathComponent(), includingPropertiesForKeys: nil)
        app = try all.first { folder in
            let note = folder.appending(path: ".com.apple.mobile_container_manager.metadata.plist")
            return NSDictionary(contentsOf: note)?["MCMMetadataIdentifier"] as? String == bundle
        }.orThrow()
        device = try URL(filePath: String(mine.path().split(separator: "/Containers/").first.orThrow()))
    }

    /// Every file of the app with what is in it.
    func files() throws -> [String: Data] {
        let all = FileManager.default.enumerator(at: app, includingPropertiesForKeys: [.isRegularFileKey])
        var found: [String: Data] = [:]
        while let file = all?.nextObject() as? URL {
            guard try file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else { continue }
            found[String(file.path().dropFirst(app.path().count))] = try Data(contentsOf: file)
        }
        return found
    }

    func savedMemos() throws -> [String: Data] { try files().filter { $0.key.contains("com.memo.app/saved/") } }

    /// How many secrets the Keychain holds for the app. Their names and values are sealed.
    func secrets() throws -> Int {
        var store: OpaquePointer?
        let path = device.appending(path: "Library/Keychains/keychain-2-debug.db").path()
        defer { sqlite3_close(store) }
        guard sqlite3_open_v2(path, &store, SQLITE_OPEN_READONLY, nil) == SQLITE_OK else { throw Missing() }
        var rows: OpaquePointer?
        defer { sqlite3_finalize(rows) }
        guard sqlite3_prepare_v2(store, "SELECT count(*) FROM genp WHERE agrp LIKE '%com.memo.app'", -1, &rows, nil) == SQLITE_OK,
              sqlite3_step(rows) == SQLITE_ROW else { throw Missing() }
        return Int(sqlite3_column_int(rows, 0))
    }
}
