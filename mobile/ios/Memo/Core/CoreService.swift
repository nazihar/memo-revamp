import Foundation
@preconcurrency import MemoCore
import PDFKit
import UIKit

/// The parts of the shared core that only this device can do, and the folder for its encrypted files.
struct AppleParts {
    let secrets: Keychain
    let keys: Keychain
    let folder: URL
    let kept: UserDefaults
    private let name: String
    let biometricKey: BiometricKey

    /// Whether this app was started on this device before.
    static func installed(_ kept: UserDefaults, name: String = "com.memo.app") -> Bool { kept.bool(forKey: "\(name).installed") }

    /// - Parameters:
    ///   - name: tests use one of their own, so they never touch a sign-in.
    ///   - locked: tests lock the device with it.
    init(biometrics: Biometrics, kept: UserDefaults, name: String = "com.memo.app", locked: @escaping @Sendable () -> Bool = { false }) {
        self.kept = kept
        self.name = name
        secrets = Keychain(service: "\(name).secrets", locked: locked)
        keys = Keychain(service: "\(name).keys")
        biometricKey = BiometricKey(keychain: keys, biometrics: biometrics)
        // The core erases and makes its own folder again; the mark that keeps it out of backups is on the one around it.
        var around = URL.applicationSupportDirectory.appending(path: name, directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: around, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? around.setResourceValues(values)
        folder = around.appending(path: "saved", directoryHint: .isDirectory)
        // The Keychain outlives a deleted app. A new installation starts with nothing.
        // Before the first unlock after a start the mark cannot be read, which is not the same as not being there.
        if !Self.installed(kept, name: name), UIApplication.shared.isProtectedDataAvailable {
            secrets.eraseAll()
            keys.eraseAll()
            kept.set(true, forKey: "\(name).installed")
        }
    }

    /// Kept, so that an app started without a connection still knows it.
    var news: Bool {
        get { kept.bool(forKey: "\(name).news") }
        nonmutating set { kept.set(newValue, forKey: "\(name).news") }
    }

    var platform: PlatformParts {
        ApplePartsKt.appleParts(deviceKey: DeviceKey(keychain: keys), biometricKey: biometricKey, sealer: Sealer(), secrets: secrets, savedFolder: folder.path(percentEncoded: false))
    }
}

/// The screens' questions, answered through the shared core.
final class CoreService: MemoService, NewsLine {
    private static let scheme = "com.memo.app"
    private static let ownShown: Int32 = 3

    private let core: MemoCore_
    private let biometrics: Biometrics
    private let parts: AppleParts
    private let browse: (URL, String) async -> String?
    private let words = NoticeWords.fromTheWeb
    /// The sign-in ended, whoever learned of it.
    var onSignedOut: () -> Void = {} { didSet { watch() } }
    private var watching: Task<Void, Never>?
    /// The server can send notifications to this device, and the organisation allows it.
    var available: Bool { parts.news }
    /// Each memo as the core last read it from the server.
    private var read: [String: MemoCore.Memo] = [:]

    init(biometrics: Biometrics, parts: AppleParts, browse: ((URL, String) async -> String?)? = nil) {
        self.biometrics = biometrics
        self.parts = parts
        let window = SignInWindow()
        self.browse = browse ?? { await window.open($0, scheme: $1) }
        #if DEBUG
            let localHttp = true
        #else
            let localHttp = false
        #endif
        let app = AppFacts(
            version: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0",
            platform: "IOS",
            // The connect page makes "Farhana's iPhone" of it: the system tells apps no more than the kind of device.
            deviceName: Device.isTablet ? "iPad" : "iPhone",
            callbackScheme: Self.scheme,
            allowLocalHttp: localHttp
        )
        core = MemoCore_(app: app, parts: parts.platform)
    }

    deinit { watching?.cancel() }

