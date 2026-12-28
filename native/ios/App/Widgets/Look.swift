import SwiftUI
import UIKit
import WidgetKit

/// The app's own look (assets/v3-tokens.css and js/v3/aura.js). Its two typefaces are the site's own files, made ready for iOS as the app is
/// built (native/fonts.mjs): Anton there stands in a line as tall as its letters.
extension Font {
    static func anton(_ size: CGFloat) -> Font { .custom("Anton-Regular", fixedSize: size) }
    static func inter(_ size: CGFloat) -> Font { .custom("Inter-Regular", fixedSize: size).weight(.semibold) }
}

extension Color {
    static let page = Color(hex: "#0c0a14"), card = Color(hex: "#1c1731"), brand = Color(hex: "#c084fc"), lilac = Color(hex: "#d8b4fe"), nowLine = Color(hex: "#e9d5ff")

    /// "#f56447"
    init(hex: String) {
        let n = Int(hex.dropFirst(), radix: 16) ?? 0xc084fc
        self.init(red: Double(n >> 16 & 255) / 255, green: Double(n >> 8 & 255) / 255, blue: Double(n & 255) / 255)
    }
}

/// A name in Anton, in capitals, as big as fits in a space: on one line, or on two where that lets it be a good deal bigger. It's measured by
/// its longest word too, so one is never broken in half.
struct Poster: View {
    private let text: String, size: CGFloat, lines: Int

    /// `most`: how big at the most. `room`: how tall the space is. `eager`: two lines whenever they're any bigger.
    init(_ name: String, most: CGFloat, width: CGFloat, room: CGFloat? = nil, eager: Bool = false) {
        text = name.uppercased()
        guard let font = UIFont(name: "Anton-Regular", size: 100) else { (size, lines) = (most * 0.7, 1); return }
        func wide(_ some: String) -> CGFloat { (some as NSString).size(withAttributes: [.font: font]).width }
        func fit(_ need: CGFloat, _ tall: CGFloat) -> CGFloat { min(most, tall, 98 * width / max(need, 1)) }
        let all = wide(text), longest = text.split(separator: " ").map { wide(String($0)) }.max() ?? all, tall = room ?? most
        // Words don't split evenly, so the longer of two lines is more than half.
        let one = fit(all, tall), two = fit(max(longest, all * 0.55), tall / 2)
        (size, lines) = two > one * (eager ? 1 : 1.25) ? (two, 2) : (one, 1)
    }
    var body: some View {
        Text(text).font(.anton(size)).lineLimit(lines).minimumScaleFactor(0.6).multilineTextAlignment(.leading)
            .shadow(color: .page.opacity(0.35), radius: 3, y: 1)
    }
}

/// Your pick's glow, as its card has it on the wall: your colour from one corner, as strong as you picked it, on the card's own dark. In
/// the app everyone else's colours come from the other corners. Nothing of theirs leaves it, so here the other corner is the app's violet.
struct Glow: View {
    /// On a Home Screen set to one colour, or to glass, iOS paints anything solid white. So there it's a thin pane.
    @Environment(\.widgetRenderingMode) private var mode
    let tint: String, strength: Double
    init(_ pick: Glance.Pick) { tint = pick.tint; strength = pick.glow }
    init(tint: String) { self.tint = tint; strength = 0.75 }

    var body: some View {
        if mode == .fullColor {
            ZStack {
                Color.card
                light(.brand, 0.8, from: UnitPoint(x: 1, y: -0.1))
                light(Color(hex: tint), strength, from: UnitPoint(x: 0, y: 1.1))
            }
        } else { Color.white.opacity(0.14) }
    }
    private func light(_ colour: Color, _ strength: Double, from corner: UnitPoint) -> some View {
        EllipticalGradient(stops: [.init(color: colour.opacity(strength), location: 0), .init(color: colour.opacity(strength * 0.5), location: 0.45), .init(color: colour.opacity(0), location: 0.78)],
                           center: corner, startRadiusFraction: 0, endRadiusFraction: 1.3)
    }
}
