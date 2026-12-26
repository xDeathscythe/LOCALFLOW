import ExpoModulesCore
import CoreSpotlight
import WidgetKit
import VisionKit
import UIKit
import UniformTypeIdentifiers

// Intents and quick actions can arrive before React is running. Never put input in
// a URL, widget defaults, or a shared file.
public final class FlowSubscriber: ExpoAppDelegateSubscriber {
  static var queue: [[String: String]] = []
  static weak var listener: LocalFlowSystemModule?

  public static func enqueue(_ command: [String: String]) {
    queue.append(command)
    listener?.sendEvent("onAction", [:])
  }

  public func application(_ application: UIApplication, performActionFor item: UIApplicationShortcutItem,
                          completionHandler: @escaping (Bool) -> Void) {
    Self.enqueue(["action": item.type])
    completionHandler(true)
  }

  public func application(_ application: UIApplication, continue activity: NSUserActivity,
                          restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
    guard activity.activityType == CSSearchableItemActionType,
          let id = activity.userInfo?[CSSearchableItemActivityIdentifier] as? String else { return false }
    Self.enqueue(["action": "open", "id": id])
    return true
  }
}

public final class LocalFlowSystemModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LocalFlowSystem")
    Events("onAction")
    AsyncFunction("takeActions") { () -> [[String: String]] in
      FlowSubscriber.listener = self
      defer { FlowSubscriber.queue.removeAll() }
      return FlowSubscriber.queue
    }.runOnQueue(.main)

    AsyncFunction("publishWidgets") { (snapshot: String) in
      let defaults = UserDefaults(suiteName: "group.app.localflow.mobile")
      let data = Data(snapshot.utf8)
      if defaults?.data(forKey: "flow.widget") != data {
        defaults?.set(data, forKey: "flow.widget")
        WidgetCenter.shared.reloadAllTimelines()
      }
    }
    AsyncFunction("publishSearch") { (pages: [[String: String]]) async throws in
      let index = CSSearchableIndex(name: "LocalFlowPages", protectionClass: .complete)
      let domain = "app.localflow.pages"
      try await index.deleteSearchableItems(withDomainIdentifiers: [domain])
      let items = pages.compactMap { page -> CSSearchableItem? in
        guard let id = page["id"], let label = page["label"] else { return nil }
        let attributes = CSSearchableItemAttributeSet(contentType: .text)
        attributes.title = label
        let item = CSSearchableItem(uniqueIdentifier: id, domainIdentifier: domain, attributeSet: attributes)
        item.expirationDate = .distantFuture
        return item
      }
      if !items.isEmpty { try await index.indexSearchableItems(items) }
    }

    AsyncFunction("readImage") { (uri: String) async throws in
      guard ImageAnalyzer.isSupported, let url = URL(string: uri), url.isFileURL,
            let image = UIImage(contentsOfFile: url.path) else { throw FlowError.unavailable }
      let analysis = try await ImageAnalyzer().analyze(image, configuration: .init([.text, .machineReadableCode]))
      try await MainActor.run {
        guard let presenter = self.appContext?.utilities?.currentViewController() else { throw FlowError.unavailable }
        let view = UIImageView(image: image)
        view.contentMode = .scaleAspectFit
        view.isUserInteractionEnabled = true
        view.backgroundColor = .systemBackground
        let interaction = ImageAnalysisInteraction()
        view.addInteraction(interaction)
        interaction.analysis = analysis
        interaction.preferredInteractionTypes = .automatic
        let controller = UIViewController()
        controller.view = view
        controller.title = "Select text or a code"
        controller.navigationItem.rightBarButtonItem = UIBarButtonItem(systemItem: .done, primaryAction: UIAction { [weak controller] _ in
          controller?.dismiss(animated: true)
        })
        presenter.present(UINavigationController(rootViewController: controller), animated: true)
      }
    }
  }
}

private enum FlowError: LocalizedError {
  case unavailable
  var errorDescription: String? { "Live Text needs a supported iPhone or iPad and a downloaded picture." }
}
