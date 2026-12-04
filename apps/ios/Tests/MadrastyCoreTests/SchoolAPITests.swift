import XCTest
@testable import MadrastyCore
import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

final class SchoolAPITests: XCTestCase {
    func testAdminRequestsRequireVerifiedPersona() throws {
        let origin = try XCTUnwrap(HTTPSOrigin("https://example.org"))
        let unverified = try session("aal1", "admin")
        let teacher = try session("aal2", "teacher")
        XCTAssertThrowsError(try SchoolRequest.adminSummary(origin: origin, token: "token", session: unverified))
        XCTAssertThrowsError(try SchoolRequest.adminSummary(origin: origin, token: "token", session: teacher))
        let request = try SchoolRequest.adminSummary(origin: origin, token: "token", session: session("aal2", "admin"))
        XCTAssertEqual(request.url?.absoluteString, "https://example.org/api/v1/school/work-queues")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer token")
        XCTAssertEqual(request.value(forHTTPHeaderField: "X-School-Persona"), "admin")
        XCTAssertEqual(request.httpMethod, "GET")
    }
    func testQueuePathUsesAllowedKeyAndEncodedFilters() throws {
        let origin = try XCTUnwrap(HTTPSOrigin("https://example.org"))
        let admin = try session("aal2", "admin")
        let request = try SchoolRequest.adminQueue(origin: origin, token: "token", session: admin, key: "guardian_links", asOf: "2026-12-04", cursor: nil)
        XCTAssertEqual(request.url?.absoluteString, "https://example.org/api/v1/school/work-queues/guardian_links?asOf=2026-12-04")
        XCTAssertThrowsError(try SchoolRequest.adminQueue(origin: origin, token: "token", session: admin, key: "../staff", asOf: "2026-12-04", cursor: nil))
        XCTAssertThrowsError(try SchoolRequest.adminQueue(origin: origin, token: "token", session: admin, key: "noncontinuation_requests", asOf: "2026-12-04", cursor: nil))
        XCTAssertThrowsError(try SchoolRequest.adminQueue(origin: origin, token: "token", session: admin, key: "guardian_links", asOf: "2026-02-31", cursor: nil))
    }
    func testProviderConfigRejectsServiceKeyAndInvalidOrigin() throws {
        let valid = try JSONDecoder().decode(ProviderConfig.self, from: Data(#"{"origin":"https://auth.example.org","publishableKey":"sb_publishable_test"}"#.utf8))
        XCTAssertEqual(valid.key, "sb_publishable_test")
        XCTAssertThrowsError(try JSONDecoder().decode(ProviderConfig.self, from: Data(#"{"origin":"https://auth.example.org","publishableKey":"sb_secret_test"}"#.utf8)))
        XCTAssertThrowsError(try JSONDecoder().decode(ProviderConfig.self, from: Data(#"{"origin":"http://auth.example.org","publishableKey":"sb_publishable_test"}"#.utf8)))
    }
    private func session(_ assurance: String, _ persona: String) throws -> SchoolSession {
        try JSONDecoder().decode(SchoolSession.self, from: Data("{\"accountId\":\"id\",\"sessionId\":\"session\",\"personas\":[\"\(persona)\"],\"activePersona\":\"\(persona)\",\"assurance\":\"\(assurance)\",\"expiresAt\":\"2099-12-04T00:00:00Z\"}".utf8))
    }
}
