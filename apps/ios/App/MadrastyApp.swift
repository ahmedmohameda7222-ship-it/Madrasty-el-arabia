import SwiftUI

@main
struct MadrastyApp: App {
    @AppStorage("madrasty.interfaceLanguage") private var language = "de"
    @StateObject private var model = AppModel()
    var body: some Scene {
        WindowGroup {
            NavigationStack {
                RootView(model: model, language: $language)
            }
            .environment(\.locale, Locale(identifier: language))
            .environment(\.layoutDirection, language == "ar" ? .rightToLeft : .leftToRight)
        }
    }
}

@MainActor final class AppModel: ObservableObject {
    @Published private(set) var session: SchoolSession?
    @Published private(set) var summary: WorkSummary?
    @Published private(set) var factorID: String?
    @Published private(set) var factorChecked = false
    @Published private(set) var busy = false
    @Published private(set) var problem: String?
    @Published private(set) var logoutPending = false
    let client: SchoolClient?
    init() {
        let configured = Bundle.main.object(forInfoDictionaryKey: "MadrastyAPIOrigin") as? String ?? ""
        client = HTTPSOrigin(configured).map { SchoolClient(origin: $0) }
    }
    func signIn(email: String, password: String) async {
        guard !busy, let client else { problem = "configuration"; return }
        busy = true; problem = nil; summary = nil; factorID = nil; factorChecked = false
        defer { busy = false }
        do {
            session = try await client.signIn(email: email, password: password)
            logoutPending = false
            try await prepare()
        } catch { problem = errorCode(error) }
    }
    private func prepare() async throws {
        guard let client, let session else { return }
        if session.canReadAdmin { summary = try await client.summary() }
        else if session.activePersona == "admin" {
            factorID = try await client.verifiedFactor()
            factorChecked = true
        }
    }
    func retry() async {
        guard !busy else { return }
        busy = true; problem = nil; summary = nil
        defer { busy = false }
        do { try await prepare() } catch { problem = errorCode(error) }
    }
    func verify(code: String) async {
        guard !busy, let client, let factorID else { return }
        busy = true; problem = nil
        defer { busy = false }
        do {
            session = try await client.verifyFactor(id: factorID, code: code)
            summary = try await client.summary()
        } catch { problem = errorCode(error) }
    }
    func signOut() async {
        guard !busy, let client else { return }
        busy = true; problem = nil; session = nil; summary = nil; factorID = nil; factorChecked = false
        defer { busy = false }
        do { try await client.signOut(); logoutPending = false }
        catch { logoutPending = true; problem = "logout" }
    }
    func retryLogout() async {
        guard !busy, let client else { return }
        busy = true; problem = nil
        defer { busy = false }
        do { try await client.retryLogout(); logoutPending = false }
        catch { problem = "logout" }
    }
    func errorCode(_ error: Error) -> String {
        if let error = error as? SchoolAPIError {
            switch error {
            case .forbidden, .response(403): return "forbidden"
            case .response(401), .response(400): return "authentication"
            case .response(429): return "throttled"
            case .invalidConfiguration: return "configuration"
            case .sessionChanged: return "authentication"
            default: break
            }
        }
        return "unavailable"
    }
}

struct SchoolCopy {
    let language: String
    var arabic: Bool { language == "ar" }
    func t(_ de: String, _ ar: String) -> String { arabic ? ar : de }
    var locale: Locale { Locale(identifier: arabic ? "ar-EG" : "de-DE") }
    func number(_ number: Int) -> String { number.formatted(.number.locale(locale)) }
    func money(_ amount: Decimal, _ currency: String) -> String { amount.formatted(.currency(code: currency).locale(locale)) }
    func day(_ value: String) -> String {
        let parser = DateFormatter(); parser.locale = Locale(identifier: "en_US_POSIX")
        parser.timeZone = TimeZone(secondsFromGMT: 0); parser.dateFormat = "yyyy-MM-dd"
        guard let date = parser.date(from: value) else { return value }
        let output = DateFormatter(); output.locale = locale; output.timeZone = parser.timeZone; output.dateStyle = .long
        return output.string(from: date)
    }
    func queue(_ key: String) -> String {
        switch key {
        case "guardian_links": return t("Familienverknüpfungen zur Prüfung", "روابط الأسر للمراجعة")
        case "family_imports": return t("Offene Familienimporte", "دفعات استيراد مفتوحة")
        case "class_assignments": return t("Klassen mit fehlendem Einsatz", "فصول ينقصها تكليف")
        case "bounced_invites": return t("Nicht zugestellte Einladungen", "دعوات تعذّر تسليمها")
        case "unapproved_attendance": return t("Offene Anwesenheitsfreigaben", "حضور بانتظار الاعتماد")
        case "settlement_review": return t("Zahlungen zur Prüfung", "مدفوعات للمراجعة")
        default: return t("Nicht unterstützte Aufgabe", "مهمة غير مدعومة بعد")
        }
    }
    func problem(_ key: String) -> String {
        switch key {
        case "configuration": return t("Die App ist nicht korrekt eingerichtet.", "إعدادات التطبيق غير مكتملة.")
        case "forbidden": return t("Keine Berechtigung für diese Ansicht.", "لا توجد صلاحية لهذا العرض.")
        case "authentication": return t("Anmeldung oder Bestätigung fehlgeschlagen.", "تعذّر تسجيل الدخول أو التحقق.")
        case "throttled": return t("Bitte später erneut versuchen.", "حاول مرة أخرى لاحقًا.")
        case "logout": return t("Lokal abgemeldet. Server-Abmeldung noch ausstehend.", "تم تسجيل الخروج محليًا، وتأكيد الخادم معلق.")
        default: return t("Daten konnten nicht geladen werden.", "تعذّر تحميل البيانات.")
        }
    }
}
struct SchoolPalette {
    let dark: Bool
    var canvas: Color { dark ? Color(rgb: 0x121212) : Color(rgb: 0xF7F5EF) }
    var surface: Color { dark ? Color(rgb: 0x1C1C1C) : Color(rgb: 0xFCFBF7) }
    var primary: Color { dark ? Color(rgb: 0xAEC7F0) : Color(rgb: 0x365D91) }
    var text: Color { dark ? Color(rgb: 0xF2F1ED) : Color(rgb: 0x202521) }
    var secondary: Color { dark ? Color(rgb: 0xB1B1B1) : Color(rgb: 0x626864) }
    var inset: Color { dark ? Color(rgb: 0x303030) : Color(rgb: 0xEDEEEA) }
    static let hero = Color(rgb: 0x2355A0)
}
extension Color {
    init(rgb: UInt32) { self.init(red: Double((rgb >> 16) & 255) / 255, green: Double((rgb >> 8) & 255) / 255, blue: Double(rgb & 255) / 255) }
}
struct RoundedGroup<Content: View>: View {
    @Environment(\.colorScheme) private var scheme
    @ViewBuilder let content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 12) { content }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(SchoolPalette(dark: scheme == .dark).surface, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
    }
}
