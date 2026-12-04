import SwiftUI

struct AdminHome: View {
    @ObservedObject var model: AppModel
    let copy: SchoolCopy
    @Environment(\.colorScheme) private var scheme
    @Environment(\.dynamicTypeSize) private var size
    private var palette: SchoolPalette { SchoolPalette(dark: scheme == .dark) }
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                if let summary = model.summary {
                    if let day = summary.today { Text(copy.day(day)).font(.subheadline).foregroundStyle(palette.secondary) }
                    hero(summary)
                    if let overview = summary.overview {
                        metrics(overview)
                        if let value = overview.attendance { attendance(value, today: summary.today) }
                        if let value = overview.finance { finance(value) }
                        if let days = overview.schoolDays {
                            RoundedGroup {
                                Text(copy.t("Nächster Schultag", "اليوم الدراسي القادم")).font(.headline)
                                Text(days.next.map(copy.day) ?? copy.t("Kein weiterer Schultag geplant.", "لا يوجد يوم دراسي قادم محدد.")).font(.title2.bold())
                            }
                        }
                    }
                } else if model.busy {
                    ProgressView().frame(maxWidth: .infinity).padding(40)
                } else {
                    RoundedGroup {
                        Text(copy.problem(model.problem ?? "unavailable"))
                        Button(copy.t("Erneut versuchen", "إعادة المحاولة")) { Task { await model.retry() } }.buttonStyle(.glass)
                    }
                }
            }.padding(20)
        }
        .background(palette.canvas)
        .foregroundStyle(palette.text)
        .navigationTitle(copy.t("Startseite", "الرئيسية"))
        .refreshable { await model.retry() }
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button { Task { await model.signOut() } } label: {
                    Image(systemName: "rectangle.portrait.and.arrow.right").accessibilityLabel(copy.t("Abmelden", "تسجيل الخروج"))
                }.disabled(model.busy)
            }
        }
    }
    private func hero(_ summary: WorkSummary) -> some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 12) {
                Text(copy.t("Aufgaben der Schule", "مهام المدرسة")).font(.headline)
                Text(summary.requiresSetup ? copy.t("Schule muss eingerichtet werden", "إعدادات المدرسة مطلوبة") : summary.openCount > 0 ? copy.t("\(copy.number(summary.openCount)) offene Aufgaben", "\(copy.number(summary.openCount)) مهام مفتوحة") : summary.hasUnavailable ? copy.t("Nicht alle Aufgaben verfügbar", "تعذّر تحميل بعض المهام") : summary.allDone ? copy.t("Alles erledigt", "كل المهام خلصت") : copy.t("Nicht verfügbar", "غير متاح")).font(.title2.bold())
                ForEach(Array(summary.visibleQueues.filter { ($0.count ?? 0) > 0 }.prefix(2))) { row in
                    Text("\(copy.number(row.count ?? 0)) \(copy.queue(row.key))").font(.subheadline).foregroundStyle(Color(rgb: 0xDCE7F5))
                }
                if summary.hasUnavailable && summary.openCount > 0 { Text(copy.t("Einige Aufgaben nicht verfügbar", "بعض المهام غير متاحة")).font(.caption) }
                if !summary.requiresSetup, let client = model.client, summary.asOf != nil {
                    NavigationLink { TasksView(client: client, initial: summary, copy: copy) } label: {
                        Text(copy.t("Aufgaben öffnen", "فتح المهام")).font(.headline).padding(.horizontal, 18).padding(.vertical, 12)
                            .frame(minHeight: 44).foregroundStyle(SchoolPalette.hero).background(.white, in: Capsule())
                    }.buttonStyle(.plain)
                }
            }
            if !size.isAccessibilitySize {
                Image("NotebookAdmin").resizable().scaledToFit().frame(width: 92).accessibilityHidden(true)
            }
        }.frame(maxWidth: .infinity, alignment: .leading).padding(18)
            .foregroundStyle(.white).background(SchoolPalette.hero, in: RoundedRectangle(cornerRadius: 30, style: .continuous))
    }
    @ViewBuilder private func metrics(_ overview: Overview) -> some View {
        let values = [(copy.t("Schüler", "الطلبة"), overview.students), (copy.t("Klassen", "الفصول"), overview.classes), (copy.t("Lehrkräfte", "المدرسون"), overview.teachers)].compactMap { label, value in value.map { (label, $0) } }
        if !values.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Text(copy.t("Schulübersicht", "نظرة على المدرسة")).font(.title2.bold())
                RoundedGroup {
                    ViewThatFits(in: .horizontal) {
                        HStack(alignment: .top, spacing: 16) { metricValues(values) }
                        VStack(alignment: .leading, spacing: 12) { metricValues(values) }
                    }
                }
            }
        }
    }
    private func metricValues(_ values: [(String, Int)]) -> some View {
        ForEach(values.indices, id: \.self) { i in
            VStack(alignment: .leading, spacing: 5) {
                Text(copy.number(values[i].1)).font(.title.bold()).monospacedDigit()
                Text(values[i].0).font(.subheadline).foregroundStyle(palette.secondary)
            }.frame(maxWidth: .infinity, alignment: .leading)
        }
    }
    private func attendance(_ value: Attendance, today: String?) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(value.date == today ? copy.t("Heutiger Schultag", "اليوم الدراسي") : copy.t("Letzter Schultag", "آخر يوم دراسي")).font(.title2.bold())
            RoundedGroup {
                Text(copy.day(value.date)).font(.subheadline).foregroundStyle(palette.secondary)
                if let percent = value.percent {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 18) { ring(percent); attendanceValues(value) }
                        VStack(alignment: .leading, spacing: 12) { ring(percent); attendanceValues(value) }
                    }
                } else { Text(copy.t("Noch keine bestätigte Anwesenheit.", "لا يوجد حضور معتمد حتى الآن.")) }
                Text(copy.t("Bestätigte Klassen", "فصول تم اعتمادها") + ": \(copy.number(value.approvedClasses)) / \(copy.number(value.expectedClasses))").font(.subheadline).foregroundStyle(palette.secondary)
            }
        }
    }
    private func ring(_ percent: Int) -> some View {
        ZStack {
            Circle().stroke(palette.inset, lineWidth: 9)
            Circle().trim(from: 0, to: CGFloat(percent) / 100).stroke(palette.primary, style: StrokeStyle(lineWidth: 9, lineCap: .round)).rotationEffect(.degrees(-90))
            Text(copy.number(percent) + "%").font(.headline).monospacedDigit()
        }.frame(width: 88, height: 88).accessibilityElement(children: .combine)
    }
    private func attendanceValues(_ value: Attendance) -> some View {
        VStack(spacing: 7) {
            LabeledContent(copy.t("Anwesend", "حاضر"), value: copy.number(value.present))
            LabeledContent(copy.t("Verspätet", "متأخر"), value: copy.number(value.late))
            LabeledContent(copy.t("Abwesend", "غائب"), value: copy.number(value.absent))
        }.font(.subheadline)
    }
    private func finance(_ value: Finance) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(copy.t("Finanzen", "الحسابات")).font(.title2.bold())
            RoundedGroup {
                Text(value.month + " · " + copy.t("Einnahmen nach Erstattungen", "المتحصلات بعد الاسترداد")).font(.subheadline).foregroundStyle(palette.secondary)
                Text(copy.money(value.total, value.currency)).font(.largeTitle.bold()).monospacedDigit()
                LabeledContent(copy.t("Barzahlung", "نقدي"), value: copy.money(Decimal(value.cash) / 100, value.currency))
                LabeledContent(copy.t("Überweisung", "تحويل بنكي"), value: copy.money(Decimal(value.bank) / 100, value.currency))
            }
        }
    }
}
