import CoreText
import SwiftUI
import UIKit
import WidgetKit
import XCTest

/// Every widget at its size on an iPhone 15 Pro Max, at each of the made-up moments in nights.json (what the page says then:
/// tests/helpers/nights.mjs), drawn straight from the widgets' own code. The lock screen's own two can't be put there by a check, so this
/// is where they're looked at.
@MainActor final class Drawn: XCTestCase {
    private struct Night: Decodable { var now: Double, glance: Glance, live: SetAttributes.ContentState? }

    func testEveryMoment() throws {
        for name in ["Anton", "Inter"] {
            CTFontManagerRegisterFontsForURL(try XCTUnwrap(Bundle(for: Drawn.self).url(forResource: name, withExtension: "ttf")) as CFURL, .process, nil)
        }
        XCTAssertNotNil(UIFont(name: "Anton-Regular", size: 20), "the names would be in another typeface")
        XCTAssertNotNil(UIFont(name: "Inter-Regular", size: 20), "the small words would be in another typeface")
        let file = try XCTUnwrap(Bundle(for: Drawn.self).url(forResource: "nights", withExtension: "json"))
        let nights = try JSONDecoder().decode([String: Night].self, from: Data(contentsOf: file))
        XCTAssertGreaterThan(nights.count, 5)
        for (name, night) in nights.sorted(by: { $0.key < $1.key }) {
            let now = Date(timeIntervalSince1970: night.now / 1000), all = Drawing.all(of: night.glance, from: now).drawings
            // The card's clock is iOS's own and runs to the real time, so its sets are as far off from now as they were from then.
            var live = night.live
            let since = Date.now.timeIntervalSince(now) * 1000
            live?.first.at += since
            live?.then?.at += since
            picture(Sheet(drawing: all[0], live: live), as: "drawn, \(name)")
            // The same moment as it's drawn when iOS may leave it up for hours.
            if var rough = all.first, rough.exact {
                rough.exact = false
                picture(Sheet(drawing: rough, live: nil), as: "drawn, \(name), if iOS is late")
            }
        }
        picture(Sheet(drawing: Drawing(date: .now), live: nil), as: "drawn, before the app is opened")
    }

    private func picture(_ sheet: some View, as name: String) {
        let printer = ImageRenderer(content: sheet)
        printer.scale = 3
        guard let image = printer.uiImage else { return XCTFail("\(name) couldn't be drawn") }
        keep(XCTAttachment(image: image), as: name)
    }
}

private struct Sheet: View {
    let drawing: Drawing, live: SetAttributes.ContentState?

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            HStack(spacing: 20) {
                widget(.systemMedium, 364, 170, round: 24)
                widget(.systemSmall, 170, 170, round: 24)
            }
            HStack(spacing: 20) {
                widget(.accessoryRectangular, 172, 76, round: 0)
                widget(.accessoryCircular, 76, 76, round: 0)
            }
            .padding(12).background(Color(red: 0.2, green: 0.24, blue: 0.34)).foregroundStyle(.white)
            if let live {
                HStack(alignment: .top, spacing: 20) { card(live, turned: false); card(live, turned: true) }
            }
        }
        .padding(20).background(Color(white: 0.45)).environment(\.colorScheme, .dark)
    }
    private func widget(_ family: WidgetFamily, _ width: CGFloat, _ height: CGFloat, round: CGFloat) -> some View {
        let face = NextFace(drawing: drawing)
        return face.face(for: family).frame(width: width, height: height).background { face.ground(for: family) }.clipShape(.rect(cornerRadius: round))
    }
    private func card(_ state: SetAttributes.ContentState, turned: Bool) -> some View {
        let card = Card(state, turned: turned)
        return VStack(alignment: .leading, spacing: 12) {
            CardFace(card: card).frame(width: 408).background(Color.page).clipShape(.rect(cornerRadius: 26))
            HStack(spacing: 126) {
                NamePlate(pick: card.pick)
                CardClock(card: card).font(.anton(18)).frame(width: 54, alignment: .trailing)
            }
            .padding(.horizontal, 6).frame(height: 37).background(.black, in: .capsule)
        }
    }
}
