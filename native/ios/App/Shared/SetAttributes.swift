import ActivityKit

/// The card on the lock screen and in the Dynamic Island. One a night: what's on it changes.
@available(iOS 16.1, *)
struct SetAttributes: ActivityAttributes {
    /// The next set, and the one the card turns to by itself when that starts. iOS draws a card again once, at the time it's told, so with no
    /// signal two is as far as it goes. Each open of the app gives it the next two.
    struct ContentState: Codable, Hashable {
        var first: Glance.Pick, then: Glance.Pick?
    }
}
