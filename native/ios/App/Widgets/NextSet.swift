import SwiftUI
import WidgetKit

/// Where to go next: on the Home Screen, wide or small, and on the lock screen. What each says is worked out by the page (js/v3/glance.js);
/// which of it is up when, by Shared/Drawing.swift. This only draws.
struct NextSet: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "next", provider: Drawings()) { NextFace(drawing: $0) }
            .configurationDisplayName("Where to next")
            .description("The next set you picked, and what’s after it. It keeps up with no signal.")
            .supportedFamilies([.systemMedium, .systemSmall, .accessoryRectangular, .accessoryCircular])
            .contentMarginsDisabled()
    }
}

extension Drawing: TimelineEntry {
    /// In a stack of widgets, this one is worth turning to on the night.
    var relevance: TimelineEntryRelevance? { TimelineEntryRelevance(score: moment?.look == "lanes" ? 10 : moment?.look == "list" ? 2 : 0) }
}
private struct Drawings: TimelineProvider {
    func placeholder(in context: Context) -> Drawing { Drawing(date: .now) }
    func getSnapshot(in context: Context, completion: @escaping (Drawing) -> Void) { completion(Drawing.all(of: Glance.read(), from: .now).drawings[0]) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Drawing>) -> Void) {
        let (drawings, again) = Drawing.all(of: Glance.read(), from: .now)
        completion(Timeline(entries: drawings, policy: again.map { .after($0) } ?? .never))
    }
}

struct NextFace: View {
    @Environment(\.widgetFamily) private var family
    let drawing: Drawing

    var body: some View {
        face(for: family).containerBackground(for: .widget) { ground(for: family) }
    }
    @ViewBuilder func face(for family: WidgetFamily) -> some View {
        switch family {
        case .accessoryRectangular: Locked(drawing: drawing)
        case .accessoryCircular: Ring(drawing: drawing)
        case .systemMedium where !drawing.rows.isEmpty: Wide(drawing: drawing)
        default: Square(drawing: drawing)
        }
    }
    @ViewBuilder func ground(for family: WidgetFamily) -> some View {
        switch family {
        case .accessoryRectangular, .accessoryCircular: Color.clear
        case .systemMedium where !drawing.rows.isEmpty: Color.page
        default: if let pick = drawing.next ?? drawing.rows.last?.pick { Glow(pick) } else { Glow(tint: drawing.tint) }
        }
    }
}

extension Drawing {
    var say: Glance.Say { moment?.say ?? Glance.Say(top: "", big: "Nothing picked yet", line: "Pick a set and it shows up here.", foot: "") }
}

/// A small timetable: a lane for each set, and a line where now is. A clash is two of them side by side.
private struct Wide: View {
    let drawing: Drawing
    var body: some View {
        GeometryReader { box in
            let across = box.size.width / 364, down = box.size.height / 170
            ZStack(alignment: .topLeading) {
                ForEach(Array(drawing.rows.enumerated()), id: \.offset) { lane, row in
                    Lane(pick: row.pick, say: row.say, drawing: drawing, width: box.size.width, across: across)
                        .offset(y: (40 + 41 * CGFloat(lane)) * down)
                }
                if drawing.lanes { NowLine(height: box.size.height).offset(x: 39 * across, y: 36 * down) }
                HStack(spacing: 5) {
                    HStack(spacing: 5) {
                        Text(head.0.uppercased())
                        Text(head.1.uppercased()).foregroundStyle(Color.lilac)
                    }
                    .font(.anton(21)).foregroundStyle(.white).layoutPriority(1)
                    Spacer(minLength: 8)
                    if let friends = drawing.next?.friends {
                        Pills(friends: friends)
                        Text(friends.say).font(.inter(11.5)).foregroundStyle(Color(hex: "#c6cbd6")).accessibilityHidden(true)
                    }
                }
                .lineLimit(1).minimumScaleFactor(0.6)
                .padding(.horizontal, 14).padding(.top, 11 * down)
            }
        }
    }
    private var head: (String, String) {
        if let minutes = drawing.minutes { return ("Next in", "\(minutes) min") }
        let said = drawing.moment?.head ?? []
        return (said.first ?? "", said.last ?? "")
    }
}

private struct Lane: View {
    let pick: Glance.Pick, say: String, drawing: Drawing, width: CGFloat, across: CGFloat
    private let height: CGFloat = 37

    private var isOn: Bool { pick.begins <= drawing.date }
    /// 3.3 points a minute, from the NOW line.
    private func x(_ when: Date) -> CGFloat { (39 + 3.3 * CGFloat(when.timeIntervalSince(drawing.date) / 60)) * across }

