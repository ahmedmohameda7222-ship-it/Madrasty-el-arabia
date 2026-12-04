import XCTest
@testable import MadrastyCore

final class WorkSummaryTests: XCTestCase {
    private func decode(_ source: String) throws -> WorkSummary {
        try JSONDecoder().decode(WorkSummary.self, from: Data(source.utf8))
    }
    func testReadyCountsExcludeEnrollmentStopsAndRetainUnavailable() throws {
        let summary = try decode(#"{"asOf":"2026-12-04","today":"2026-12-04","timezone":"Europe/Berlin","queues":[{"key":"guardian_links","state":"ready","count":3},{"key":"noncontinuation_requests","state":"ready","count":9},{"key":"settlement_review","state":"unavailable"}],"overview":{"students":0,"classes":null,"teachers":4,"mayPublish":false,"mayIssue":false}}"#)
        XCTAssertEqual(summary.openCount, 3)
        XCTAssertTrue(summary.hasUnavailable)
        XCTAssertFalse(summary.allDone)
        XCTAssertEqual(summary.overview?.students, 0)
        XCTAssertNil(summary.overview?.classes)
    }
    func testSetupAndUnavailableAreNotAllDone() throws {
        let setup = try decode(#"{"asOf":null,"today":null,"timezone":null,"setupRequired":true,"mayConfigure":false,"queues":[]}"#)
        XCTAssertFalse(setup.allDone)
        XCTAssertTrue(setup.requiresSetup)
        let partial = try decode(#"{"asOf":"2026-12-04","today":"2026-12-04","timezone":"Europe/Berlin","queues":[{"key":"guardian_links","state":"unavailable"}]}"#)
        XCTAssertFalse(partial.allDone)
    }
    func testAttendanceAndFinanceDoNotFabricateValues() throws {
        let summary = try decode(#"{"asOf":"2026-12-04","today":"2026-12-04","timezone":"Europe/Berlin","queues":[],"overview":{"students":null,"classes":null,"teachers":null,"mayPublish":false,"mayIssue":false,"attendance":{"date":"2026-12-04","expectedClasses":8,"approvedClasses":6,"present":110,"late":4,"absent":10},"finance":{"month":"2026-12","currency":"EUR","cash":310000,"bank":175000}}}"#)
        XCTAssertEqual(summary.overview?.attendance?.percent, 92)
        XCTAssertEqual(summary.overview?.finance?.total, Decimal(4850))
        XCTAssertTrue(summary.allDone)
        let zero = Attendance(date: "2026-12-04", expectedClasses: 0, approvedClasses: 0, present: 0, late: 0, absent: 0)
        XCTAssertNil(zero.percent)
    }
    func testInvalidReadyQueueCannotAppearAsZero() throws {
        XCTAssertThrowsError(try decode(#"{"queues":[{"key":"guardian_links","state":"ready"}]}"#))
        XCTAssertThrowsError(try decode(#"{"queues":[{"key":"guardian_links","state":"ready","count":-1}]}"#))
    }
    func testOriginRejectsCredentialsAndNonHTTPS() throws {
        XCTAssertNotNil(HTTPSOrigin("https://madrastyelarabia.vercel.app"))
        for input in ["http://example.org", "https://user@example.org", "https://example.org/other", "https://example.org?x=1", "https://example.org#fragment"] {
            XCTAssertNil(HTTPSOrigin(input))
        }
        let origin = try XCTUnwrap(HTTPSOrigin("https://example.org"))
        XCTAssertEqual(origin.endpoint("/api/v1/school/work-queues")?.absoluteString, "https://example.org/api/v1/school/work-queues")
        XCTAssertNil(origin.endpoint("//evil.example"))
        XCTAssertNil(origin.endpoint("/api/../auth"))
    }
}
