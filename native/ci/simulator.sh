#!/bin/bash
# Build the app for the iOS Simulator, run it, let it check itself, and take
# its picture. Needs a Mac with Xcode: one of GitHub's macOS runners
# (native/README.md, "On GitHub's macOS runners") or any other.
#
#   npm ci && (cd native && npm ci) && native/ci/simulator.sh [out-dir]
#
# What it proves that no test outside a WKWebView can: the bundle boots
# inside the app, server calls reach the site from the app's origin, and with
# no signal the wall opens from the copy that shipped. The self-check page
# (native/selfcheck.html) says so on the app's console, one FN-CHECK line a
# check and an FN-SELFCHECK total, which this script reads. It only reads
# from the server; it never writes, and a test build sends no reports.
# And that no screen is cut off by the phone's own edges (native/edgecheck.js).
# And that the widgets and the card say what the page told them: a made-up night
# (native/glancecheck.html), looked at on the Home Screen, the lock screen and in
# the Dynamic Island, and the card turning to the second set by itself
# (ios/App/Checks). Their pictures are the ones named "widgets" and "drawn".
#
# FN_HOME=https://host sends the test build's server calls to another host.
# Exit 0 only when every check passed, every picture of the app was taken and
# the device archive built with its crew-link entitlement. The two pictures of
# its icon (icon.png, home-screen.png) are there to look at and may be missing;
# that the icon's three versions are in the app is checked.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
NATIVE="$(dirname "$HERE")"
OUT="${1:-$NATIVE/ci-out}"
BUILD="$NATIVE/ci-build"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)" # absolute, before the cd below: a relative one would land under native/
cd "$NATIVE"

BUNDLE_ID="$(node -e 'console.log(JSON.parse(require("fs").readFileSync("capacitor.config.json","utf8")).appId)')"
echo "== $(xcodebuild -version | tr '\n' ' ')"

echo "== the web bundle (a test build: the self-check page, the fixture gallery, no reports)"
if [ -n "${FN_HOME:-}" ]; then node build-www.mjs --selfcheck --home "$FN_HOME"; else node build-www.mjs --selfcheck; fi
npx cap sync ios

echo "== a Simulator to run on"
# The newest iOS runtime's plain iPhone (the size most of the crew carries),
# else its Pro, else any iPhone.
UDID="$(xcrun simctl list devices available -j | python3 -c '
import json, re, sys
runtimes = json.load(sys.stdin)["devices"]
def version(name):
    m = re.search(r"iOS-(\d+)-(\d+)", name)
    return (int(m.group(1)), int(m.group(2))) if m else (0, 0)
for runtime in sorted((r for r in runtimes if "iOS" in r), key=version, reverse=True):
    phones = [d for d in runtimes[runtime] if d["name"].startswith("iPhone")]
    for pattern in (r"^iPhone \d+$", r"^iPhone \d+ Pro$", r"^iPhone"):
        for d in phones:
            if re.search(pattern, d["name"]):
                sys.stderr.write("   %s on %s\n" % (d["name"], runtime.rsplit(".", 1)[-1]))
                print(d["udid"])
                sys.exit(0)
sys.exit("no iPhone Simulator is installed on this Mac")
')"

echo "== build"
xcodebuild -list -project ios/App/App.xcodeproj
# Signed ad hoc, as the archive is: the folder the app and its widgets share comes
# with the signature, and a Simulator gives an unsigned app none.
set +e
xcodebuild build-for-testing -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -sdk iphonesimulator -destination "platform=iOS Simulator,id=$UDID" -derivedDataPath "$BUILD" \
  CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- AD_HOC_CODE_SIGNING_ALLOWED=YES PROVISIONING_PROFILE_SPECIFIER= > "$OUT/xcodebuild.log" 2>&1
BUILT=$?
set -e
tail -n 25 "$OUT/xcodebuild.log"
if [ "$BUILT" -ne 0 ]; then
  grep -n "error:" "$OUT/xcodebuild.log" | head -n 40 || true
  echo "simulator.sh: the build failed (the whole log is in $OUT/xcodebuild.log)"
  exit 1
fi
APP="$BUILD/Build/Products/Debug-iphonesimulator/App.app"
test -d "$APP" || { echo "simulator.sh: no app at $APP"; exit 1; }

echo "== the icon it was built with"
# Read out of the built app, not from the files that went in: its catalog's
# list, and the picture iOS puts on the Home Screen at 60 points.
xcrun assetutil --info "$APP/Assets.car" > "$OUT/app-pictures.json"
node -e '
  const icons = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).filter((one) => one.Name === "AppIcon");
  const looks = [...new Set(icons.map((one) => one.Appearance || "plain"))];
  console.log(`   ${looks.length} look(s): ${looks.join(", ")}`);
  if (![/plain|any/i, /dark/i, /tint/i].every((look) => looks.some((one) => look.test(one)))) process.exit(1);
