#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${APPLE_TEAM_ID:?}" "${ASC_KEY_ID:?}" "${ASC_ISSUER_ID:?}" "${ASC_KEY_P8_B64:?}" "${IOS_DISTRIBUTION_P12_B64:?}" "${IOS_P12_PASSWORD:?}"
dir=$(mktemp -d "$RUNNER_TEMP/apple-signing.XXXXXX")
chain="$dir/signing.keychain-db"
old_chain=$(security default-keychain -d user | tr -d '" ')
trap 'security default-keychain -d user -s "$old_chain"; security delete-keychain "$chain" || true; rm -rf "$dir"' EXIT
password=$(openssl rand -hex 32)
security create-keychain -p "$password" "$chain"
security set-keychain-settings -lut 1800 "$chain"
security unlock-keychain -p "$password" "$chain"
security list-keychains -d user -s "$chain" "$old_chain"
security default-keychain -d user -s "$chain"
printf '%s' "$IOS_DISTRIBUTION_P12_B64" | base64 -D > "$dir/distribution.p12"
security import "$dir/distribution.p12" -k "$chain" -P "$IOS_P12_PASSWORD" -T /usr/bin/codesign -T /usr/bin/security
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$chain" >/dev/null
key="$dir/AuthKey_${ASC_KEY_ID}.p8"
printf '%s' "$ASC_KEY_P8_B64" | base64 -D > "$key"
sign=(-allowProvisioningUpdates -authenticationKeyPath "$key" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
project=apps/product-client-ts/ios/App/App.xcodeproj
xcodebuild -quiet -project "$project" -scheme mobile -configuration Release -destination 'generic/platform=iOS' -archivePath "$dir/App.xcarchive" "${sign[@]}" "DEVELOPMENT_TEAM=$APPLE_TEAM_ID" archive
plist="$dir/export.plist"
plutil -create xml1 "$plist"
plutil -insert method -string app-store-connect "$plist"
plutil -insert teamID -string "$APPLE_TEAM_ID" "$plist"
plutil -insert signingStyle -string automatic "$plist"
plutil -insert testFlightInternalTestingOnly -bool YES "$plist"
plutil -insert manageAppVersionAndBuildNumber -bool NO "$plist"
xcodebuild -quiet -exportArchive -archivePath "$dir/App.xcarchive" -exportPath "$RUNNER_TEMP/testflight" -exportOptionsPlist "$plist" "${sign[@]}"
