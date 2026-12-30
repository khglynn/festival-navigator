import Foundation

/// One picture of a widget, and when it goes up. iOS is handed them ahead of time and changes them by itself.
struct Drawing: Hashable {
    var date: Date
    /// Nil: the page has said nothing yet.
    var moment: Glance.Moment?
    var sets: [Glance.Pick] = []
    var tint = "#c084fc"
    /// It's for this minute and the next picture is for the next, so it can say "in 23 min" and stand a NOW line. One that isn't may be
    /// up for hours, and says only what stays true: the time a set starts.
    var exact = false

    var next: Glance.Pick? { moment.flatMap { sets.indices.contains($0.next) ? sets[$0.next] : nil } }
    var rows: [(pick: Glance.Pick, say: String)] { (moment?.rows ?? []).compactMap { sets.indices.contains($0.set) ? (sets[$0.set], $0.say) : nil } }
    var lanes: Bool { exact && moment?.look == "lanes" }
    /// To the next set, in the last hour before it. 22 minutes and 41 seconds are 23 minutes.
    var minutes: Int? {
        guard exact, let next else { return nil }
        let left = Int((next.begins.timeIntervalSince(date) / 60).rounded(.up))
        return (1...60).contains(left) ? left : nil
    }
}

extension Drawing {
    /// Apple asks for few pictures at a time and says no number. An hour of one a minute, then one at each change for the days after, is
    /// well inside what clocks on the Home Screen do.
    static let byTheMinute = 60, most = 100

    /// Every picture from now until there's nothing left to say, and when to ask again. Until then no page, no signal and no open of the
    /// app is needed; and if iOS is late to ask, the ones without minutes are up by then, which are never wrong.
    static func all(of glance: Glance?, from now: Date) -> (drawings: [Drawing], again: Date?) {
        guard let glance, !glance.moments.isEmpty else { return ([Drawing(date: now)], nil) }
        let moments = glance.moments.sorted { $0.from < $1.from }
        let first = moments.lastIndex { $0.begins <= now } ?? 0
        var out: [Drawing] = [], left = byTheMinute, again: Date?

        for i in first..<moments.count {
            guard out.count < most else { again = again ?? out[out.count - 1].date; break }
            let moment = moments[i], ends = i + 1 < moments.count ? moments[i + 1].begins : nil
            var one = Drawing(date: max(now, moment.begins), moment: moment, sets: glance.sets, tint: glance.tint)
            guard moment.look == "lanes", let ends, left > 0 else { out.append(one); continue }
            one.exact = true
            while one.date < ends, left > 0 {
                out.append(one)
                left -= 1
                // On the minute, so a set starts when its clock says. Every fifth is enough with nothing to count down to.
                let step: Double = one.minutes == nil ? 5 : 1, minute = (one.date.timeIntervalSince1970 / 60).rounded(.down)
                one.date = Date(timeIntervalSince1970: ((minute / step).rounded(.down) + 1) * step * 60)
            }
            if one.date < ends {
                one.exact = false
                out.append(one)
                again = one.date
            } else if left == 0 { again = ends }
        }
        return (out, again)
    }
}
private extension Glance.Moment { var begins: Date { Date(timeIntervalSince1970: from / 1000) } }