' "$OUT/app-pictures.json" || { echo "simulator.sh: the icon needs its light, dark and tinted pictures in the app ($OUT/app-pictures.json)"; exit 1; }
sips -s format png "$APP/AppIcon60x60@2x.png" --out "$OUT/icon.png" > /dev/null || echo "   no 60-point icon to keep a picture of"

echo "== boot"
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b
xcrun simctl ui "$UDID" appearance dark || true
xcrun simctl status_bar "$UDID" override --time "9:41" --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 || true

# Which page of its bundle the app opens on, in the built app's own config
# (Capacitor's server.appStartPath), so one build serves every picture. The app
# is signed again after: its signature covers that file.
opens_on() {
  node -e '
    const fs = require("fs");
    const [file, page] = process.argv.slice(1);
    const c = JSON.parse(fs.readFileSync(file, "utf8"));
    if (page) c.server = { ...(c.server || {}), appStartPath: page }; else if (c.server) delete c.server.appStartPath;
    fs.writeFileSync(file, JSON.stringify(c, null, 2));
  ' "$APP/capacitor.config.json" "$1"
  codesign --force --sign - --preserve-metadata=identifier,entitlements,flags "$APP"
}

# Open the app on one page, wait, and take its picture. $3 is a line to wait for
# on the app's console (up to $4 seconds); without one, a fixed wait.
shoot() {
  local name="$1" page="$2" until="${3:-}" wait="${4:-15}"
  opens_on "$page"
  xcrun simctl terminate "$UDID" "$BUNDLE_ID" 2>/dev/null || true
  xcrun simctl install "$UDID" "$APP"
  xcrun simctl launch --console-pty "$UDID" "$BUNDLE_ID" > "$OUT/$name.console.log" 2>&1 &
  local console=$!
  local waited=0 taken=0 asked
  while [ "$waited" -lt "$wait" ]; do
    sleep 1
    waited=$((waited + 1))
    # The page stopped for a picture (edgecheck.js): take it under its own name.
    asked="$(grep -a -o 'FN-PICTURE [a-z-]*' "$OUT/$name.console.log" 2>/dev/null | sed -n "$((taken + 1))p" | cut -d' ' -f2)" || true
    if [ -n "$asked" ]; then
      taken=$((taken + 1))
      xcrun simctl io "$UDID" screenshot "$OUT/$asked.png"
      # And tell the page, which is standing still for it: a file in the
      # installed app, where the page can read it.
      echo taken > "$(xcrun simctl get_app_container "$UDID" "$BUNDLE_ID" app)/public/native-picture-$asked.txt"
    fi
    if [ -n "$until" ] && grep -q "$until" "$OUT/$name.console.log" 2>/dev/null; then sleep 1; break; fi
  done
  xcrun simctl io "$UDID" screenshot "$OUT/$name.png"
  kill "$console" 2>/dev/null || true
  xcrun simctl terminate "$UDID" "$BUNDLE_ID" 2>/dev/null || true
}

# A phone that never had the app: the edge check below leaves its made-up crew
# in it, and "a new person" is one of the pictures.
xcrun simctl uninstall "$UDID" "$BUNDLE_ID" 2>/dev/null || true

echo "== the self-check, inside the app"
shoot selfcheck native-selfcheck.html FN-SELFCHECK 90
echo "== the app as a new person opens it"
shoot first-open "" "" 20
echo "== nothing under the clock, the island or the home indicator (native/edgecheck.js), ending on a wall"
shoot wall native-edgecheck.html FN-EDGES 240
echo "== the fixture wall (gallery.html: a fictional crew, the app's own cards)"
shoot gallery gallery.html "" 20

# The app has just closed, so this is the Home Screen. Its icon is in the
# picture when the Simulator put it on the page that shows; nothing here can
# turn the page, so a picture without it fails nothing.
sleep 2
xcrun simctl io "$UDID" screenshot "$OUT/home-screen.png" || true

# On a phone that hasn't had the app. A check that fails gets a second go: these
# press on the phone's own Home Screen, which is sometimes slow to answer.
echo "== the widgets and the card, on a made-up night (ios/App/Checks)"
xcrun simctl uninstall "$UDID" "$BUNDLE_ID" 2>/dev/null || true
opens_on native-glancecheck.html
rm -rf "$BUILD/widgets.xcresult" "$BUILD/widgets"
WIDGETS_PASSED=1
xcodebuild test-without-building -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination "platform=iOS Simulator,id=$UDID" -derivedDataPath "$BUILD" -resultBundlePath "$BUILD/widgets.xcresult" \
  -retry-tests-on-failure -test-iterations 2 > "$OUT/widgets.log" 2>&1 || WIDGETS_PASSED=""
