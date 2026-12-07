import XCTest
@testable import MadrastyCore
import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

private actor FixtureTransport {
    var requests: [URLRequest] = []
    let assurance: String
    let failLogout: Bool
    init(assurance: String = "aal2", failLogout: Bool = false) { self.assurance = assurance; self.failLogout = failLogout }
    func send(_ request: URLRequest) throws -> HTTPResult {
        requests.append(request)
        switch request.url?.path {
        case "/api/v1/auth/config": return ok(#"{"data":{"origin":"https://auth.example.org","publishableKey":"sb_publishable_fixture"}}"#)
        case "/auth/v1/token": return ok(#"{"access_token":"fixture-token"}"#)
        case "/api/v1/auth/session": return ok("{\"data\":{\"accountId\":\"account\",\"sessionId\":\"session\",\"personas\":[\"admin\"],\"activePersona\":\"admin\",\"assurance\":\"\(assurance)\",\"expiresAt\":\"2099-12-04T00:00:00Z\"}}")
        case "/api/v1/auth/revocation-ticket": return ok(#"{"data":{"ticket":"fixture-ticket"}}"#)
        case "/api/v1/school/work-queues": return ok(#"{"data":{"asOf":"2026-12-04","today":"2026-12-04","timezone":"Europe/Berlin","queues":[]}}"#)
        case "/api/v1/auth/sign-out": return HTTPResult(data: Data(), status: failLogout ? 503 : 204)
        case "/api/v1/auth/revoke": return HTTPResult(data: Data(), status: 204)
        default: throw SchoolAPIError.invalidRequest
        }
    }
    private func ok(_ json: String) -> HTTPResult { HTTPResult(data: Data(json.utf8), status: 200) }
}
final class SchoolClientTests: XCTestCase {
    func testReadRequiresServerSessionAndLogoutClearsIt() async throws {
        let fixture = FixtureTransport()
        let client = SchoolClient(origin: try XCTUnwrap(HTTPSOrigin("https://school.example.org")), transport: { try await fixture.send($0) })
        do { _ = try await client.summary(); XCTFail("Read without session") } catch { XCTAssertEqual(error as? SchoolAPIError, .forbidden) }
        let session = try await client.signIn(email: "fixture@example.org", password: "fixture-password")
        XCTAssertTrue(session.canReadAdmin)
        let summary = try await client.summary()
        XCTAssertTrue(summary.allDone)
        try await client.signOut()
        do { _ = try await client.summary(); XCTFail("Read after logout") } catch { XCTAssertEqual(error as? SchoolAPIError, .forbidden) }
        let requests = await fixture.requests
        XCTAssertEqual(requests.filter { $0.url?.path == "/api/v1/school/work-queues" }.count, 1)
    }
    func testAAL1NeverFetchesAdminDataAndLogoutFallsBackToTicket() async throws {
        let fixture = FixtureTransport(assurance: "aal1", failLogout: true)
        let client = SchoolClient(origin: try XCTUnwrap(HTTPSOrigin("https://school.example.org")), transport: { try await fixture.send($0) })
        _ = try await client.signIn(email: "fixture@example.org", password: "fixture-password")
        do { _ = try await client.summary(); XCTFail("AAL1 read") } catch { XCTAssertEqual(error as? SchoolAPIError, .forbidden) }
        try await client.signOut()
        let requests = await fixture.requests
        XCTAssertFalse(requests.contains { $0.url?.path == "/api/v1/school/work-queues" })
        let revoke = try XCTUnwrap(requests.last)
        XCTAssertEqual(revoke.url?.path, "/api/v1/auth/revoke")
        XCTAssertNil(revoke.value(forHTTPHeaderField: "Authorization"))
    }
}
