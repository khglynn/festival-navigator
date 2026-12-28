#!/bin/bash
# Build the app from this checkout, sign it, and send it to TestFlight; then
# bring the App Store listing up to date and put this build on the version
# Apple reviews (native/store/push-listing.mjs), so one run leaves it ready
# for Submit for Review, which stays Kevin's press. Meant for a GitHub macOS
# runner, started by hand and from main only (native/README.md, "On GitHub's
# macOS runners"). Its first run is its test.
#
# Signing is Apple's own, with no certificate or profile kept anywhere: the
# archive is signed ad hoc on the runner, and the export signs it for the App
# Store with Apple's cloud-managed distribution certificate, making the App
# Store profile it needs (-allowProvisioningUpdates). That takes an Admin key
# (or one granted "Access to Cloud Managed Distribution Certificate"). So the
# only secret is that key:
#
#   ASC_KEY_ID      the key's ID            (App Store Connect, Users and Access,
#   ASC_ISSUER_ID   the issuer ID            Integrations, App Store Connect API)
#   ASC_KEY_P8      the .p8 file's contents
#   BUILD_NUMBER    higher than the last upload's (the workflow's run number)
#
# The version people see in TestFlight is 1.<web build>: 1.122 is v122's code.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
NATIVE="$(dirname "$HERE")"
ROOT="$(dirname "$NATIVE")"
# The Apple Developer team (Kevin's, enrolled 2026-09-29). Not a secret:
# every signed app carries its team ID.
TEAM="${APPLE_TEAM_ID:-63P283TPFT}"

#   --archive-only   build and check the archive, and stop: no key, no Apple,
#                    nothing uploaded. ci/simulator.sh runs it, so every PR
#                    that touches the app proves the archive before a
#                    TestFlight run needs it.
ARCHIVE_ONLY=""
[ "${1:-}" = "--archive-only" ] && ARCHIVE_ONLY=1

if [ -z "$ARCHIVE_ONLY" ]; then
  MISSING=""
  for name in ASC_KEY_ID ASC_ISSUER_ID ASC_KEY_P8 BUILD_NUMBER; do
    [ -n "${!name:-}" ] || MISSING="$MISSING $name"
  done
  if [ -n "$MISSING" ]; then
    echo "testflight.sh: not set:$MISSING. Nothing was built. The steps are in native/README.md under TestFlight."
    exit 2
  fi
fi
BUILD_NUMBER="${BUILD_NUMBER:-0}"

WEB_BUILD="$(sed -n 's/.*<meta name="fn-build" content="v\([0-9][0-9]*\)">.*/\1/p' "$ROOT/index.html" | head -n 1)"
[ -n "$WEB_BUILD" ] || { echo "testflight.sh: index.html names no build (fn-build)"; exit 1; }
VERSION="1.$WEB_BUILD"

WORK="${RUNNER_TEMP:-$NATIVE/ci-build}/testflight"
mkdir -p "$WORK"
rm -rf "$WORK/App.xcarchive" "$WORK/export"

cd "$NATIVE"
echo "== $(xcodebuild -version | tr '\n' ' ')"
echo "== the web bundle, as the crew gets it (v$WEB_BUILD)"
node build-www.mjs
npx cap sync ios

# The archive is signed here, on this machine, with no certificate and no
# profile: an ad-hoc signature ("-"), which still writes the app's
# entitlements (App/App.entitlements: the crew-link domains) into the build.
# Apple's distribution signing happens at export, below, in Apple's cloud.
# Why not let Xcode's automatic signing sign the archive: it signs an archive
# for DEVELOPMENT, and a development profile needs a registered device. The
# team has none, and a build that only goes to App Store Connect needs none
# (first run, 2026-12-20: "Your team has no devices from which to generate a
# provisioning profile").
echo "== archive $VERSION ($BUILD_NUMBER)"
xcodebuild archive -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$WORK/App.xcarchive" \
  DEVELOPMENT_TEAM="$TEAM" CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- AD_HOC_CODE_SIGNING_ALLOWED=YES PROVISIONING_PROFILE_SPECIFIER= \
  MARKETING_VERSION="$VERSION" CURRENT_PROJECT_VERSION="$BUILD_NUMBER" > "$WORK/archive.log" 2>&1 \
  || { grep -n "error:" "$WORK/archive.log" | head -n 40; tail -n 40 "$WORK/archive.log"; echo "testflight.sh: the archive failed"; exit 1; }
