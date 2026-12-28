import ActivityKit
import WebKit
import WidgetKit

/// Takes what the page says for the Home Screen, the lock screen and the Dynamic Island (js/v3/glance.js), keeps it where the widgets read
/// it, and puts up the card. The page looks for this handler, `glance`, before it says anything, so an app from before it is told nothing.
///
///     {glance: {…}}    the widgets' facts for the rest of the festival (Shared/Glance.swift)
///     {glance: null}   nobody here has a name: they go
///     {live: {…}}      the card: {night, first, then}
///     {live: null}     nothing near: it comes down
@available(iOS 17.0, *)
@MainActor final class Glances: NSObject, WKScriptMessageHandler {
    private let home: URL
    private var last = Task {}

    init(home: URL) { self.home = home }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        let from = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, from.protocol == home.scheme, from.host == home.host, let said = message.body as? [String: Any] else { return }
        if let glance = said["glance"] { keep(glance as? [String: Any]) }
        if let live = said["live"] {
            let night = (live as? [String: Any])?["night"] as? String, card = Self.card(live)
            // One change to the card at a time, in the order they came.
            last = Task { [last] in await last.value; await Self.show(card, night: night ?? "") }
        }
    }

    private func keep(_ glance: [String: Any]?) {
        guard let folder = Glance.folder else { return }
        let file = folder.appendingPathComponent(Glance.facts)
        // Sorted, so the same thing said twice is the same file, and nothing is drawn again for it.
        let data = glance.flatMap { JSONSerialization.isValidJSONObject($0) ? try? JSONSerialization.data(withJSONObject: $0, options: .sortedKeys) : nil }
        guard data != (try? Data(contentsOf: file)) else { return }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        if let data { try? data.write(to: file, options: .atomic) } else { try? FileManager.default.removeItem(at: file) }
        WidgetCenter.shared.reloadAllTimelines()
    }

    // ---- the card -------------------------------------------------------------------------------------------------------------------------
    private typealias Card = Activity<SetAttributes>

    private static func card(_ said: Any) -> SetAttributes.ContentState? {
        guard let said = said as? [String: Any], JSONSerialization.isValidJSONObject(said), let data = try? JSONSerialization.data(withJSONObject: said) else { return nil }
        return try? JSONDecoder().decode(SetAttributes.ContentState.self, from: data)
    }

    /// iOS takes a card down eight hours after it went up, and a festival day is longer. So one that's been up for four is swapped for a new
    /// one when the app is open. And a card somebody swiped away stays away for the night: this is how that's told from one iOS took down.
    /// It's a file, because Apple asks an app that keeps anything in UserDefaults to file a reason.
    private struct Kept: Codable { var night: String, began: Date }
    private static let kept = Glance.folder?.appendingPathComponent("card.json"), eightHours: TimeInterval = 8 * 3600

    private static func show(_ card: SetAttributes.ContentState?, night: String) async {
        let up = Card.activities.filter { $0.activityState == .active || $0.activityState == .stale }
        let was = kept.flatMap { try? Data(contentsOf: $0) }.flatMap { try? JSONDecoder().decode(Kept.self, from: $0) }
        let age = was.map { Date.now.timeIntervalSince($0.began) } ?? .infinity
        guard let card else {
            if !up.isEmpty, let kept { try? FileManager.default.removeItem(at: kept) }
            for one in Card.activities { await one.end(nil, dismissalPolicy: .immediate) }
            return
        }
        // Out of date the moment the first set starts, which is when iOS draws it again with the second.
        let content = ActivityContent(state: card, staleDate: card.first.begins)
        if let one = up.first, age < eightHours / 2 || UIApplication.shared.applicationState != .active { await one.update(content); return }
        if up.isEmpty, was?.night == night, age < eightHours { return }
        guard ActivityAuthorizationInfo().areActivitiesEnabled, let new = try? Card.request(attributes: SetAttributes(), content: content) else {
            await up.first?.update(content)
            return
        }
        if let kept, let data = try? JSONEncoder().encode(Kept(night: night, began: .now)) {
            try? FileManager.default.createDirectory(at: kept.deletingLastPathComponent(), withIntermediateDirectories: true)
            try? data.write(to: kept, options: .atomic)
        }
        for one in Card.activities where one.id != new.id { await one.end(nil, dismissalPolicy: .immediate) }
    }
}
