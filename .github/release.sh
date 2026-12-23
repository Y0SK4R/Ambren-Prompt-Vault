#!/usr/bin/env bash
# Publishes the version in package.json with the files in dist/, unless it's already out.
set -euo pipefail
version=$(node -p "require('./package.json').version")
if gh release view "v$version" >/dev/null 2>&1; then
  echo "Version $version is already out."
  exit 0
fi
# The first line of the notes is the title.
tail -n +3 docs/release-notes.md > notes.md
gh release create "v$version" "dist/Ambren-Setup-$version.exe" "dist/Ambren-$version-Portable.exe" "dist/Prompt-Vault-Setup-$version.exe" "dist/Ambren-$version.apk" \
  --target "$GITHUB_SHA" --title "Ambren $version" --notes-file notes.md --latest
