import Foundation

nonisolated enum ServiceError: Error, Equatable {
    /// The server did not confirm: no connection, or the answer was lost.
    case notConfirmed
    case wrongCode
    /// This device was removed or its sign-in ended.
    case signedOut
    /// The document is still being converted.
    case preparing
    case refused(Refusal)
}

/// Why a device could not be connected.
nonisolated enum ConnectError: Error, Equatable {
    case notAnAddress, unreachable, notMemo, suspended
    /// The person said no on the web page.
    case cancelled
    case appTooOld
}

/// Everything the screens ask for. `DemoService` answers with made-up data; the shared core takes its place once it can
/// sign in, and the screens stay as they are.
protocol MemoService: AnyObject {
    func connect(to address: String) async throws(ConnectError)
    func account() async throws(ServiceError) -> Account
    func list(_ section: MemoSection) async throws(ServiceError) -> MemoList
    /// Looks in all three lists, by subject and number.
    func search(_ words: String) async throws(ServiceError) -> [Found]
    func memo(_ id: String) async throws(ServiceError) -> Memo
    func document(of memo: String) async throws(ServiceError) -> Data
    func record(of memo: String) async throws(ServiceError) -> Data
    func file(_ attachment: Attachment) async throws(ServiceError) -> Data
    func people(matching words: String) async throws(ServiceError) -> [Person]
    func send(_ decision: Decision) async throws(ServiceError) -> Receipt
    func confirm(code: String) async throws(ServiceError)
    func notices() async throws(ServiceError) -> [Notice]
    func markRead(_ ids: [String]) async throws(ServiceError)
    func saved() async -> SavedMemos
    func eraseSaved() async
    func signOut() async
}
