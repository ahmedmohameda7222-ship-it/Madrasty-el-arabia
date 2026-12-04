import SwiftUI

struct TasksView: View {
    let client: SchoolClient
    let initial: WorkSummary
    let copy: SchoolCopy
    @State private var current: WorkSummary?
    @State private var day: Date
    @State private var busy = false
    @State private var failed = false
    init(client: SchoolClient, initial: WorkSummary, copy: SchoolCopy) {
        self.client = client; self.initial = initial; self.copy = copy
        let format = DateFormatter(); format.locale = Locale(identifier: "en_US_POSIX"); format.dateFormat = "yyyy-MM-dd"
        format.timeZone = TimeZone(secondsFromGMT: 0)
        _day = State(initialValue: initial.asOf.flatMap { format.date(from: $0) } ?? Date())
        _current = State(initialValue: initial)
    }
    var body: some View {
        List {
            Section {
                DatePicker(copy.t("Aufgaben bis zum Datum", "المهام حتى تاريخ"), selection: $day, displayedComponents: .date)
                    .environment(\.timeZone, TimeZone(secondsFromGMT: 0)!)
                Button(copy.t("Aufgaben anzeigen", "عرض المهام")) { Task { await load() } }.disabled(busy)
            }
            if busy { ProgressView() }
            else if failed {
                Section {
                    Text(copy.t("Daten nicht verfügbar", "البيانات غير متاحة"))
                    Button(copy.t("Erneut versuchen", "إعادة المحاولة")) { Task { await load() } }
                }
            } else if let current, let asOf = current.asOf {
                Section {
                    if current.allDone { Text(copy.t("Alles erledigt", "كل المهام خلصت")) }
                    ForEach(current.visibleQueues.filter { $0.state == "unavailable" || ($0.count ?? 0) > 0 }) { row in
                        queueRow(row, asOf: asOf)
                    }
                    if current.visibleQueues.contains(where: { $0.count == 0 }) {
                        DisclosureGroup(copy.t("Alle Aufgaben", "كل المهام")) {
                            ForEach(current.visibleQueues.filter { $0.count == 0 }) { row in queueRow(row, asOf: asOf) }
                        }
                    }
                }
            } else { Text(copy.t("Nicht verfügbar", "غير متاح")) }
        }.listStyle(.insetGrouped)
            .navigationTitle(copy.t("Aufgaben", "المهام"))
            .refreshable { await load() }
    }
    @ViewBuilder private func queueRow(_ row: QueueSummary, asOf: String) -> some View {
        if let count = row.count {
            NavigationLink {
                QueueItemsView(client: client, key: row.key, asOf: asOf, copy: copy)
            } label: {
                HStack { Text(copy.queue(row.key)); Spacer(); Text(copy.number(count)).monospacedDigit().foregroundStyle(.secondary) }
                    .frame(minHeight: 44)
            }
        } else {
            VStack(alignment: .leading) {
                Text(copy.queue(row.key)); Text(copy.t("Nicht verfügbar", "غير متاح")).font(.caption).foregroundStyle(.secondary)
            }
        }
    }
    private func load() async {
        guard !busy else { return }
        busy = true; failed = false
        defer { busy = false }
        let format = DateFormatter(); format.locale = Locale(identifier: "en_US_POSIX"); format.dateFormat = "yyyy-MM-dd"; format.timeZone = TimeZone(secondsFromGMT: 0)
        do { current = try await client.summary(asOf: format.string(from: day)) }
        catch { current = nil; failed = true }
    }
}
struct QueueItemsView: View {
    let client: SchoolClient
    let key: String
    let asOf: String
    let copy: SchoolCopy
    @State private var rows: [QueueItem] = []
    @State private var cursor: String?
    @State private var loaded = false
    @State private var busy = false
    @State private var failed = false
    var body: some View {
        List {
            Section {
                Text(copy.day(asOf)).foregroundStyle(.secondary)
                Text(copy.t("Leseliste. Die zugehörigen Bearbeitungsansichten werden noch nativ umgesetzt.", "قائمة للعرض فقط. شاشات تنفيذ المهام قيد التطوير الأصلي.")).font(.footnote)
            }
            if !loaded && busy { ProgressView() }
            if loaded && rows.isEmpty { Text(copy.t("Keine offenen Aufgaben", "لا توجد مهام مفتوحة")) }
            ForEach(rows) { row in
                VStack(alignment: .leading, spacing: 6) {
                    Text(copy.arabic ? row.titleAr : row.titleDe).font(.headline)
                    Text(copy.arabic ? row.detailAr : row.detailDe).foregroundStyle(.secondary)
                }.padding(.vertical, 6)
            }
            if failed {
                Text(copy.t("Daten nicht verfügbar", "البيانات غير متاحة"))
                Button(copy.t("Erneut versuchen", "إعادة المحاولة")) { Task { await load(more: loaded) } }.disabled(busy)
            } else if cursor != nil {
                Button(copy.t("Weitere anzeigen", "عرض المزيد")) { Task { await load(more: true) } }.disabled(busy)
            }
        }.listStyle(.insetGrouped).navigationTitle(copy.queue(key))
            .task { if !loaded { await load(more: false) } }
            .refreshable { await load(more: false) }
    }
    private func load(more: Bool) async {
        guard !busy else { return }
        busy = true; failed = false
        defer { busy = false }
        do {
            let result = try await client.queue(key: key, asOf: asOf, cursor: more ? cursor : nil)
            rows = more ? rows + result.data.items.filter { new in !rows.contains(where: { $0.id == new.id }) } : result.data.items
            cursor = result.meta?.nextCursor; loaded = true
        } catch { if !more { rows = []; loaded = false }; failed = true }
    }
}