tail -n 5 "$WORK/archive.log"

# The proof the archive is what export needs: the app is in it, and its
# signature carries the crew-link entitlement (a build without it would ship
# an app that never opens a friend's link).
APP="$WORK/App.xcarchive/Products/Applications/App.app"
[ -d "$APP" ] || { echo "testflight.sh: the archive holds no App.app"; exit 1; }
codesign -d --entitlements - "$APP" > "$WORK/entitlements.txt" 2>&1 || true
grep -q "com.apple.developer.associated-domains" "$WORK/entitlements.txt" \
  || { cat "$WORK/entitlements.txt"; echo "testflight.sh: the archived app carries no crew-link entitlement (associated-domains)"; exit 1; }
grep -q "applinks:fest.kevinhg.com" "$WORK/entitlements.txt" \
  || { cat "$WORK/entitlements.txt"; echo "testflight.sh: the archived app's crew-link entitlement doesn't name fest.kevinhg.com"; exit 1; }
# And the widgets are in it, sharing a folder with the app: without the App Group
# in both signatures they'd install and never have a word to say.
WIDGETS="$APP/PlugIns/FestivalWidgets.appex"
[ -d "$WIDGETS" ] || { echo "testflight.sh: the archived app has no widgets in it"; exit 1; }
codesign -d --entitlements - "$WIDGETS" > "$WORK/widgets-entitlements.txt" 2>&1 || true
for f in entitlements.txt widgets-entitlements.txt; do
  grep -q "group.com.kevinhg.festival" "$WORK/$f" \
    || { cat "$WORK/$f"; echo "testflight.sh: the folder the app and its widgets share isn't in both signatures ($f)"; exit 1; }
done
echo "== the archive holds the app and its widgets, signed ad hoc, with the crew-link entitlement and the folder they share"
if [ -n "$ARCHIVE_ONLY" ]; then
  echo "testflight.sh: archive $VERSION checked; --archive-only, so nothing goes to Apple."
  exit 0
fi

KEY="$WORK/AuthKey_$ASC_KEY_ID.p8"
trap 'rm -f "$KEY"' EXIT
( umask 077; printf '%s\n' "$ASC_KEY_P8" > "$KEY" )
AUTH=(-allowProvisioningUpdates -authenticationKeyPath "$KEY" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")

cat > "$WORK/export.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>signingStyle</key><string>automatic</string>
  <key>teamID</key><string>$TEAM</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict>
</plist>
PLIST

echo "== sign and upload to App Store Connect"
xcodebuild -exportArchive -archivePath "$WORK/App.xcarchive" -exportPath "$WORK/export" \
  -exportOptionsPlist "$WORK/export.plist" "${AUTH[@]}" > "$WORK/export.log" 2>&1 \
  || { grep -n -i "error" "$WORK/export.log" | head -n 40; tail -n 40 "$WORK/export.log"; echo "testflight.sh: the upload failed"; exit 1; }
tail -n 8 "$WORK/export.log"
echo "testflight.sh: $VERSION ($BUILD_NUMBER) is with Apple. It shows in TestFlight once Apple has processed it, usually within the hour."

# The listing, from the repo (native/store/listing.json), with screenshots
# drawn from this same code. A failure here is the listing's, not the
# build's: the upload above already landed, so say which and stop red.
echo "== the App Store listing and this build on its version"
npx --prefix "$ROOT" playwright install chromium > "$WORK/playwright.log" 2>&1 || { tail -n 20 "$WORK/playwright.log"; echo "testflight.sh: uploaded, but no browser to draw the screenshots"; exit 1; }
node "$NATIVE/store/screenshots.mjs" "$NATIVE/store/screenshots" \
  || { echo "testflight.sh: uploaded, but the screenshots failed to draw"; exit 1; }
node "$NATIVE/store/push-listing.mjs" --write --build "$BUILD_NUMBER" --wait \
  || { echo "testflight.sh: uploaded, but the listing push failed (above)"; exit 1; }
