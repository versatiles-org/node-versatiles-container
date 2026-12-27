#!/usr/bin/env bash
# Starts safari.yml for the current commit and passes on its result. macOS runners can take long
# to become available, so if none has started the test within MAX_WAIT seconds, this succeeds with
# a warning. A test that has started is waited for.
set -euo pipefail

MAX_WAIT=${MAX_WAIT:-300}
INTERVAL=${INTERVAL:-10}

not_tested() {
	echo "::warning title=Safari was not tested::⚠️ $1"
	exit 0
}

id=$(gh api -X POST "repos/$GITHUB_REPOSITORY/actions/workflows/safari.yml/dispatches" \
	-f "ref=$GITHUB_REF_NAME" -f "inputs[commit]=$GITHUB_SHA" -F return_run_details=true \
	--jq '.workflow_run_id')
[[ $id =~ ^[0-9]+$ ]] || { echo "::error::❌ GitHub returned no run ID: $id"; exit 1; }
url="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$id"
echo "🚀 Started $url"

SECONDS=0
while true; do
	# an unanswered request is no result, so ask again
	state=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$id" --jq '"\(.status) \(.conclusion)"') || state=unknown

	case $state in
		'completed success') echo "✅ ${SECONDS}s: passed"; exit 0 ;;
		'completed cancelled') not_tested "The test was cancelled: $url" ;;
		completed*) echo "::error title=Safari test failed::❌ $url"; exit 1 ;;
		in_progress*) echo "🧪 ${SECONDS}s: the test is running" ;; # its job has a timeout
		*)
			((SECONDS < MAX_WAIT)) || not_tested "No macOS runner was available within ${MAX_WAIT}s. GitHub keeps looking for one for about 15 minutes: $url"
			if [[ $state == unknown ]]; then
				echo "❓ ${SECONDS}s: GitHub did not answer, asking again"
			else
				echo "⏳ ${SECONDS}s: waiting for a macOS runner, for up to ${MAX_WAIT}s"
			fi
			;;
	esac
	sleep "$INTERVAL"
done
