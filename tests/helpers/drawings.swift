// What the iPhone's widgets would put up, and when, for the facts in a file: tests/native-glance-swift.test.mjs builds this with
// native/ios/App/Shared/{Glance,Drawing}.swift and reads what it prints.
import Foundation

struct Up: Encodable { var at: Double, look: String, exact: Bool, minutes: Int?, next: String?, big: String, rows: [String], friends: String?, lights: Int? }
struct Said: Encodable { var drawings: [Up], again: Double? }

@main struct Main {
    static func main() throws {
        let facts = try? JSONDecoder().decode(Glance.self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))
        let said = CommandLine.arguments.dropFirst(2).compactMap(Double.init).map { now in
            let (drawings, again) = Drawing.all(of: facts, from: Date(timeIntervalSince1970: now / 1000))
            return Said(drawings: drawings.map {
                Up(at: $0.date.timeIntervalSince1970 * 1000, look: $0.moment?.look ?? "never told", exact: $0.exact, minutes: $0.minutes, next: $0.next?.name, big: $0.moment?.say.big ?? "", rows: $0.rows.map { $0.pick.name }, friends: $0.next?.friends?.aloud, lights: $0.next?.aura?.count)
            }, again: again.map { $0.timeIntervalSince1970 * 1000 })
        }
        print(String(decoding: try JSONEncoder().encode(said), as: UTF8.self))
    }
}