    var phase: AppModel.Phase {
        switch core.connection.state.value.stage {
        case .notConnected: .connecting
        case .signedIn: .signedIn
        case .signedOut: .signedOut
        }
    }

    var ended: Bool { core.connection.state.value.stage == .signedOut }

    private func watch() {
        watching?.cancel()
        watching = Task { [weak self, state = core.connection.state] in
            for await now in state where now.stage == .signedOut { self?.onSignedOut() }
        }
    }

    // MARK: Connecting

    func connect(to address: String) async throws(ConnectError) {
        forget()
        do {
            let server = try await core.connection.find(address: address)
            let page = try core.connection.begin(server: server)
            guard let url = URL(string: page.url), let back = await browse(url, page.callbackScheme) else { throw ConnectError.cancelled }
            try await core.connection.finish(callback: back)
        } catch let error as ConnectError {
            throw error
        } catch {
            throw switch AppException.of(error)?.problem {
            case .badAddress: .notAnAddress
            case .offline: .unreachable
            case .notMemo, .notFound: .notMemo
            case .suspended: .suspended
            case .updateNeeded: .appTooOld
            case .notSaved: .notSaved
            default: .cancelled // "This phone was not connected. Nothing was changed."
            }
        }
    }

    func returned() async throws(ServiceError) {
        try await ask { try await self.core.tidy() }
        let device = try await ask { try await self.core.checkIn() }
        parts.news = device.pushAvailable
        biometrics.allowed = device.biometricAllowed
        if biometrics.on != device.biometricOn { biometrics.on = device.biometricOn }
    }

    func useBiometrics(_ on: Bool) async throws(ServiceError) {
        biometrics.reason = String(localized: "Confirm it is you")
        do {
            if on { try await core.confirming.turnOnBiometrics() } else { try await core.confirming.turnOffBiometrics() }
        } catch {
            // Here a code cannot take the place of the face that did not work.
            throw AppException.of(error)?.problem == .biometricFailed ? .failed : Self.problem(error)
        }
    }

    func signOut() async {
        try? await core.connection.signOut()
        read = [:]
    }

    func acknowledge() { core.connection.acknowledge() }

    func account() async throws(ServiceError) -> Account {
        let person = try await ask { try await self.core.memos.profile() }
        let server = core.connection.state.value.server
        return Account(name: person.displayName, email: person.email, organisation: server?.organisation ?? "", address: server?.host ?? "", web: server.flatMap { URL(string: $0.origin) })
    }

    // MARK: Lists

    func list(_ section: MemoSection, after: String?) async throws(ServiceError) -> MemoList {
        switch section {
        case .waiting:
            let waiting = try await ask { try await self.core.lists.waiting() }
            var list = MemoList(waiting)
            if list.rows.isEmpty, !list.offline {
                list.ownInProgress = await (try? core.lists.mineInProgress(count: Self.ownShown))?.map { MemoRow($0) } ?? []
            }
            return list
        case .ongoing:
            return try await MemoList(ask { try await self.core.lists.ongoing(after: after) })
        case .ended:
            return try await MemoList(ask { try await self.core.lists.ended(after: after) })
        }
    }

    func search(_ words: String) async throws(ServiceError) -> [Found] {
        let found = try await ask { try await self.core.lists.search(text: words) }
        return [
            Found(section: .waiting, rows: found.waiting.map { MemoRow($0) }),
            Found(section: .ongoing, rows: found.ongoing.map { MemoRow($0) }),
            Found(section: .ended, rows: found.ended.map { MemoRow($0) }),
        ].filter { !$0.rows.isEmpty }
    }

    func next(after memo: String) async throws(ServiceError) -> MemoRow? {
        try await ask { try await self.core.lists.waiting() }.nextAfter(memoId: memo).map { MemoRow($0) }
    }

    // MARK: Memos

    func memo(_ id: String) async throws(ServiceError) -> Memo {
        let page = try await ask { try await self.core.memos.page(memoId: id) }
        read[id] = page.savedAt == nil ? page.memo : nil
        return Memo(page)
    }

