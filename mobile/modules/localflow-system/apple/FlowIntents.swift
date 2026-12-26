import AppIntents
internal import LocalFlowSystem

struct CreateFlowPage: AppIntent {
  static var title: LocalizedStringResource = "Create a page"
  static var openAppWhenRun = true
  @Parameter(title: "Title") var name: String
  @Parameter(title: "Text") var body: String?
  func perform() async throws -> some IntentResult {
    await FlowSubscriber.enqueue(["action": "new", "name": name, "text": body ?? ""])
    return .result()
  }
}

struct SearchFlow: AppIntent {
  static var title: LocalizedStringResource = "Search pages"
  static var openAppWhenRun = true
  @Parameter(title: "Search for") var query: String
  func perform() async throws -> some IntentResult {
    await FlowSubscriber.enqueue(["action": "search", "text": query])
    return .result()
  }
}

struct AppendFlowText: AppIntent {
  static var title: LocalizedStringResource = "Add text to a page"
  static var openAppWhenRun = true
  @Parameter(title: "Page title") var name: String
  @Parameter(title: "Text") var body: String
  func perform() async throws -> some IntentResult {
    await FlowSubscriber.enqueue(["action": "append", "name": name, "text": body])
    return .result()
  }
}

struct OpenFlowPage: AppIntent {
  static var title: LocalizedStringResource = "Open a page"
  static var openAppWhenRun = true
  @Parameter(title: "Page title") var name: String
  func perform() async throws -> some IntentResult {
    await FlowSubscriber.enqueue(["action": "open", "name": name])
    return .result()
  }
}

struct FlowShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(intent: CreateFlowPage(), phrases: ["Create a page in \(.applicationName)"], shortTitle: "Create page", systemImageName: "square.and.pencil")
    AppShortcut(intent: SearchFlow(), phrases: ["Search pages in \(.applicationName)"], shortTitle: "Search", systemImageName: "magnifyingglass")
    AppShortcut(intent: AppendFlowText(), phrases: ["Add text to a page in \(.applicationName)"], shortTitle: "Add text", systemImageName: "text.append")
    AppShortcut(intent: OpenFlowPage(), phrases: ["Open a page in \(.applicationName)"], shortTitle: "Open page", systemImageName: "doc")
  }
}
