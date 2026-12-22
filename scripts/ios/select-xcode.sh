#!/bin/bash
# App Store Connect needs the iOS 26 SDK. Pick the newest Xcode 26 on the runner instead of a fixed patch version.
set -euo pipefail
path=$(ls -d /Applications/Xcode_26*.app 2>/dev/null | sort -V | tail -1 || true)
if [ -z "$path" ]; then echo "Xcode 26 not found. Available:"; ls /Applications | grep -i xcode; exit 1; fi
sudo xcode-select -s "$path/Contents/Developer"
xcodebuild -version