    var body: some View {
        if drawing.lanes {
            let from = max(x(pick.begins), -12), to = min(x(pick.over), width + 12)
            ZStack(alignment: .topLeading) {
                if from < width, to > from { block.frame(width: to - from, height: height).offset(x: from) }
                // In its block, after the line. One that starts too far along has its words before it.
                if from < width * 0.52 { words(.leading).padding(.leading, max(from + 9, 50 * across)).padding(.trailing, 10) }
                else { words(.trailing).padding(.leading, 50 * across).frame(width: min(from - 9, width - 14)) }
            }
            .frame(width: width, height: height, alignment: .topLeading)
        } else {
            words(.leading).padding(.horizontal, 11).frame(width: width - 28, height: height, alignment: .leading).background { block }.padding(.leading, 14)
        }
    }
    private var block: some View {
        Glow(pick).clipShape(.rect(cornerRadius: 8)).overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(.white.opacity(0.1), lineWidth: 1) }
    }
    private func words(_ side: HorizontalAlignment) -> some View {
        VStack(alignment: side, spacing: 3) {
            Text((isOn ? pick.name : "\(pick.name), \(pick.starts)").uppercased()).font(.anton(15)).foregroundStyle(.white)
            Text(say).font(.inter(10)).foregroundStyle(.white.opacity(0.9))
        }
        .lineLimit(1).minimumScaleFactor(0.7)
        .shadow(color: .page.opacity(0.5), radius: 2, y: 1)
        .frame(maxWidth: .infinity, alignment: side == .leading ? .leading : .trailing)
        .frame(height: height)
    }
}

private struct NowLine: View {
    @Environment(\.widgetRenderingMode) private var mode
    let height: CGFloat
    var body: some View {
        let plain = mode != .fullColor                            // in one colour, dark letters on violet would be white on white
        return Rectangle().fill(Color.nowLine).frame(width: 3, height: height)
            .shadow(color: .brand, radius: 4).shadow(color: .brand.opacity(0.6), radius: 10)
            .overlay(alignment: .top) {
                Text("NOW").font(.system(size: 9, weight: .heavy)).kerning(0.5).foregroundStyle(plain ? Color.white : Color.page).fixedSize()
                    .padding(.horizontal, 6).padding(.vertical, 3).background(plain ? Color.white.opacity(0.25) : Color.brand, in: .capsule)
                    .offset(y: height * 0.655)
            }
    }
}

/// One set, on its glow: the small widget, and the wide one with no sets to lay out.
private struct Square: View {
    let drawing: Drawing
    var body: some View {
        GeometryReader { box in
            VStack(alignment: .leading, spacing: 0) {
                Text(drawing.minutes.map { "In \($0) min" } ?? drawing.say.top).font(.inter(12))
                if let still = drawing.moment?.still, !still.isEmpty { Text(still).font(.inter(12)).opacity(0.92).padding(.top, 3) }
                Spacer(minLength: 4)
                let most: CGFloat = box.size.width > 200 ? 42 : 34
                Poster(drawing.say.big, most: most, width: box.size.width - 28, room: most * 2, eager: true)
                Text(drawing.say.line).font(.inter(12.5)).padding(.top, 8).lineLimit(2)
            }
            .minimumScaleFactor(0.75)
            .foregroundStyle(.white)
            .padding(EdgeInsets(top: 14, leading: 14, bottom: 14, trailing: 14))
            .frame(width: box.size.width, height: box.size.height, alignment: .leading)
        }
    }
}

// ---- the lock screen: one ink -------------------------------------------------------------------------------------------------------------
private struct Locked: View {
    let drawing: Drawing
    var body: some View {
        let say = drawing.say
        // The time is the news, so it's on top, and what comes after is at the foot. With no next set, the two trade places.
        let (over, under) = drawing.next == nil ? (say.top, say.line) : (say.line, say.foot)
        GeometryReader { box in
            VStack(alignment: .leading, spacing: 2) {
                if !over.isEmpty { Text(over).font(.system(size: 13, weight: .semibold)).opacity(0.9) }
                Poster(say.big, most: 31, width: box.size.width - 4)
                if !under.isEmpty { Text(under).font(.system(size: 13, weight: .medium)).opacity(0.85).lineLimit(over.isEmpty ? 2 : 1) }
            }
            .lineLimit(1).minimumScaleFactor(0.7)
            .frame(width: box.size.width, height: box.size.height, alignment: .leading)
        }
    }
}

/// The last hour before a set, running out.
private struct Ring: View {
    let drawing: Drawing
    var body: some View {
        ZStack {
            Circle().stroke(.white.opacity(0.28), lineWidth: 5.5)
            if let minutes = drawing.minutes {
                Circle().trim(from: 0, to: CGFloat(minutes) / 60).stroke(.white, style: StrokeStyle(lineWidth: 5.5, lineCap: .round)).rotationEffect(.degrees(-90))
            }
            VStack(spacing: 1) {
                Text(words.0).font(.anton(drawing.minutes == nil ? 18 : 25))
                Text(words.1).font(.system(size: 10, weight: .bold))
            }
            .lineLimit(1).minimumScaleFactor(0.6).padding(.horizontal, 9)
        }
        .padding(3)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(drawing.minutes.map { "\(drawing.say.big) in \($0) minutes" } ?? "\(drawing.say.big), \(drawing.say.line)")
    }
    private var words: (String, String) {
        if let minutes = drawing.minutes { return ("\(minutes)", "min") }
        if let next = drawing.next { return (next.starts, "next") }
        return drawing.rows.isEmpty ? ("PICK", "a set") : ("ON", "now")
    }
}