    func open(_ reading: Reading, of memo: Memo) async throws(ServiceError) -> PDFDocument {
        let version: FileVersion? = switch reading {
        case .document: memo.document
        case let .attachment(file): file.version
        case .record: nil
        }
        let found = try await ask {
            if reading == .record { return try await self.core.documents.openRecord(memoId: memo.id) }
            guard let version else { throw ServiceError.unreadable }
            return try await self.core.documents.open(memoId: memo.id, fileId: version.file, versionId: version.version)
        }
        guard let bytes = await Self.bytes(of: found.file) else { throw .failed }
        // A large picture takes a moment: away from the screen's thread too.
        guard let pages = await Task.detached(operation: { PDFDocument.pages(of: bytes) }).value,
              let document = PDFDocument(reading: pages)
        else { throw .unreadable }
        return document
    }

    /// Decrypts in memory, away from the screen's thread. Nothing readable is written to the device.
    private static func bytes(of file: VaultFile) async -> Data? {
        nonisolated(unsafe) let file = file
        return await Task.detached {
            defer { file.close() }
            return file.allData()
        }.value
    }

    func people(matching words: String) async throws(ServiceError) -> [Person] {
        guard !words.trimmingCharacters(in: .whitespaces).isEmpty else { return [] }
        return try await ask { try await self.core.memos.people(text: words) }.map { Person(id: $0.id, name: $0.name, title: $0.position ?? "") }
    }

    // MARK: Decisions

    func signature(for memo: String) async throws(ServiceError) -> SignaturePreview {
        let preview = try await ask { try await self.core.decisions.signingPreview(memoId: memo) }
        let picture = preview.signatureId == nil ? nil : try await ask { try await self.core.decisions.signaturePicture() }
        return SignaturePreview(
            picture: picture?.toNSData(),
            name: preview.name,
            title: preview.position ?? "",
            actingFor: preview.actingFor,
            id: preview.signatureId,
            missing: preview.required && preview.signatureId == nil
        )
    }

    func share(_ memo: Memo) async throws(ServiceError) {
        guard let task = memo.task else { return }
        _ = try await ask { memo.sharing == .canClaim ? try await self.core.decisions.claim(taskId: task) : try await self.core.decisions.release(taskId: task) }
    }

    func confirm(code: String) async throws(ServiceError) {
        try await ask { try await self.core.confirming.withCode(code: code) }
    }

    func send(_ decision: Decision, confirmed: Bool) async throws(ServiceError) -> Receipt {
        guard let sent = decision.forCore else { throw .refused(.changed) }
        do {
            let memo = try await confirmed ? core.decisions.sendConfirmed(decision: sent) : core.decisions.send(decision: sent)
            return Receipt(decision, memo)
        } catch {
            let problem = AppException.of(error)
            switch problem?.problem {
            case .conflict where problem?.reason == "SIGNATURE_CHANGED": throw .refused(.signatureChanged)
            case .conflict where problem?.reason == "SIGNATURE_REQUIRED": throw .refused(.signatureNeeded)
            case .conflict where ["DOCUMENT_BEING_EDITED", "document-being-edited"].contains(problem?.reason): throw .refused(.beingEdited)
            case .conflict, .notFound, .refused: throw await refusal(of: decision)
            case .invalid: throw .refused(.said(problem?.detail ?? ""))
            case .biometricFailed where problem?.reason == "KEY_GONE":
                // Other faces or fingers than when it was turned on: the code from now on, until it is turned on again.
                try? await core.confirming.turnOffBiometrics()
                biometrics.on = false
                throw .needsCode
            default:
                let known = Self.problem(error)
                guard known == .offline || known == .failed else { throw known }
                // A connection lost before the decision itself was sent leaves nothing in doubt.
                throw await (try? core.decisions.mayHaveArrived(decision: sent).boolValue) ?? true ? .notConfirmed : known
            }
        }
    }

