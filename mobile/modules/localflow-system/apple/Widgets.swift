import SwiftUI
import WidgetKit

private struct Row: Decodable, Identifiable {
  let id: String
  let label: String
}

private struct Snapshot: TimelineEntry {
  let date = Date()
  let rows: [Row]
  let showLocked: Bool
}

private struct Source: TimelineProvider {
  let key: String
  func placeholder(in context: Context) -> Snapshot { Snapshot(rows: [], showLocked: false) }
  func getSnapshot(in context: Context, completion: @escaping (Snapshot) -> Void) { completion(read()) }
  func getTimeline(in context: Context, completion: @escaping (Timeline<Snapshot>) -> Void) {
    completion(Timeline(entries: [read()], policy: .never))
  }
  func read() -> Snapshot {
    struct Display: Decodable {
      let groups: [String: [Row]]
      let showLocked: Bool
    }
    let data = UserDefaults(suiteName: "group.app.localflow.mobile")?.data(forKey: "flow.widget") ?? Data()
    let display = try? JSONDecoder().decode(Display.self, from: data)
    return Snapshot(rows: display?.groups[key] ?? [], showLocked: display?.showLocked ?? false)
  }
}

private struct Panel: View {
  let title: String
  let key: String
  let entry: Snapshot
  @Environment(\.colorScheme) var scheme
  var background: Color { scheme == .dark ? Color(white: 0.09) : Color(red: 0.97, green: 0.96, blue: 0.93) }
  var accent: Color { scheme == .dark ? Color(red: 0.74, green: 0.83, blue: 0.64) : Color(red: 0.25, green: 0.37, blue: 0.21) }

  var content: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(title.uppercased()).tracking(1).font(.caption2.bold()).foregroundStyle(accent)
      if key == "actions" {
        action("New note", "square.and.pencil", "new")
        action("Dictate", "mic", "dictate")
        action("Ask Niwa", "sparkles", "ask")
      } else if entry.rows.isEmpty {
        Text(key == "page" ? "Choose a page in Settings" : "Open LocalFlow").font(.headline)
      } else {
        ForEach(entry.rows) { row in
          Link(destination: link(row.id)) {
            Label(row.label, systemImage: "doc").font(.headline).lineLimit(key == "page" ? 3 : 1)
              .frame(maxWidth: .infinity, alignment: .leading).privacySensitive(!entry.showLocked)
          }
        }
      }
    }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
      .widgetURL(entry.rows.first.map { link($0.id) } ?? URL(string: "localflow://computer"))
  }

  func link(_ id: String) -> URL {
    URL(string: "localflow://page/")!.appendingPathComponent(id)
  }
  func action(_ title: String, _ symbol: String, _ action: String) -> some View {
    Link(destination: URL(string: "localflow://quick/" + action)!) {
      Label(title, systemImage: symbol).font(.headline).frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  var body: some View {
    if #available(iOS 17, *) { content.containerBackground(background, for: .widget) }
    else { content.padding().background(background) }
  }
}

private struct FlowWidget: Widget {
  init() { self.init(key: "page", title: "Page") }
  init(key: String, title: String) { self.key = key; self.title = title }
  let key: String
  let title: String
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Flow." + key, provider: Source(key: key)) { entry in
      Panel(title: title, key: key, entry: entry)
    }.configurationDisplayName(title).description("Open " + title.lowercased() + " in LocalFlow.")
      .supportedFamilies(key == "page" ? [.systemSmall, .systemMedium] : [.systemMedium])
  }
}

@main
struct FlowWidgets: WidgetBundle {
  var body: some Widget {
    FlowWidget(key: "page", title: "Page")
    FlowWidget(key: "favorites", title: "Favorites")
    FlowWidget(key: "recent", title: "Recent pages")
    FlowWidget(key: "actions", title: "Quick actions")
  }
}
