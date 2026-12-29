import ActivityKit
import SwiftUI
import WidgetKit

/// The way to the next set, in any app: on the lock screen, in the Dynamic Island, and there held open. iOS runs the clock. When the first
/// set starts the card is out of date, iOS draws it once more, and it's about the second (Shared/SetAttributes.swift).
struct SetCard: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: SetAttributes.self) { context in
            CardFace(card: Card(context.state, turned: context.isStale))
                .activityBackgroundTint(.page)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            let card = Card(context.state, turned: context.isStale)
            // Its top line is well in from the sides: iOS rounds off what's in the corners.
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Text(card.top).font(.inter(14)).padding(.leading, 33).padding(.top, 15).lineLimit(1).minimumScaleFactor(0.7) }
                DynamicIslandExpandedRegion(.trailing) { Text(card.after).font(.inter(13)).opacity(0.85).padding(.trailing, 33).padding(.top, 15).lineLimit(1).minimumScaleFactor(0.7) }
                DynamicIslandExpandedRegion(.bottom) { Panel(card: card).padding(.horizontal, 14).padding(.top, 8).padding(.bottom, 13) }
            } compactLeading: {
                NamePlate(pick: card.pick)
            } compactTrailing: {
                CardClock(card: card).font(.anton(18)).frame(width: 54, alignment: .trailing).padding(.trailing, 3)
            } minimal: {
                CardClock(card: card).font(.anton(13)).multilineTextAlignment(.center).frame(width: 34)
            }
            .contentMargins(.all, 0, for: .expanded)
            .keylineTint(Color(hex: card.pick.tint))
        }
    }
}

/// What the card is about, before and after it turns.
struct Card {
    let pick: Glance.Pick, top: String, after: String, isOn: Bool

    init(_ state: SetAttributes.ContentState, turned: Bool) {
        let first = state.first
        if !turned { (pick, top, isOn) = (first, "Next", false) }
        else if let then = state.then { (pick, top, isOn) = (then, "\(first.name) is on", false) }
        else { (pick, top, isOn) = (first, "On now", true) }
        after = pick.after ?? ""
    }
    var line: String { isOn ? pick.stage + (pick.ends.isEmpty ? "" : ", till \(pick.ends)") : "\(pick.starts) at \(pick.stage)" }
}

struct CardClock: View {
    let card: Card
    var body: some View {
        Group {
            if card.isOn { Text("NOW") }
            // From half a day before, so it doesn't matter when iOS draws it. It stops at 0:00.
            else { Text(timerInterval: card.pick.begins.addingTimeInterval(-12 * 3600)...card.pick.begins, countsDown: true).monospacedDigit() }
        }
        .multilineTextAlignment(.trailing).lineLimit(1).minimumScaleFactor(0.5).foregroundStyle(.white)
    }
}

/// Left of the camera, 62 points at the most.
struct NamePlate: View {
    let pick: Glance.Pick
    var body: some View {
        Poster(pick.short ?? pick.name, most: 14.5, width: 48, room: 25).foregroundStyle(.white).padding(.horizontal, 6).frame(height: 27)
            .background { Glow(pick) }.clipShape(.rect(cornerRadius: 9)).accessibilityLabel(pick.name)
    }
}

struct Panel: View {
    let card: Card
    var body: some View {
        GeometryReader { box in
            let clock: CGFloat = 104
            HStack(alignment: .top, spacing: 10) {
                VStack(alignment: .leading, spacing: 7) {
                    Poster(card.pick.name, most: 42, width: box.size.width - clock - 42, room: 42).frame(height: 42, alignment: .leading)
                    Text(card.line).font(.inter(14.5)).lineLimit(1).minimumScaleFactor(0.7).shadow(color: .page.opacity(0.4), radius: 3, y: 1)
                }
                Spacer(minLength: 0)
                VStack(alignment: .trailing, spacing: 9) {
                    CardClock(card: card).font(.anton(38)).frame(width: clock, alignment: .trailing).shadow(color: .page.opacity(0.35), radius: 3, y: 1)
                    if let friends = card.pick.friends { Pills(friends: friends) }
                }
            }
            .foregroundStyle(.white)
            .padding(EdgeInsets(top: 13, leading: 16, bottom: 12, trailing: 16))
            .frame(width: box.size.width, height: box.size.height, alignment: .topLeading)
        }
        .frame(height: 100)
        .background { Glow(card.pick) }
        .clipShape(.rect(cornerRadius: 24))
    }
}

struct CardFace: View {
    let card: Card
    var body: some View {
        VStack(spacing: 9) {
            HStack(alignment: .firstTextBaseline) {
                Text(card.top).font(.inter(14))
                Spacer(minLength: 12)
                Text(card.after).font(.inter(13)).opacity(0.85)
            }
            .foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.7).padding(.horizontal, 12)
            Panel(card: card)
        }
        .padding(EdgeInsets(top: 13, leading: 13, bottom: 13, trailing: 13))
    }
}
