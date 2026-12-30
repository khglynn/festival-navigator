import Foundation

/// What the page last said for the widgets. js/v3/glance.js has what each part means, and all of the thinking.
struct Glance: Codable, Hashable {
    struct Pick: Codable, Hashable {
        var name: String, stage: String
        /// Milliseconds, as a page has them.
        var at: Double, to: Double
        /// "8:15" and "9:30", on the festival's own clock. No `ends`: nobody printed one.
        var starts: String, ends: String
        /// Your colour, "#f56447", and how strongly you picked it, .5 to 1.
        var tint: String, glow: Double
        /// The glow of its card on the wall: you and your friends on it, the strongest first. And who they are, by their letters. A page from
        /// before either says neither, and then the glow is yours alone. A friend's name is never in here.
        var aura: [Light]?, friends: Friends?
        /// On the card alone: its name when there's little room, and what comes after it.
        var short: String?, after: String?

        var begins: Date { Date(timeIntervalSince1970: at / 1000) }
        var over: Date { Date(timeIntervalSince1970: to / 1000) }
    }
    struct Light: Codable, Hashable { var tint: String, glow: Double }
    struct Friends: Codable, Hashable {
        struct Pill: Codable, Hashable { var letter: String, tint: String, edge: String }
        /// Three at the most, or two and how many `more`. `say`: "are going too".
        var pills: [Pill], more: Int, say: String
    }
    struct Row: Codable, Hashable { var set: Int, say: String }
    struct Say: Codable, Hashable { var top: String, big: String, line: String, foot: String }
    struct Moment: Codable, Hashable {
        var from: Double, look: String, head: [String], next: Int, rows: [Row], still: String, say: Say
    }
    var tint: String, sets: [Pick], moments: [Moment]
}

extension Glance.Friends {
    /// "J, M and 2 more are going too"
    var aloud: String {
        let who = pills.map(\.letter) + (more > 0 ? ["\(more) more"] : [])
        return (who.count < 2 ? who.joined() : who.dropLast().joined(separator: ", ") + " and " + who[who.count - 1]) + " " + say
    }
}
