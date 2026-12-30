import Foundation

/// Where the app leaves what the page said and the widgets read it: the folder they share, an App Group. Its name is `group.` and the app's
/// bundle id, in the entitlements of both. A widget opens no page and asks no site, so what isn't in here can't be on it.
extension Glance {
    static let folder: URL? = {
        var id = Bundle.main.bundleIdentifier ?? ""
        if id.hasSuffix(".widgets") { id.removeLast(".widgets".count) }
        return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group." + id)?.appendingPathComponent("glance", isDirectory: true)
    }()
    static let facts = "facts.json"

    /// Nil until the page has said anything, or once it has taken it back.
    static func read() -> Glance? {
        folder.flatMap { try? Data(contentsOf: $0.appendingPathComponent(facts)) }.flatMap { try? JSONDecoder().decode(Glance.self, from: $0) }
    }
}
