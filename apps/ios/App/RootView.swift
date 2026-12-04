import SwiftUI

struct RootView: View {
    @ObservedObject var model: AppModel
    @Binding var language: String
    @Environment(\.colorScheme) private var scheme
    @State private var email = ""
    @State private var password = ""
    @State private var code = ""
    private var copy: SchoolCopy { SchoolCopy(language: language) }
    private var palette: SchoolPalette { SchoolPalette(dark: scheme == .dark) }
    var body: some View {
        Group {
            if model.session?.canReadAdmin == true {
                AdminHome(model: model, copy: copy)
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 24) {
                        if model.session == nil {
                            Image(systemName: "book.closed.fill").font(.system(size: 40)).foregroundStyle(palette.primary)
                                .accessibilityHidden(true)
                            Text("مدرستي العربية").font(.largeTitle.bold()).foregroundStyle(palette.text)
                            if model.logoutPending {
                                RoundedGroup {
                                    Text(copy.problem("logout"))
                                    Button(copy.t("Erneut versuchen", "إعادة المحاولة")) { Task { await model.retryLogout() } }
                                        .buttonStyle(.glass)
                                }
                            } else {
                                RoundedGroup {
                                    Text(copy.t("Anmelden", "تسجيل الدخول")).font(.title2.bold())
                                    TextField(copy.t("E-Mail", "البريد الإلكتروني"), text: $email)
                                        .textContentType(.username).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                                        .environment(\.layoutDirection, .leftToRight).padding(14).background(palette.inset, in: RoundedRectangle(cornerRadius: 16))
                                    SecureField(copy.t("Passwort", "كلمة المرور"), text: $password)
                                        .textContentType(.password).padding(14).background(palette.inset, in: RoundedRectangle(cornerRadius: 16))
                                    Button {
                                        let secret = password; password = ""
                                        Task { await model.signIn(email: email, password: secret) }
                                    } label: { Text(copy.t("Anmelden", "تسجيل الدخول")).frame(maxWidth: .infinity).padding(.vertical, 8) }
                                        .buttonStyle(.glassProminent).tint(palette.primary)
                                        .disabled(email.isEmpty || password.isEmpty || model.busy || model.client == nil)
                                }
                                if model.client == nil { Text(copy.problem("configuration")) }
                            }
                        } else if model.session?.activePersona == "admin" {
                            RoundedGroup {
                                Text(copy.t("Bestätigung", "التحقق")).font(.title2.bold())
                                if model.factorID != nil {
                                    Text(copy.t("Code aus Ihrer Authenticator-App eingeben.", "أدخل الرمز من تطبيق المصادقة."))
                                    TextField(copy.t("6-stelliger Code", "رمز من ٦ أرقام"), text: $code)
                                        .keyboardType(.numberPad).textContentType(.oneTimeCode)
                                        .environment(\.layoutDirection, .leftToRight).padding(14).background(palette.inset, in: RoundedRectangle(cornerRadius: 16))
                                    Button(copy.t("Bestätigen", "تأكيد")) { let value = code; code = ""; Task { await model.verify(code: value) } }
                                        .buttonStyle(.glassProminent).disabled(model.busy || code.utf8.count != 6)
                                } else if model.factorChecked {
                                    Text(copy.t("Die erstmalige Authenticator-Einrichtung ist in diesem Entwicklungsschritt noch nicht verfügbar.", "إعداد المصادقة لأول مرة غير متاح في هذه النسخة التطويرية."))
                                } else {
                                    Button(copy.t("Erneut versuchen", "إعادة المحاولة")) { Task { await model.retry() } }.buttonStyle(.glass)
                                }
                            }
                        } else {
                            RoundedGroup {
                                Text(copy.t("Dieser Bereich wird noch nativ umgesetzt.", "هذا الدور قيد التطوير للتطبيق الأصلي.")).font(.headline)
                                Text(copy.t("Bitte verwenden Sie bis zur Freigabe den bestehenden Schulzugang.", "استخدم تطبيق المدرسة الحالي حتى اعتماد النسخة الجديدة."))
                            }
                        }
                        if model.busy { ProgressView().frame(maxWidth: .infinity) }
                        if let problem = model.problem { Text(copy.problem(problem)).foregroundStyle(.secondary) }
                        if model.session != nil {
                            Button(copy.t("Abmelden", "تسجيل الخروج"), role: .destructive) { Task { await model.signOut() } }
                                .buttonStyle(.glass).disabled(model.busy)
                        }
                    }.padding(20)
                }.background(palette.canvas)
            }
        }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button("Deutsch") { language = "de" }
                    Button("العربية") { language = "ar" }
                } label: { Image(systemName: "globe").accessibilityLabel(copy.t("Sprache", "اللغة")) }
            }
        }
    }
}
