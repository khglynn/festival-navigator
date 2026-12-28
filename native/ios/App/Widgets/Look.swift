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

/// A set's glow, as its card has it on the wall (js/v3/aura.js): a light for each of you on it, in your own colours and as strong as each
/// picked it, from four corners in turn, on the card's own dark.
struct Glow: View {
    /// On a Home Screen set to one colour, or to glass, iOS paints anything solid white. So there it's a thin pane.
    @Environment(\.widgetRenderingMode) private var mode
    private let lights: [Glance.Light]
    init(_ pick: Glance.Pick) { lights = pick.aura ?? [Glance.Light(tint: pick.tint, glow: pick.glow)] }
    /// With no set to show: your colour, and the app's own violet.
    init(tint: String) { lights = [Glance.Light(tint: tint, glow: 0.75), Glance.Light(tint: "#c084fc", glow: 0.75)] }

    private static let corners = [UnitPoint(x: 0.2, y: 1.2), UnitPoint(x: 0.85, y: -0.2), UnitPoint(x: -0.15, y: 0.3), UnitPoint(x: 1.15, y: 0.7)]

    var body: some View {
        if mode == .fullColor {
            ZStack {
                Color.card
                // The first is on top.
                ForEach(Array(lights.enumerated().reversed()), id: \.offset) { place, light in
                    let colour = Color(hex: light.tint)
                    EllipticalGradient(stops: [.init(color: colour.opacity(light.glow), location: 0), .init(color: colour.opacity(light.glow * 0.5), location: 0.45), .init(color: colour.opacity(0), location: 0.78)],
                                       center: Self.corners[place % 4], startRadiusFraction: 0, endRadiusFraction: 1.3)
                }
            }
        } else { Color.white.opacity(0.14) }
    }
}

/// Who else is going, by the letter and the colour their mark has on the wall.
struct Pills: View {
    @Environment(\.widgetRenderingMode) private var mode
    let friends: Glance.Friends
    var body: some View {
        HStack(spacing: 4) {
            ForEach(Array(friends.pills.enumerated()), id: \.offset) { _, one in pill(one.letter, fill: Color(hex: one.tint).opacity(0.55), edge: Color(hex: one.edge)) }
            if friends.more > 0 { pill("+\(friends.more)", fill: .page.opacity(0.55), edge: .white.opacity(0.55)) }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(friends.aloud)
    }
    private func pill(_ words: String, fill: Color, edge: Color) -> some View {
        Text(words).font(.system(size: 9, weight: .heavy)).foregroundStyle(.white).lineLimit(1).fixedSize()
            .padding(.horizontal, 5).frame(minWidth: 20, minHeight: 16)
            .background(mode == .fullColor ? fill : Color.white.opacity(0.2), in: .capsule)
            .overlay { Capsule().strokeBorder(mode == .fullColor ? edge : Color.white.opacity(0.7), lineWidth: 1.3) }
    }
}
