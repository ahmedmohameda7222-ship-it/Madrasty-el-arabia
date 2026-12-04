import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public struct HTTPResult: Sendable { public let data: Data; public let status: Int }
private final class NoRedirect: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}
public actor SchoolClient {
    public typealias Transport = @Sendable (URLRequest) async throws -> HTTPResult
    private let origin: HTTPSOrigin
    private let transport: Transport
    private var provider: ProviderConfig?
    private var access: String?
    private var session: SchoolSession?
    private var ticket: String?
    private var pendingLogout: String?
    private var generation = 0
    private struct Token: Decodable { let access_token: String }
    private struct Ticket: Decodable { let ticket: String }
    private struct Factor: Decodable { let id: String; let status: String }
    private struct Challenge: Decodable { let id: String }

    public init(origin: HTTPSOrigin, transport: Transport? = nil) {
        self.origin = origin
        if let transport { self.transport = transport }
        else {
            let config = URLSessionConfiguration.ephemeral
            config.httpCookieStorage = nil
            config.urlCache = nil
            config.urlCredentialStorage = nil
            config.httpShouldSetCookies = false
            let http = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
            self.transport = { request in
                let (data, response) = try await http.data(for: request)
                guard let response = response as? HTTPURLResponse else { throw SchoolAPIError.invalidRequest }
                return HTTPResult(data: data, status: response.statusCode)
            }
        }
    }
    private func send(_ request: URLRequest) async throws -> Data {
        let response = try await transport(request)
        guard (200..<300).contains(response.status) else { throw SchoolAPIError.response(response.status) }
        return response.data
    }
    private func decoded<T: Decodable>(_ type: T.Type, _ request: URLRequest) async throws -> T {
        try JSONDecoder().decode(type, from: await send(request))
    }
    private func data(_ body: [String: String]) throws -> Data { try JSONEncoder().encode(body) }
    public func signIn(email: String, password: String) async throws -> SchoolSession {
        guard access == nil else { throw SchoolAPIError.invalidRequest }
        try await retryLogout()
        generation += 1
        let attempt = generation
        let config = try await decoded(Envelope<ProviderConfig>.self, SchoolRequest.make(origin: origin, path: "/api/v1/auth/config")).data
        let response = try await decoded(Token.self, SchoolRequest.make(origin: config.origin, path: "/auth/v1/token?grant_type=password", method: "POST", key: config.key, body: data(["email": email.trimmingCharacters(in: .whitespacesAndNewlines), "password": password])))
        let next = try await adopt(response.access_token, attempt: attempt, expected: nil)
        provider = config
        return next
    }
    private func adopt(_ token: String, attempt: Int, expected: SchoolSession?) async throws -> SchoolSession {
        guard !token.isEmpty else { throw SchoolAPIError.invalidRequest }
        let next = try await decoded(Envelope<SchoolSession>.self, SchoolRequest.make(origin: origin, path: "/api/v1/auth/session", token: token)).data
        guard next.personas.contains(next.activePersona) else { throw SchoolAPIError.forbidden }
        if let expected {
            guard next.accountId == expected.accountId, next.sessionId == expected.sessionId, next.activePersona == expected.activePersona, next.assurance == "aal2" else { throw SchoolAPIError.sessionChanged }
        }
        let revocation = try await decoded(Envelope<Ticket>.self, SchoolRequest.make(origin: origin, path: "/api/v1/auth/revocation-ticket", method: "POST", token: token, body: Data("{}".utf8))).data.ticket
        guard generation == attempt else { throw SchoolAPIError.sessionChanged }
        access = token; session = next; ticket = revocation
        return next
    }
    public func verifiedFactor() async throws -> String? {
        guard let access, let session, session.activePersona == "admin" else { throw SchoolAPIError.forbidden }
        let attempt = generation
        let factors = try await decoded(Envelope<[Factor]>.self, SchoolRequest.make(origin: origin, path: "/api/v1/auth/mfa/factors", token: access, persona: session.activePersona)).data
        guard generation == attempt else { throw SchoolAPIError.sessionChanged }
        return factors.first(where: { $0.status == "verified" })?.id
    }
    public func verifyFactor(id: String, code: String) async throws -> SchoolSession {
        guard let access, let session, let provider, session.activePersona == "admin", UUID(uuidString: id) != nil,
              code.utf8.count == 6, code.utf8.allSatisfy({ (48...57).contains($0) }) else { throw SchoolAPIError.invalidRequest }
        let attempt = generation
        let path = "/auth/v1/factors/" + id
        let challenge = try await decoded(Challenge.self, SchoolRequest.make(origin: provider.origin, path: path + "/challenge", method: "POST", token: access, key: provider.key, body: Data("{}".utf8)))
        guard generation == attempt else { throw SchoolAPIError.sessionChanged }
        let token = try await decoded(Token.self, SchoolRequest.make(origin: provider.origin, path: path + "/verify", method: "POST", token: access, key: provider.key, body: data(["challenge_id": challenge.id, "code": code])))
        return try await adopt(token.access_token, attempt: attempt, expected: session)
    }
    public func summary(asOf: String? = nil) async throws -> WorkSummary {
        guard let access, let session else { throw SchoolAPIError.forbidden }
        let attempt = generation
        let result = try await decoded(Envelope<WorkSummary>.self, SchoolRequest.adminSummary(origin: origin, token: access, session: session, asOf: asOf)).data
        guard generation == attempt else { throw SchoolAPIError.sessionChanged }
        return result
    }
    public func queue(key: String, asOf: String, cursor: String? = nil) async throws -> Envelope<QueuePage> {
        guard let access, let session else { throw SchoolAPIError.forbidden }
        let attempt = generation
        let result = try await decoded(Envelope<QueuePage>.self, SchoolRequest.adminQueue(origin: origin, token: access, session: session, key: key, asOf: asOf, cursor: cursor))
        guard generation == attempt else { throw SchoolAPIError.sessionChanged }
        return result
    }
    public func signOut() async throws {
        generation += 1
        let oldAccess = access
        pendingLogout = ticket ?? pendingLogout
        access = nil; session = nil; provider = nil; ticket = nil
        if let oldAccess {
            do {
                _ = try await send(SchoolRequest.make(origin: origin, path: "/api/v1/auth/sign-out", method: "POST", token: oldAccess, body: Data(#"{"allDevices":false}"#.utf8)))
                pendingLogout = nil
                return
            } catch { if pendingLogout == nil { throw error } }
        }
        try await retryLogout()
    }
    public func retryLogout() async throws {
        guard let pendingLogout else { return }
        let body = try JSONSerialization.data(withJSONObject: ["ticket": pendingLogout, "allDevices": false])
        do { _ = try await send(SchoolRequest.make(origin: origin, path: "/api/v1/auth/revoke", method: "POST", body: body)) }
        catch SchoolAPIError.response(401) { self.pendingLogout = nil; return }
        self.pendingLogout = nil
    }
}
