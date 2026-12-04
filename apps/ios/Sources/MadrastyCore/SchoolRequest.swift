import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public enum SchoolAPIError: Error, Equatable { case invalidConfiguration, forbidden, invalidRequest, response(Int), sessionChanged }

public struct ProviderConfig: Decodable, Sendable {
    public let origin: HTTPSOrigin
    public let key: String
    private enum CodingKeys: String, CodingKey { case origin, publishableKey }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let raw = try c.decode(String.self, forKey: .origin)
        let key = try c.decode(String.self, forKey: .publishableKey)
        guard let origin = HTTPSOrigin(raw), key.hasPrefix("sb_publishable_") else { throw SchoolAPIError.invalidConfiguration }
        self.origin = origin
        self.key = key
    }
}

public enum SchoolRequest {
    private static let queueKeys: Set<String> = ["guardian_links", "family_imports", "class_assignments", "bounced_invites", "unapproved_attendance", "settlement_review"]
    public static func make(origin: HTTPSOrigin, path: String, method: String = "GET", token: String? = nil, persona: String? = nil, key: String? = nil, body: Data? = nil) throws -> URLRequest {
        guard let url = origin.endpoint(path) else { throw SchoolAPIError.invalidRequest }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token { request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        if let persona { request.setValue(persona, forHTTPHeaderField: "X-School-Persona") }
        if let key { request.setValue(key, forHTTPHeaderField: "apikey") }
        if let body { request.httpBody = body; request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        return request
    }
    public static func adminSummary(origin: HTTPSOrigin, token: String, session: SchoolSession, asOf: String? = nil) throws -> URLRequest {
        guard session.canReadAdmin, !token.isEmpty else { throw SchoolAPIError.forbidden }
        if let asOf, !validDay(asOf) { throw SchoolAPIError.invalidRequest }
        return try make(origin: origin, path: "/api/v1/school/work-queues" + (asOf.map { "?asOf=" + $0 } ?? ""), token: token, persona: session.activePersona)
    }
    public static func adminQueue(origin: HTTPSOrigin, token: String, session: SchoolSession, key: String, asOf: String, cursor: String?) throws -> URLRequest {
        guard session.canReadAdmin, !token.isEmpty else { throw SchoolAPIError.forbidden }
        guard queueKeys.contains(key), validDay(asOf), cursor == nil || UUID(uuidString: cursor!) != nil else { throw SchoolAPIError.invalidRequest }
        return try make(origin: origin, path: "/api/v1/school/work-queues/" + key + "?asOf=" + asOf + (cursor.map { "&cursor=" + $0 } ?? ""), token: token, persona: session.activePersona)
    }
    private static func validDay(_ value: String) -> Bool {
        guard value.count == 10 else { return false }
        let format = DateFormatter()
        format.locale = Locale(identifier: "en_US_POSIX")
        format.calendar = Calendar(identifier: .gregorian)
        format.timeZone = TimeZone(secondsFromGMT: 0)
        format.dateFormat = "yyyy-MM-dd"
        format.isLenient = false
        guard let date = format.date(from: value) else { return false }
        return format.string(from: date) == value
    }
}