    /// Whether the person can still decide, or who did it before them.
    private func refusal(of decision: Decision) async -> ServiceError {
        guard let page = try? await core.memos.page(memoId: decision.memo) else { return .refused(.notYours(nil)) }
        let memo = Memo(page)
        return .refused(memo.offline || memo.actions.contains(decision.action) ? .changed : .notYours(.init(page, after: decision.seen)))
    }

    func unconfirmed(on memo: Memo) async -> Decision? {
        guard let last = read[memo.id] else { return nil }
        return await (try? core.decisions.notConfirmed(memo: last)).flatMap { Decision($0) }
    }

    // MARK: Notifications and what is saved

    func notices(after: String?) async throws(ServiceError) -> Notices {
        let page = try await ask { try await self.core.notifications.page(after: after) }
        return Notices(items: page.items.map { words.notice($0) }, next: page.nextCursor)
    }

    func markRead(_ id: String) async throws(ServiceError) { try await ask { try await self.core.notifications.markRead(id: id) } }

    func markAllRead() async throws(ServiceError) { try await ask { try await self.core.notifications.markAllRead() } }

    func saved() async -> SavedMemos? {
        await (try? core.savedSummary()).map { SavedMemos(count: Int($0.memos), bytes: $0.bytes, days: Int($0.days)) }
    }

    func eraseSaved() async { try? await core.eraseSaved() }

    // MARK: Notifications on this device

    var asked: Bool { core.push.asked }
    var wanted: Bool { core.push.wanted }

    func answer(_ yes: Bool) { core.push.answer(yes: yes) }

    /// Without a connection nothing happens, and the next start tells it again.
    func register(address: String) async { try? await core.push.register(address: address) }

    func stop() async throws(ServiceError) { try await ask { try await self.core.push.turnOff() } }

    func forget() { parts.news = false }

    /// When the server refuses, the core erases everything and the sign-in's state says so.
    func check() async { try? await core.push.check() }

    // MARK: Problems

    private func ask<Answer>(_ work: () async throws -> Answer) async throws(ServiceError) -> Answer {
        do {
            return try await work()
        } catch {
            throw Self.problem(error)
        }
    }

    private static func problem(_ error: any Error) -> ServiceError {
        if let known = error as? ServiceError { return known }
        return switch AppException.of(error)?.problem {
        case .signedOut: .signedOut
        case .stepUpRequired, .biometricFailed: .needsCode
        case .wrongCode: .wrongCode
        case .tooManyTries: .tooManyTries
        case .cancelled: .cancelled
        case .notReady: .preparing
        case .invalid: .unreadable
        case .notFound, .refused: .gone
        case .offline: .offline
        case .notSaved: .notSaved
        case .updateNeeded: .appTooOld
        default: .failed
        }
    }
}

extension AppException {
    /// Kotlin's exception inside the error Swift gets.
    nonisolated static func of(_ error: any Error) -> AppException? {
        (error as NSError).userInfo["KotlinException"] as? AppException
    }
}

extension PDFDocument {
    /// A PDF, or a picture as its only page. Nothing for a file that is neither, or that asks for a password.
    convenience init?(reading bytes: Data) {
        guard let pages = Self.pages(of: bytes) else { return nil }
        self.init(data: pages)
        if isLocked { return nil }
    }

    /// `PDFPage(image:)` leaves the page empty on some versions of iOS when the camera noted how to turn the photo, so the
    /// page is made here.
    nonisolated static func pages(of bytes: Data) -> Data? {
        if bytes.starts(with: Data("%PDF-".utf8)) { return bytes }
        guard let picture = UIImage(data: bytes) else { return nil }
        return UIGraphicsPDFRenderer(bounds: CGRect(origin: .zero, size: picture.size)).pdfData { page in
            page.beginPage()
            picture.draw(at: .zero)
        }
    }
}
