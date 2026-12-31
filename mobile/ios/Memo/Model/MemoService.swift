import Foundation
import PDFKit

nonisolated enum ServiceError: Error, Equatable {
    /// The decision left the device and no answer came: it may have arrived.
    case notConfirmed
    /// No connection. Of a decision: it never left the device.
    case offline
    /// Anything that went wrong and has no better words.
    case failed
    /// The device could not write what it must keep: no room, most likely. Nothing was sent.
    case notSaved
    /// The organisation needs a newer version of the app.
    case appTooOld
    /// Face ID or Touch ID could not confirm it: the six-digit code is asked for.
    case needsCode
    case wrongCode
    case tooManyTries
    /// The person closed the system's prompt. Nothing was sent.
    case cancelled
    /// This device was removed or its sign-in ended.
    case signedOut
    /// The document is still being converted.
    case preparing
    /// It is not there, or the person may not read it any more.
    case gone
    /// A kind of file the app cannot show.
    case unreadable
    case refused(Refusal)
}

/// Why a device could not be connected.
nonisolated enum ConnectError: Error, Equatable {
    case notAnAddress, unreachable, notMemo, suspended, notSaved
    /// The person said no on the web page, or closed it.
    case cancelled
    case appTooOld
}

/// Everything the screens ask for. `CoreService` answers through the shared core; `DemoService` answers the tests with
/// made-up data.
protocol MemoService: AnyObject {
    func connect(to address: String) async throws(ConnectError)
    /// At every start and return to the app: what is past its time is erased, and the server is asked what the
    /// organisation allows on this device now.
    func returned() async throws(ServiceError)
    /// Makes the key that confirms decisions, or drops it. The system's prompt comes up once.
    func useBiometrics(_ on: Bool) async throws(ServiceError)
    func account() async throws(ServiceError) -> Account
    func list(_ section: MemoSection, after: String?) async throws(ServiceError) -> MemoList
    /// Looks in all three lists, by subject and number.
    func search(_ words: String) async throws(ServiceError) -> [Found]
    func memo(_ id: String) async throws(ServiceError) -> Memo
    func open(_ reading: Reading, of memo: Memo) async throws(ServiceError) -> PDFDocument
    /// Takes a task that others can act on too, or gives it back.
    func share(_ memo: Memo) async throws(ServiceError)
    func people(matching words: String) async throws(ServiceError) -> [Person]
    func signature(for memo: String) async throws(ServiceError) -> SignaturePreview
    /// Asks for Face ID or Touch ID first where the decision needs it, unless the person was `confirmed` with a code.
    func send(_ decision: Decision, confirmed: Bool) async throws(ServiceError) -> Receipt
    func confirm(code: String) async throws(ServiceError)
    /// A decision on this memo that was sent without an answer, also before the app was last closed.
    func unconfirmed(on memo: Memo) async -> Decision?
    /// The next memo to decide once this one is.
    func next(after memo: String) async throws(ServiceError) -> MemoRow?
    func notices(after: String?) async throws(ServiceError) -> Notices
    func markRead(_ id: String) async throws(ServiceError)
    func markAllRead() async throws(ServiceError)
    func saved() async -> SavedMemos?
    func eraseSaved() async
    func signOut() async
    /// The server asked this device to get in touch. Only its own server's refusal erases anything.
    func check() async
    /// Whether the sign-in was ended for the person. A call that was on its way when they signed out themselves, or that
    /// belongs to an earlier sign-in, also fails with `signedOut`.
    var ended: Bool { get }
    /// The person has read that the device was signed out.
    func acknowledge()
}

extension MemoService {
    func send(_ decision: Decision) async throws(ServiceError) -> Receipt { try await send(decision, confirmed: false) }
}
