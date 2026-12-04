import Foundation

public struct HTTPSOrigin: Sendable {
    private let value: String
    public init?(_ raw: String) {
        guard let c = URLComponents(string: raw), c.scheme == "https", let host = c.host, !host.isEmpty,
              c.user == nil, c.password == nil, c.query == nil, c.fragment == nil,
              c.path.isEmpty || c.path == "/", c.url != nil else { return nil }
        value = raw.hasSuffix("/") ? String(raw.dropLast()) : raw
    }
    public func endpoint(_ path: String) -> URL? {
        guard path.hasPrefix("/"), !path.hasPrefix("//"), !path.contains(".."), !path.contains("\\"),
              let result = URL(string: value + path), result.host == URL(string: value)?.host else { return nil }
        return result
    }
}

public struct Envelope<T: Decodable>: Decodable {
    public let data: T
    public let meta: PageMeta?
}
public struct PageMeta: Decodable { public let nextCursor: String? }

public struct SchoolSession: Decodable, Equatable, Sendable {
    public let accountId: String
    public let sessionId: String
    public let personas: [String]
    public let activePersona: String
    public let assurance: String
    public let expiresAt: String
    public var canReadAdmin: Bool { activePersona == "admin" && personas.contains("admin") && assurance == "aal2" }
}

public struct QueueSummary: Decodable, Identifiable, Sendable {
    public let key: String
    public let state: String
    public let count: Int?
    public var id: String { key }
    private enum CodingKeys: String, CodingKey { case key, state, count }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        key = try c.decode(String.self, forKey: .key)
        state = try c.decode(String.self, forKey: .state)
        count = try c.decodeIfPresent(Int.self, forKey: .count)
        guard (state == "ready" && count.map { $0 >= 0 } == true) || (state == "unavailable" && count == nil) else {
            throw DecodingError.dataCorruptedError(forKey: .state, in: c, debugDescription: "Invalid work queue state")
        }
    }
}

public struct WorkSummary: Decodable, Sendable {
    public let asOf: String?
    public let today: String?
    public let timezone: String?
    public let setupRequired: Bool?
    public let mayConfigure: Bool?
    public let queues: [QueueSummary]
    public let overview: Overview?
    public var requiresSetup: Bool { setupRequired == true }
    public var visibleQueues: [QueueSummary] { queues.filter { $0.key != "noncontinuation_requests" } }
    public var openCount: Int { visibleQueues.compactMap(\.count).reduce(0, +) }
    public var hasUnavailable: Bool { visibleQueues.contains { $0.state == "unavailable" } }
    public var allDone: Bool { !requiresSetup && asOf != nil && today != nil && !hasUnavailable && openCount == 0 }
}

public struct Overview: Decodable, Sendable {
    public let students: Int?
    public let classes: Int?
    public let teachers: Int?
    public let mayPublish: Bool
    public let mayIssue: Bool
    public let mayMonitor: Bool?
    public let maySchedule: Bool?
    public let attendance: Attendance?
    public let finance: Finance?
    public let schoolDays: SchoolDays?
}
public struct SchoolDays: Decodable, Sendable { public let last: String?; public let next: String? }
public struct Attendance: Decodable, Sendable {
    public let date: String
    public let expectedClasses: Int
    public let approvedClasses: Int
    public let present: Int
    public let late: Int
    public let absent: Int
    public var percent: Int? {
        let marked = present + late + absent
        return marked > 0 ? Int((100 * Double(present + late) / Double(marked)).rounded()) : nil
    }
}
public struct Finance: Decodable, Sendable {
    public let month: String
    public let currency: String
    public let cash: Int
    public let bank: Int
    public var total: Decimal { (Decimal(cash) + Decimal(bank)) / 100 }
}
public struct QueuePage: Decodable, Sendable {
    public let asOf: String
    public let items: [QueueItem]
}
public struct QueueItem: Decodable, Identifiable, Sendable {
    public let id: String
    public let titleAr: String
    public let titleDe: String
    public let detailAr: String
    public let detailDe: String
}
