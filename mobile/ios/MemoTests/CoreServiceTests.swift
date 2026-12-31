import Foundation
@testable import Memo
import os
import PDFKit
import Testing

/// The app on the real shared core, Keychain, Secure Enclave and network, with a stand-in server on this computer.
@Suite(.serialized) final class CoreServiceTests {
    private static let approve = "POST /api/v1/tasks/t1/approve"
    private let name = "test.\(UUID().uuidString)"
    private let kept: UserDefaults
    private let biometrics = Biometrics()
    private let server: StandIn
    /// Whether the device is locked. The core asks from its own threads.
    private let lock = OSAllocatedUnfairLock(initialState: false)

    init() async throws {
        kept = try #require(UserDefaults(suiteName: name))
        server = try await StandIn()
    }

    deinit {
        MainActor.assumeIsolated {
            server.stop()
            let parts = AppleParts(biometrics: biometrics, kept: kept, name: name)
            parts.secrets.eraseAll()
            parts.keys.eraseAll()
            try? FileManager.default.removeItem(at: parts.folder.deletingLastPathComponent())
            kept.removePersistentDomain(forName: name)
        }
    }

    /// The app as it starts, also a second time on the same device.
    private func start() -> CoreService {
        let lock = lock
        return CoreService(biometrics: biometrics, parts: AppleParts(biometrics: biometrics, kept: kept, name: name, locked: { lock.withLock { $0 } })) { page, scheme in
            let state = URLComponents(url: page, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "state" }?.value
            return "\(scheme):/connected?code=c0de&state=\(state ?? "")"
        }
    }

    private func signedIn() async throws -> CoreService {
        let service = start()
        try await service.connect(to: server.address)
        try await service.returned()
        serveMemo()
        return service
    }

