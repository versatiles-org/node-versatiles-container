#!/usr/bin/env bash
# Opens an issue if Zstandard has released a version newer than the one in wasm/Dockerfile. There
# is one issue per version: if it exists already, open or closed, no other one is opened.
set -euo pipefail

repo=meta/zstd
current=$(sed -n 's/^ARG ZSTD_VERSION=//p' wasm/Dockerfile)
latest=$(gh api "repos/$repo/releases/latest" --jq .tag_name)
latest=${latest#v}
[[ $current && $latest ]] || { echo "::error::❌ Could not find both versions"; exit 1; }
echo "🔍 wasm/Dockerfile: $current, latest release: $latest"

newest=$(printf '%s\n%s\n' "$current" "$latest" | sort -V | tail -n 1)
if [[ $newest == "$current" ]]; then
	echo "✅ up to date"
	exit 0
fi

title="Zstandard $latest is available"
issues=$(gh issue list --repo "$GITHUB_REPOSITORY" --state all --search "\"$title\" in:title" --json url --jq '.[].url')
if [[ $issues ]]; then
	echo "✅ there is an issue already: $issues"
	exit 0
fi

digest=$(gh api "repos/$repo/releases/latest" --jq ".assets[] | select(.name == \"zstd-$latest.tar.gz\") | .digest")
[[ $digest == sha256:* ]] || { echo "::error::❌ The release has no zstd-$latest.tar.gz with a checksum"; exit 1; }

gh issue create --repo "$GITHUB_REPOSITORY" --type Task --title "$title" --body-file - <<BODY
Zstandard has released [version $latest](https://github.com/$repo/releases/tag/v$latest). Our decoder for the browser is built from $current.

## Steps
1. Read the release notes for changes to the decoder.
2. Set the new version in \`wasm/Dockerfile\`:
   \`\`\`dockerfile
   ARG ZSTD_VERSION=$latest
   ARG ZSTD_SHA256=${digest#sha256:}
   \`\`\`
3. Run \`npm run build:wasm\`, which needs Docker, then \`npm run check\` and \`npm run test:e2e\`.
4. Commit the new \`wasm/zstd.wasm\` together with the \`Dockerfile\`. CI checks that they match.
BODY
echo "📬 opened an issue"
