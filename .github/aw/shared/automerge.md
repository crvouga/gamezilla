---
description: Enable GitHub squash auto-merge immediately after safe_outputs creates a pull request
jobs:
  enable_auto_merge:
    runs-on: ubuntu-24.04
    timeout-minutes: 5
    needs: [safe_outputs]
    if: always() && needs.safe_outputs.result == 'success' && needs.safe_outputs.outputs.created_pr_number != ''
    permissions:
      contents: write
      pull-requests: write
    steps:
      - name: Enable squash auto-merge on created pull request
        uses: actions/github-script@3a2844b7e9c422d3c10d287c895573f7108da1b3 # v9.0.0
        env:
          PR_NUMBER: ${{ needs.safe_outputs.outputs.created_pr_number }}
        with:
          script: |
            const pullNumber = Number(process.env.PR_NUMBER);
            if (!Number.isSafeInteger(pullNumber) || pullNumber < 1) return;
            const { data: pr } = await github.rest.pulls.get({
              ...context.repo,
              pull_number: pullNumber,
            });
            const labels = pr.labels.map((label) => (typeof label === 'string' ? label : label.name || ''));
            if (pr.draft || labels.includes('do-not-merge') || labels.includes('needs-human')) {
              core.info(`Skipped auto-merge for PR #${pullNumber}`);
              return;
            }
            try {
              await github.graphql(
                `mutation($prId: ID!) {
                  enablePullRequestAutoMerge(input: { pullRequestId: $prId, mergeMethod: SQUASH }) {
                    pullRequest { number }
                  }
                }`,
                { prId: pr.node_id }
              );
              core.info(`Enabled squash auto-merge on PR #${pullNumber}`);
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              core.warning(`Could not enable auto-merge on PR #${pullNumber}: ${message}`);
            }
---
