#!/usr/bin/env bash
set -euo pipefail

account=2698e76355a8c8d1ee21e15fa9fd44f7
namespace=$(jq -er '.technical.namespace | strings | select(test("^[a-z0-9][a-z0-9-]*$"))' <<<"$PRODUCT_IDENTITY_JSON")
bucket="$namespace-ci-artifacts"
api=https://api.cloudflare.com/client/v4
target="$api/accounts/$account/r2/buckets/$bucket"
cf() {
  curl --silent --show-error --fail-with-body --oauth2-bearer "$CLOUDFLARE_API_TOKEN" "$@"
}
# Limit every operation to the retired fleet bucket. R2 rejects nonempty bucket deletion.
metadata=$(cf "$target") || {
  if jq -e '.errors | any(.code == 10006)' <<<"$metadata" >/dev/null; then
    echo "Bucket is already absent."
    exit 0
  fi
  echo "Unable to verify bucket metadata." >&2
  exit 1
}
jq -e --arg bucket "$bucket" '.success and .result.name == $bucket' <<<"$metadata" >/dev/null

query='query($account: string!, $bucket: string!, $since: Time!, $until: Time!) {
  viewer { accounts(filter: {accountTag: $account}) {
    r2OperationsAdaptiveGroups(limit: 1, filter: {
      bucketName: $bucket, datetime_geq: $since, datetime_lt: $until
    }) { sum { requests } }
  } }
}'
payload=$(jq -n --arg query "$query" --arg account "$account" --arg bucket "$bucket" \
  --arg since "$(date -u -d '14 days ago' +%FT%TZ)" --arg until "$(date -u +%FT%TZ)" \
  '{query:$query,variables:{account:$account,bucket:$bucket,since:$since,until:$until}}')
metrics=$(cf --json "$payload" "$api/graphql")
jq -e '(.errors | length) == 0 and (.data.viewer.accounts | length) == 1 and
  (.data.viewer.accounts[0].r2OperationsAdaptiveGroups | type == "array" and length == 0)' \
  <<<"$metrics" >/dev/null || { echo "Activity found or analytics unavailable. Keeping bucket."; exit 1; }

scripts=$(cf "$api/accounts/$account/workers/scripts")
jq -e '.success and (.result | type == "array") and ((.result_info.total_pages // 1) <= 1)' <<<"$scripts" >/dev/null
ids=$(jq -r '.result[].id' <<<"$scripts")
while IFS= read -r id; do
  [[ -n "$id" ]] || continue
  settings=$(cf "$api/accounts/$account/workers/scripts/$id/settings")
  jq -e --arg bucket "$bucket" '.success and (.result.bindings | type == "array" and
    all(.[]; .type != "r2_bucket" or .bucket_name != $bucket))' <<<"$settings" >/dev/null
done <<<"$ids"

cf -X DELETE "$target" | jq -e '.success == true' >/dev/null
echo "Deleted $bucket after verifying no recent operations or Worker bindings."
