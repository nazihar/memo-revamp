import Foundation
@testable import Memo
import Testing

/// The promise of the decision flow: it says "done" only when the server has confirmed, and a retry is the same decision.
struct DecisionFlowTests {
    private func start(_ scenario: DemoService.Scenario = .normal, _ biometrics: String = "face", memo id: String = "loan") async throws -> (DecisionFlow, DemoService, Memo) {
        let checks = DemoBiometrics(biometrics)
        checks.on = true
        let service = DemoService(scenario, checks)
        return try await (DecisionFlow(service: service, biometrics: checks), service, service.memo(id))
    }

    @Test func recommendingEndsWithTheServersReceipt() async throws {
        let (flow, service, memo) = try await start()
        flow.start(.recommend, on: memo)
        await flow.submit(.recommend, remark: " Agreed. ")
        #expect(flow.receipt?.nowWith == "Shirin Akter")
        #expect(service.sends.count == 1)
    }

    @Test func aLostReplyIsNotDoneAndTheRetryCarriesTheSameKey() async throws {
        let (flow, service, memo) = try await start(.lostReply)
        flow.start(.recommend, on: memo)
        await flow.submit(.recommend, remark: "Agreed.")
        #expect(flow.receipt == nil)
        #expect(flow.unsent(for: memo.id)?.remark == "Agreed.")

        flow.cancel()
        #expect(flow.unsent(for: memo.id) != nil, "an unconfirmed decision cannot be put aside")

        await flow.retry(on: memo)
        #expect(flow.receipt != nil)
        #expect(service.sends.count == 2)
        #expect(Set(service.sends).count == 1)
        #expect(service.decided.count == 1)
    }

    @Test func pressingTwiceSendsOnce() async throws {
        let (flow, service, memo) = try await start()
        flow.start(.recommend, on: memo)
        async let first: Void = flow.submit(.recommend)
        async let second: Void = flow.submit(.recommend)
        _ = await (first, second)
        #expect(service.sends.count == 1)
        await flow.submit(.recommend)
        #expect(service.sends.count == 1, "nor does a press that comes after the reply")
    }

    @Test func anUnconfirmedDecisionSurvivesDecidingAnotherMemo() async throws {
        let (flow, service, memo) = try await start(.lostReply)
        flow.start(.recommend, on: memo)
        await flow.submit(.recommend, remark: "Agreed.")
        let key = try #require(flow.unsent(for: memo.id)?.key)

        flow.start(.recommend, on: memo)
        #expect(!flow.asking, "it can only be sent again, not decided anew")

        let other = try await service.memo("switch")
        flow.start(.opinion, on: other)
        #expect(flow.asking)
        flow.cancel()
        #expect(flow.unsent(for: memo.id)?.key == key)
        await flow.retry(on: memo)
        #expect(service.sends == [key, key])
        #expect(flow.receipt != nil)
    }

    @Test func aCancelledFaceIDSendsNothingAndStaysOnTheSheet() async throws {
        let (flow, service, memo) = try await start(.normal, "cancelled")
        flow.start(.recommend, on: memo)
        await flow.submit(.recommend, remark: "Agreed.")
        #expect(flow.stage == .writing(.recommend))
        #expect(service.sends.isEmpty)
    }

    @Test(arguments: ["fails", "none"]) func withoutFaceIDTheCodeConfirms(_ biometrics: String) async throws {
        let (flow, service, memo) = try await start(.normal, biometrics)
        flow.start(.recommend, on: memo)
        await flow.submit(.recommend, remark: "Agreed.")
        guard case let .code(decision) = flow.stage else { Issue.record("no code asked"); return }
        #expect(decision.remark == "Agreed.")
        #expect(service.sends.isEmpty)

        await flow.submit(code: "000000")
        #expect(flow.codeProblem == .wrongCode)
        #expect(service.sends.isEmpty)

        await flow.submit(code: DemoService.code)
        #expect(flow.receipt != nil)
        #expect(service.sends == [decision.key])
    }

    @Test func returningAsksForNoConfirmation() async throws {
        let (flow, service, memo) = try await start(.normal, "none")
        flow.start(.return, on: memo)
        await flow.submit(.return, remark: "Attach the valuation.")
        #expect(flow.receipt?.nowWith == "Nadia Islam")
        #expect(service.sends.count == 1)
    }

    @Test func aChangedMemoSendsNothingAndKeepsTheRemark() async throws {
        let (flow, service, memo) = try await start(.changed)
        var reloaded: [String] = []
        flow.onRefused = { reloaded.append($0) }
        flow.start(.recommend, on: memo)
        await flow.submit(.recommend, remark: "Agreed.")
        flow.cancel() // What closing the sheet reports.
        #expect(flow.refusal(for: memo.id) == .changed)
        #expect(reloaded == [memo.id])
        #expect(service.decided.isEmpty)

        flow.start(.recommend, on: memo)
        #expect(flow.keptRemark(for: .recommend, on: memo) == "Agreed.")
        #expect(flow.keptRemark(for: .return, on: memo).isEmpty)
        await flow.submit(.recommend, remark: "Agreed.")
        #expect(flow.receipt != nil)
        #expect(Set(service.sends).count == 2, "a decision made again is a new decision")
    }

    @Test func aRemovedDeviceIsSignedOut() async throws {
        let checks = DemoBiometrics("face")
        let app = AppModel(service: DemoService(.removed, checks), biometrics: checks, notifier: Notifier(line: nil, system: DemoNews()), phase: .signedIn)
        app.biometrics.on = true
        await app.refresh()
        await app.load(memo: "loan")
        let memo = try #require(app.memos["loan"])
        app.flow.start(.recommend, on: memo)
        await app.flow.submit(.recommend)
        #expect(app.phase == .signedOut)
        #expect(app.memos.isEmpty)
        #expect(app.list == MemoList())
        #expect(app.biometrics.on == false)
    }

    @Test func whatNeverLeftTheDeviceKeepsTheSheetOpenAndIsNotWaiting() async throws {
        let (flow, _, memo) = try await start(.broken)
        flow.start(.recommend, on: memo)
        #expect(flow.stage == .writing(.recommend))
        await flow.submit(.recommend, remark: "Agreed.")
        #expect(flow.problem == .offline)
        #expect(flow.stage == .writing(.recommend))
        flow.cancel()
        #expect(flow.problem == nil)
        #expect(flow.unsent(for: memo.id) == nil)
        await flow.submitAtOnce(.withdraw, on: memo)
        #expect(flow.problem == .offline, "it has no sheet: the memo's page says it")
        #expect(flow.stage == .idle)
    }

    @Test func whatEachActionNeeds() {
        #expect(DecisionFlow.ready(.recommend, remark: "", people: []))
        #expect(!DecisionFlow.ready(.return, remark: "  \n", people: []))
        #expect(!DecisionFlow.ready(.ask, remark: "Which land?", people: []), "a question is asked of someone")
        #expect(DecisionFlow.ready(.ask, remark: "Which land?", people: ["a"]))
        #expect(!DecisionFlow.ready(.forward, remark: "On leave", people: []))
        #expect(DecisionFlow.ready(.forward, remark: "On leave", people: ["a"]))
        #expect(DecisionFlow.ready(.askOpinions, remark: "Views?", people: (1 ... 10).map(String.init)))
        #expect(!DecisionFlow.ready(.askOpinions, remark: "Views?", people: (1 ... 11).map(String.init)))
    }
}