    /// Kamal's earlier recommendation, and what `more` adds after it.
    private func serveHistory(_ more: String = "") {
        server.on("GET /api/v1/memos/\(Self.memo)/history", #"[{"round":1,"current":true,"actions":[{"seq":1,"kind":"SUBMIT","actor":{"id":"n","name":"Nadia Islam"},"to":[],"occurredAt":"2026-11-17T09:00:00Z"},{"seq":2,"kind":"RECOMMEND","actor":{"id":"k","name":"Kamal Hossain"},"to":[],"occurredAt":"2026-11-17T10:12:00Z","remark":"Cover first"}\#(more)]}]"#)
    }

    private func serveMemo(actions: String = #"["APPROVE","RETURN","REJECT","ASK"]"#, task: String = #"{"id":"t1","role":"DECIDE","shared":false,"waiting":false}"#, status: String = "IN_REVIEW") {
        let memo = """
        {"id":"\(Self.memo)","subject":"Term loan","reference":"CR/2026/0142","status":"\(status)","type":{"id":"ty","name":"Credit"},
        "initiator":{"id":"n","name":"Nadia Islam"},"round":1,"allowedActions":\(actions),"myTask":\(task),"rendition":"NONE",
        "counts":{"attachments":2,"notes":1},"document":{"fileId":"f1","versionId":"v1","name":"memo.docx","number":2,"sizeBytes":10},
        "progress":[
         {"ordinal":1,"of":3,"title":"Head of Risk","who":[{"id":"k","name":"Kamal Hossain"}],"state":"DONE","round":1,"outcome":"RECOMMENDED",
          "actedBy":{"id":"k","name":"Kamal Hossain"},"actedAt":"2026-11-17T10:12:00Z"},
         {"ordinal":2,"of":3,"title":"Head of Credit","who":[{"id":"me","name":"Farhana Rahman"}],"state":"CURRENT","round":1},
         {"ordinal":3,"of":3,"title":"Director","who":[{"id":"s","name":"Shirin Akter"}],"state":"UPCOMING","round":1}]}
        """
        let path = "/api/v1/memos/\(Self.memo)"
        server.on("GET \(path)", memo)
        server.on("GET \(path)/attachments", #"[{"id":"a1","position":1,"title":"Valuation","fileId":"f2","versionId":"v2","mediaType":"image/png","sizeBytes":2000,"restricted":false},{"id":"a2","position":2,"restricted":true}]"#)
        serveHistory()
        server.on("GET \(path)/notes", #"{"canWrite":true,"entries":[]}"#)
        server.on("GET \(path)/signing-preview", #"{"name":"Farhana Rahman","position":"Head of Credit","signatureId":"s1","required":true}"#)
    }

    private static let memo = "4a9b0a52-5a5e-4d3e-9f0a-0a6a4f3b2c11"
    private static let approved = #"{"id":"4a9b0a52-5a5e-4d3e-9f0a-0a6a4f3b2c11","subject":"Term loan","reference":"CR/2026/0142","status":"APPROVED","type":{"id":"ty","name":"Credit"}}"#
    private static let codeNeeded = StandIn.Reply.json(#"{"type":"urn:memo:problem:step-up-required","status":401}"#, status: 401)

    @Test func connectingLastsThroughARestartAndSigningOutEndsIt() async throws {
        let service = try await signedIn()
        #expect(service.phase == .signedIn)
        let account = try await service.account()
        #expect(account.name == "Farhana Rahman")
        #expect(account.organisation == "Example Bank")
        #expect(account.initials == "FR")
        let token = try #require(server.calls("GET /api/v1/me").first)
        #expect(token.headers["authorization"] == "DPoP access")
        #expect(token.headers["dpop"] != nil, "every call is signed with the device's key")

        let again = start()
        #expect(again.phase == .signedIn)
        await again.signOut()
        #expect(start().phase == .connecting)
    }

    @Test func aDeletedAndInstalledAppStartsWithNothing() async throws {
        _ = try await signedIn()
        kept.removePersistentDomain(forName: name)
        #expect(start().phase == .connecting)
    }

    @Test func aDeviceRemovedOnTheWebIsSignedOut() async throws {
        let service = try await signedIn()
        var told = false
        service.onSignedOut = { told = true }
        server.on("GET /api/v1/me") { _ in .json(#"{"type":"urn:memo:problem:app-token-invalid","status":401}"#, status: 401) }
        server.on("POST /api/v1/app/oauth/token") { _ in .json(#"{"error":"invalid_grant"}"#, status: 400) }
        await #expect(throws: ServiceError.signedOut) { try await service.account() }
        #expect(service.phase == .signedOut)
        while !told { await Task.yield() }
        service.acknowledge()
        #expect(service.phase == .connecting)
    }

    @Test func aMemoShowsWhoseTurnItIsAndWhatThePersonCanDo() async throws {
        let memo = try await signedIn().memo(Self.memo)
        #expect(memo.number == "CR/2026/0142")
        #expect(memo.author == "Nadia Islam")
        #expect(memo.actions == [.return, .approve, .reject, .ask])
        #expect(memo.task == "t1")
        #expect(memo.next == "Shirin Akter")
        #expect(memo.latestRemark?.text == "Cover first")
        #expect(memo.attachments.map(\.name) == ["Valuation"])
        #expect(memo.hiddenAttachments == 1)
        #expect(memo.remarks == 1)
        #expect(memo.steps.map(\.name) == ["Kamal Hossain", "Farhana Rahman", "Shirin Akter"])
        #expect(memo.steps[1].state == .yourTurn(step: 2, of: 3))
        #expect(memo.steps[2].state == .next)
        if case .recommended = memo.steps[0].state {} else { Issue.record("the first step was recommended") }
    }

    @Test func theWaitingListCanBeReadWithoutAConnection() async throws {
        let service = try await signedIn()
        let due = Date.now.addingTimeInterval(-3 * 86400).ISO8601Format()
        server.on("POST /api/v1/inbox/tasks/query", #"{"items":[{"taskId":"t1","action":"APPROVE","kind":"DECIDE","assignedAt":"2026-11-10T08:00:00Z","dueAt":"\#(due)","memo":{"id":"\#(Self.memo)","restricted":false,"subject":"Term loan","reference":"CR/2026/0142"},"from":{"id":"n","name":"Nadia Islam"},"round":1,"shared":false,"unread":true,"watching":false},{"taskId":"t2","action":"APPROVE","kind":"DECIDE","assignedAt":"2026-11-11T08:00:00Z","memo":{"id":"x","restricted":true},"round":1,"shared":false,"unread":true,"watching":false}],"total":2}"#)
        server.on("POST /api/v1/inbox/memos/query", #"{"items":[],"total":0}"#)
        let list = try await service.list(.waiting, after: nil)
        #expect(list.waitingCount == 2)
        #expect(list.rows.map(\.canOpen) == [true, false])
        #expect(list.rows[0].line == .task(.approve, due: .overdue(days: 3)))
        #expect(list.rows[0].saved == nil)
        #expect(list.rows[1].author == "", "nobody is named, which does not make it the person's own")

        _ = try await service.memo(Self.memo)
        server.stop()
        let saved = try await start().list(.waiting, after: nil)
        #expect(saved.offline)
        #expect(saved.rows.first?.id == Self.memo)
        #expect(saved.rows.last?.saved == .notOpened)
        let memo = try await start().memo(Self.memo)
        #expect(memo.offline)
    }

    @Test func aDocumentAndAPictureOpenAndNothingReadableIsWritten() async throws {
        let service = try await signedIn()
        let memo = try await service.memo(Self.memo)
        for (file, bytes) in [("f1/versions/v1", DemoFiles.proposal), ("f2/versions/v2", DemoFiles.signature)] {
            server.on("GET /api/v1/files/\(file)/renditions", #"{"preview":"\#(file.hasPrefix("f1") ? "PDF" : "IMAGE")","renditions":[]}"#)
            for path in ["/renditions/pdf", "/renditions/preview", "/renditions/image", "/content", ""] {
                server.on("GET /api/v1/files/\(file)\(path)") { _ in .bytes(bytes) }
            }
        }
        let document = try await service.open(.document, of: memo)
        let picture = try await service.open(.attachment(memo.attachments[0]), of: memo)
        #expect(document.pageCount == 4)
        #expect(picture.pageCount == 1)

        let folder = AppleParts(biometrics: biometrics, kept: kept, name: name).folder
        let files = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
        #expect(!files.isEmpty)
        for file in files {
            let bytes = try Data(contentsOf: file)
            #expect(bytes.range(of: Data("%PDF".utf8)) == nil)
            #expect(bytes.range(of: Data("Term loan".utf8)) == nil)
        }
        let saved = try #require(await service.saved())
        #expect(saved.count == 1)
        #expect(saved.days == 7)
        await service.eraseSaved()
        #expect(await service.saved()?.count == 0)
    }

    @Test func aFileThatIsStillBeingConvertedIsAwaited() async throws {
        let service = try await signedIn()
        let memo = try await service.memo(Self.memo)
        server.on("GET /api/v1/files/f1/versions/v1/renditions", #"{"preview":"PENDING","renditions":[]}"#)
        await #expect(throws: ServiceError.preparing) { _ = try await service.open(.document, of: memo) }
    }

    @Test func theCodeConfirmsAnApprovalThatTheServerAskedToConfirm() async throws {
        let service = try await signedIn()
        let flow = DecisionFlow(service: service, biometrics: biometrics)
        let memo = try await service.memo(Self.memo)
        var confirmed = false
        server.on(Self.approve) { _ in confirmed ? .json(Self.approved) : Self.codeNeeded }
        server.on("POST /api/v1/auth/step-up") { asked in
            guard asked.body.contains("123456") else { return .json(#"{"type":"urn:memo:problem:invalid-code","status":401}"#, status: 401) }
            confirmed = true
            return .json("")
        }
        flow.start(.approve, on: memo)
        await flow.submit(.approve, remark: "Agreed.")
        guard case .code = flow.stage else { Issue.record("no code asked: \(flow.stage)"); return }
        await flow.submit(code: "000000")
        #expect(flow.codeProblem == .wrongCode)
        await flow.submit(code: "123456")
        #expect(flow.receipt?.ended == true)
        #expect(flow.receipt?.number == "CR/2026/0142")
        let sent = server.calls(Self.approve)
        #expect(sent.count == 2)
        #expect(Set(sent.map { $0.headers["idempotency-key"] }).count == 1)
        #expect(sent.last?.body.contains(#""signatureId":"s1""#) == true, "the signature that was shown is the one that is sent")
    }

    @Test func aLostAnswerIsStillThereAfterARestartAndGoesAgainAsTheSameDecision() async throws {
        let first = try await signedIn()
        var arrived = false
        server.on(Self.approve) { _ in arrived ? .json(Self.approved) : .lost }
        let flow = DecisionFlow(service: first, biometrics: biometrics)
        let memo = try await first.memo(Self.memo)
        flow.start(.approve, on: memo)
        await flow.submit(.approve, remark: "Agreed.")
        #expect(flow.receipt == nil)
        #expect(flow.unsent(for: memo.id)?.remark == "Agreed.")

        let second = start()
        let after = DecisionFlow(service: second, biometrics: biometrics)
        let again = try await second.memo(Self.memo)
        await after.learned(about: again)
        #expect(after.unsent(for: memo.id)?.action == .approve)
        arrived = true
        await after.retry(on: again)
        #expect(after.receipt != nil)
        #expect(Set(server.calls(Self.approve).map { $0.headers["idempotency-key"] }).count == 1)
        #expect(await second.unconfirmed(on: again) == nil)
    }

    @Test func savedMemosCannotBeReadWhileTheDeviceIsLockedAndAreThereAfterwards() async throws {
        _ = try await signedIn().memo(Self.memo)
        server.stop()
        lock.withLock { $0 = true }
        let locked = start()
        #expect(locked.phase == .signedIn, "the sign-in can be read: the device must hear that it was removed")
        await #expect(throws: ServiceError.offline) { _ = try await locked.memo(Self.memo) }
        lock.withLock { $0 = false }
        #expect(try await locked.memo(Self.memo).offline)
        #expect(try await start().memo(Self.memo).subject == "Term loan")
    }

    @Test func theAddressGoesToTheServerOnlyAfterAYes() async throws {
        let put = "PUT /api/v1/app/device/push"
        server.on("GET /api/v1/app/device", #"{"id":"d1","name":"iPhone","biometricOn":false,"biometricAllowed":true,"savedMemoDays":7,"pushAvailable":true}"#)
        server.on(put, "")
        let service = try await signedIn()
        #expect(service.available)
        #expect(!service.asked)
        await service.register(address: "0aff")
        #expect(server.calls(put).isEmpty)
        service.answer(true)
        await start().register(address: "0aff")
        #expect(server.calls(put).map(\.body) == [#"{"address":"0aff"}"#])

        server.on("DELETE /api/v1/app/device/push") { _ in .json("{}", status: 503) }
        await #expect(throws: ServiceError.self) { try await service.stop() }
        #expect(service.wanted)
        server.on("DELETE /api/v1/app/device/push", "")
        try await service.stop()
        #expect(!service.wanted)
    }

    @Test func whetherTheyCanComeIsKnownWithoutAConnectionAndOnlyForThisSignIn() async throws {
        server.on("GET /api/v1/app/device", #"{"id":"d1","name":"iPhone","biometricOn":false,"biometricAllowed":true,"savedMemoDays":7,"pushAvailable":true}"#)
        #expect(try await signedIn().available)
        server.stop()
        let later = start()
        await #expect(throws: ServiceError.self) { try await later.returned() }
        #expect(later.available)
        later.forget()
        #expect(!start().available)
    }

    @Test func aCheckErasesOnlyWhenTheServerSaysSoAlsoOnALockedDevice() async throws {
        let service = try await signedIn()
        _ = try await service.memo(Self.memo)
        lock.withLock { $0 = true }
        await service.check()
        #expect(service.phase == .signedIn, "a forged message erases nothing")
        server.on("POST /api/v1/app/oauth/token") { _ in .json(#"{"error":"invalid_grant"}"#, status: 400) }
        await service.check()
        #expect(service.phase == .signedOut)
        let folder = AppleParts(biometrics: biometrics, kept: kept, name: name).folder
        #expect((try? FileManager.default.contentsOfDirectory(atPath: folder.path(percentEncoded: false))) ?? [] == [])
    }

    @Test func aConnectionLostBeforeTheDecisionLeavesNothingInDoubt() async throws {
        let service = try await signedIn()
        let flow = DecisionFlow(service: service, biometrics: biometrics)
        let memo = try await service.memo(Self.memo)
        server.on(Self.approve) { _ in Self.codeNeeded }
        flow.start(.approve, on: memo)
        await flow.submit(.approve, remark: "Agreed.")
        server.on("POST /api/v1/auth/step-up") { _ in .lost }
        await flow.submit(code: "123456")
        guard case .code = flow.stage else { Issue.record("the code sheet stays: \(flow.stage)"); return }
        #expect(flow.codeProblem == .offline)
        #expect(flow.unsent(for: memo.id) == nil)
    }

    @Test func aCorrectedNoteIsMarkedAndItsCorrectionFollowsIt() async throws {
        let service = try await signedIn()
        server.on("GET /api/v1/memos/\(Self.memo)/notes", #"{"canWrite":true,"entries":[{"id":"n1","author":{"id":"k","name":"Kamal Hossain"},"kind":"NOTE","createdAt":"2026-11-17T11:00:00Z","round":1,"text":"Ten million","correctedBy":["n2"]},{"id":"n2","author":{"id":"k","name":"Kamal Hossain"},"kind":"NOTE","createdAt":"2026-11-17T12:00:00Z","round":1,"text":"Twelve million","correctsId":"n1","reason":"A typing mistake"}]}"#)
        let notes = try await service.memo(Self.memo).notes.filter { $0.what == .note }
        #expect(notes.map(\.text) == ["Ten million", "Twelve million"])
        #expect(notes.map(\.corrected) == [true, false])
        #expect(notes.map(\.correction) == [false, true])
        #expect(notes.last?.reason == "A typing mistake")
    }

    @Test func aDecisionThatArrivedAfterAllIsNoLongerWaiting() async throws {
        let service = try await signedIn()
        server.on(Self.approve) { _ in .lost }
        let flow = DecisionFlow(service: service, biometrics: biometrics)
        try await flow.start(.approve, on: service.memo(Self.memo))
        await flow.submit(.approve)
        #expect(flow.unsent(for: Self.memo) != nil)
        serveMemo(actions: "[]", task: "null")
        try await flow.learned(about: service.memo(Self.memo))
        #expect(flow.unsent(for: Self.memo) == nil)
        #expect(flow.stage == .idle)
    }

    @Test func aRefusalSaysWhetherItChangedOrIsNoLongerTheirs() async throws {
        let service = try await signedIn()
        let flow = DecisionFlow(service: service, biometrics: biometrics)
        let memo = try await service.memo(Self.memo)
        server.on(Self.approve) { _ in .json(#"{"type":"urn:memo:problem:conflict","status":409}"#, status: 409) }
        flow.start(.approve, on: memo)
        await flow.submit(.approve)
        #expect(flow.refusal(for: memo.id) == .changed)

        serveMemo(actions: "[]", task: "null")
        flow.start(.approve, on: memo)
        await flow.submit(.approve)
        guard case let .notYours(taken) = flow.refusal(for: memo.id) else { Issue.record("still theirs"); return }
        #expect(taken == nil, "what was there before the person decided is not why it was refused")

        serveHistory(#",{"seq":3,"kind":"APPROVE","actor":{"id":"s","name":"Shirin Akter"},"to":[],"occurredAt":"2026-11-18T09:38:00Z"}"#)
        flow.start(.approve, on: memo)
        await flow.submit(.approve)
        guard case let .notYours(taken) = flow.refusal(for: memo.id) else { Issue.record("still theirs"); return }
        #expect(taken?.by == "Shirin Akter")
        #expect(taken?.what == .approved)
    }

    @Test func aQuestionGoesToThePersonChosen() async throws {
        let service = try await signedIn()
        let flow = DecisionFlow(service: service, biometrics: biometrics)
        let ask = "POST /api/v1/tasks/t1/ask"
        server.on(ask, Self.approved)
        try await flow.start(.ask, on: service.memo(Self.memo))
        await flow.submit(.ask, remark: "Which land?")
        #expect(server.calls(ask).isEmpty)
        await flow.submit(.ask, remark: "Which land?", people: ["n"])
        #expect(flow.receipt != nil)
        #expect(server.calls(ask).first?.body.contains(#""to":"n""#) == true)
    }

    @Test func nothingIsApprovedBeforeThePersonSawWhatGoesOnTheMemo() async throws {
        let service = try await signedIn()
        let flow = DecisionFlow(service: service, biometrics: biometrics)
        let preview = "GET /api/v1/memos/\(Self.memo)/signing-preview"
        server.on(preview) { _ in .json("{}", status: 503) }
        server.on(Self.approve, Self.approved)
        try await flow.start(.approve, on: service.memo(Self.memo))
        await flow.submit(.approve)
        #expect(flow.signing == .failed)
        #expect(flow.stage == .writing(.approve))
        server.on(preview, #"{"name":"Farhana Rahman","position":"Head of Credit","required":false}"#)
        await flow.submit(.approve)
        #expect(server.calls(Self.approve).isEmpty, "this press only showed it")
        guard case .ready = flow.signing else { Issue.record("not shown"); return }
        await flow.submit(.approve)
        #expect(flow.receipt != nil)
    }

    @Test func anApprovalWithoutTheSignatureItNeedsSaysSo() async throws {
        let service = try await signedIn()
        let flow = DecisionFlow(service: service, biometrics: biometrics)
        server.on(Self.approve) { _ in .json(#"{"type":"urn:memo:problem:conflict","status":409,"reason":"SIGNATURE_REQUIRED"}"#, status: 409) }
        try await flow.start(.approve, on: service.memo(Self.memo))
        await flow.submit(.approve)
        #expect(flow.refusal(for: Self.memo) == .signatureNeeded)
    }

    @Test func aDecisionThatMayHaveArrivedIsKeptWhileTheCodeIsAsked() async throws {
        let service = try await signedIn()
        let flow = DecisionFlow(service: service, biometrics: biometrics)
        let memo = try await service.memo(Self.memo)
        server.on(Self.approve) { _ in .lost }
        flow.start(.approve, on: memo)
        await flow.submit(.approve, remark: "Agreed.")
        server.on(Self.approve) { _ in Self.codeNeeded }
        await flow.retry(on: memo)
        guard case .code = flow.stage else { Issue.record("no code asked: \(flow.stage)"); return }

        let second = start()
        let again = try await second.memo(Self.memo)
        #expect(await second.unconfirmed(on: again)?.remark == "Agreed.")
    }

    @Test(arguments: [403, 404]) func aMemoThePersonMayNoLongerReadIsGone(_ status: Int) async throws {
        let service = try await signedIn()
        let app = AppModel(service: service, biometrics: biometrics, notifier: Notifier(line: nil, system: DemoNews()), phase: .signedIn)
        await app.load(memo: Self.memo)
        #expect(app.memos[Self.memo] != nil)
        server.on("GET /api/v1/memos/\(Self.memo)") { _ in .json(#"{"type":"urn:memo:problem:not-found","status":\#(status)}"#, status: status) }
        await app.load(memo: Self.memo)
        #expect(app.memos[Self.memo] == nil)
        #expect(app.memoGone == Self.memo)
    }

    @Test func notificationsReadAsOnTheWeb() async throws {
        let service = try await signedIn()
        server.on("GET /api/v1/me/notifications", #"{"items":[{"id":"1","kind":"TASK_ASSIGNED","params":{"reference":"CR/2026/0142","action":"APPROVE"},"link":"/memos/\#(Self.memo)","createdAt":"2026-11-17T10:12:00Z","context":{"subject":"Term loan"}}],"nextCursor":"n"}"#)
        let notices = try await service.notices(after: nil)
        #expect(notices.next == "n")
        #expect(notices.items.first?.memo == Self.memo)
        #expect(notices.items.first?.detail == "Term loan")
        #expect(notices.items.first?.title.contains("CR/2026/0142") == true)
        #expect(notices.items.first?.read == false)
    }

    @Test(arguments: [("not an address", ConnectError.notAnAddress), ("http://localhost:1", .unreachable)])
    func anAddressThatDoesNotWorkSaysWhy(_ address: String, _ problem: ConnectError) async {
        await #expect(throws: problem) { try await start().connect(to: address) }
    }

    @Test func closingTheSignInPageConnectsNothing() async throws {
        let service = CoreService(biometrics: biometrics, parts: AppleParts(biometrics: biometrics, kept: kept, name: name)) { _, _ in nil }
        let address = server.address
        await #expect(throws: ConnectError.cancelled) { try await service.connect(to: address) }
        #expect(service.phase == .connecting)
    }
}
