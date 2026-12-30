import XCTest

/// The app in the Simulator, open on a page that tells it about a made-up night (native/glancecheck.html, by way of ci/simulator.sh): the card
/// comes up, is looked at everywhere it shows, and turns to the second set by itself when the first starts, with the app not running.
@MainActor final class Checks: XCTestCase {
    func test1_TheCardTurnsByItself() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launch()
        XCTAssert(app.webViews.buttons["All said"].waitForExistence(timeout: 90), "the page never said it, or the app has no door for it")
        sleep(2)
        XCUIDevice.shared.press(.home)
        look(for: "Skrillex", until: .now.addingTimeInterval(100))      // a Mac can take a minute to draw the first one
        take("widgets 1 the card")
        let always = phone.buttons["Allow"]                       // asked under the first card
        if always.waitForExistence(timeout: 3) { always.tap(); sleep(1); take("widgets 1 the card, allowed") }
        island(as: "widgets 2 the island")
        app.terminate()
        // The first set starts four minutes after the page said so, at the most. The screen goes dark long before that, so it's woken to look.
        let turned = look(for: "Skrillex is on", until: .now.addingTimeInterval(330))
        take("widgets 3 the card, turned")
        XCTAssert(turned, "the first set started and the card didn't turn to the second\n\(phone.debugDescription)")
        island(as: "widgets 4 the island, turned")
    }

    /// On the lock screen, waking it to look: is it there by then?
    @discardableResult private func look(for words: String, until late: Date) -> Bool {
        let it = phone.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@", words)).firstMatch
        lock()
        while !it.exists, Date.now < late { sleep(6); lock() }
        return it.exists
    }

    func test2_TheWidgets() {
        continueAfterFailure = false
        addWidget(of: "Festival", size: 1, as: "widgets 5 wide")
        addWidget(of: "Festival", size: 0, as: "widgets 6 small")
    }
}