grep -E "^Test Case .*(passed|failed)|error:" "$OUT/widgets.log" | cut -c1-300 | sed 's/^/   /' | head -n 40 || true
xcrun xcresulttool export attachments --path "$BUILD/widgets.xcresult" --output-path "$BUILD/widgets" > /dev/null 2>&1 || true
python3 - "$BUILD/widgets" "$OUT" <<'PY' || true
import json, pathlib, re, shutil, sys
made, out = map(pathlib.Path, sys.argv[1:])
for test in json.loads((made / "manifest.json").read_text()):
    for one in test["attachments"]:
        if one["exportedFileName"].endswith(".mp4"): continue  # Xcode films a failure, and one can be 700 MB
        name = re.sub(r"_\d+_[0-9A-Fa-f-]{36}(?=\.)", "", one["suggestedHumanReadableName"])  # "drawn, next_0_1B2C….png"
        shutil.copy(made / one["exportedFileName"], out / re.sub(r"[^\w .,()+-]", "", name))
PY

echo "== result"
grep -a "FN-CHECK" "$OUT/selfcheck.console.log" | sed 's/^.*FN-CHECK /   /' || true
TOTAL="$(grep -a -o 'FN-SELFCHECK {.*}' "$OUT/selfcheck.console.log" | tail -n 1 | sed 's/^FN-SELFCHECK //')" || true
if [ -z "$TOTAL" ]; then
  echo "simulator.sh: the self-check never finished (its console is in $OUT/selfcheck.console.log)"
  tail -n 30 "$OUT/selfcheck.console.log" || true
  exit 1
fi
echo "$TOTAL" > "$OUT/selfcheck.json"
# One page, once: the scene's storyboard and SceneDelegate.swift both name the
# app's view controller, and two web views would run the app (and sync) twice.
LOADS="$(grep -a -c "Loading app at" "$OUT/selfcheck.console.log" || true)"
echo "   the app loaded its page ${LOADS:-0} time(s) at launch"
if [ "${LOADS:-0}" -gt 1 ]; then
  echo "simulator.sh: the app loaded its page $LOADS times at launch; it must be once"
  exit 1
fi
FAILED="$(node -e 'console.log(JSON.parse(process.argv[1]).fail)' "$TOTAL")"
for picture in selfcheck first-open report settings tip wall gallery; do
  test -s "$OUT/$picture.png" || { echo "simulator.sh: no picture $picture.png"; exit 1; }
done
if [ "$FAILED" != "0" ]; then
  echo "simulator.sh: $FAILED self-check(s) failed: $TOTAL"
  exit 1
fi
# What a person would see cut off, by name. A walk that saw no edge at all, or
# stopped halfway, fails too: it would pass whatever the app did.
grep -a "FN-EDGE " "$OUT/wall.console.log" | sed 's/^.*FN-EDGE /   CUT OFF  /' || true
EDGES="$(grep -a -o 'FN-EDGES {.*}' "$OUT/wall.console.log" | tail -n 1 | sed 's/^FN-EDGES //')" || true
echo "   the edges: ${EDGES:-the walk never finished}"
node -e '
  const e = JSON.parse(process.argv[1] || "null");
  if (!e || e.broke || e.looked < 9 || !(e.edge && e.edge.top > 0) || e.found) process.exit(1);
' "$EDGES" || { echo "simulator.sh: something is cut off by the phone, or the walk could not look (its console is $OUT/wall.console.log)"; exit 1; }
[ -n "$WIDGETS_PASSED" ] || { echo "simulator.sh: the widgets or the card failed a check ($OUT/widgets.log, and the pictures named widgets and drawn)"; exit 1; }
echo "   the Simulator: every check passed; pictures in $OUT"

# Last, because it rebuilds the bundle as the crew gets it (no self-check):
# the device archive a TestFlight run makes, built and checked here with no
# key, so a PR that breaks it goes red before anyone presses Run. Its log
# and the entitlements it read go with the pictures, passed or failed.
echo "== the device archive (native/ci/testflight.sh --archive-only)"
ARCHIVED=0
"$HERE/testflight.sh" --archive-only || ARCHIVED=$?
ARCHIVE_WORK="${RUNNER_TEMP:-$NATIVE/ci-build}/testflight"
for f in archive.log entitlements.txt widgets-entitlements.txt; do
  [ -f "$ARCHIVE_WORK/$f" ] && cp "$ARCHIVE_WORK/$f" "$OUT/device-$f"
done
if [ "$ARCHIVED" -ne 0 ]; then
  echo "simulator.sh: the Simulator passed, but the device archive failed (its log is $OUT/device-archive.log)"
  exit 1
fi
echo "simulator.sh: every check passed and the device archive built; pictures and logs in $OUT"
