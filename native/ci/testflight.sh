#!/bin/bash
# Build the app from this checkout, sign it, and send it to TestFlight; then
# bring the App Store listing up to date and put this build on the version
# Apple reviews (native/store/push-listing.mjs), so one run leaves it ready
# for Submit for Review, which stays Kevin's press. Meant for a GitHub macOS
# runner, started by hand and from main only (native/README.md, "On GitHub's
# macOS runners"). Its first run is its test.
#
# Signing is Xcode's own, with no certificate or profile kept anywhere: given
# an App Store Connect API key, xcodebuild makes what it needs
# (-allowProvisioningUpdates). So the only secret is that key:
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

MISSING=""
for name in ASC_KEY_ID ASC_ISSUER_ID ASC_KEY_P8 BUILD_NUMBER; do
  [ -n "${!name:-}" ] || MISSING="$MISSING $name"
done
if [ -n "$MISSING" ]; then
  echo "testflight.sh: not set:$MISSING. Nothing was built. The steps are in native/README.md under TestFlight."
  exit 2
fi

WEB_BUILD="$(sed -n 's/.*<meta name="fn-build" content="v\([0-9][0-9]*\)">.*/\1/p' "$ROOT/index.html" | head -n 1)"
[ -n "$WEB_BUILD" ] || { echo "testflight.sh: index.html names no build (fn-build)"; exit 1; }
VERSION="1.$WEB_BUILD"

WORK="${RUNNER_TEMP:-$NATIVE/ci-build}/testflight"
mkdir -p "$WORK"
KEY="$WORK/AuthKey_$ASC_KEY_ID.p8"
trap 'rm -f "$KEY"' EXIT
( umask 077; printf '%s\n' "$ASC_KEY_P8" > "$KEY" )
AUTH=(-allowProvisioningUpdates -authenticationKeyPath "$KEY" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")

cd "$NATIVE"
echo "== $(xcodebuild -version | tr '\n' ' ')"
echo "== the web bundle, as the crew gets it (v$WEB_BUILD)"
node build-www.mjs
npx cap sync ios

echo "== archive $VERSION ($BUILD_NUMBER)"
xcodebuild archive -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$WORK/App.xcarchive" \
  "${AUTH[@]}" \
  DEVELOPMENT_TEAM="$TEAM" CODE_SIGN_STYLE=Automatic \
  MARKETING_VERSION="$VERSION" CURRENT_PROJECT_VERSION="$BUILD_NUMBER" > "$WORK/archive.log" 2>&1 \
  || { grep -n "error:" "$WORK/archive.log" | head -n 40; tail -n 40 "$WORK/archive.log"; echo "testflight.sh: the archive failed"; exit 1; }
tail -n 5 "$WORK/archive.log"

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
