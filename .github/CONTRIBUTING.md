# Contributing to MD SyncLens

Use the [issue chooser](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/issues/new/choose)
to **Report a bug** or **Suggest a feature or improvement**. Search existing
issues first. For setup or usage help, start with the [README](../README.md)
or [app guide](../docs/app-guide.md).

Diagnostic details are optional; you do not need a successful installation to
report a bug. Never include credentials, tokens, private inventory, or unredacted
logs, API responses, or screenshots. Security reports must follow
[SECURITY.md](../SECURITY.md), not ordinary issues.

## One-time GitHub setup

1. Enable Issues in repository settings and merge the
   [issue forms](ISSUE_TEMPLATE) and
   [pull request template](pull_request_template.md) into the default branch.
   GitHub does not activate issue forms from an unmerged working branch.
2. In the repository's **Issues > Labels**, create `needs-triage` if it is absent.
   Use description `Awaiting maintainer review` and color `FBCA04`. Labels named
   in forms must already exist for GitHub to apply them; the YAML does not create labels.
3. Under the repository owner's **Settings > Planning > Issue types**, confirm
   the native **Bug**, **Feature**, and **Task** types are enabled. The forms
   assign Bug and Feature; use Task for maintainer-created implementation work.
   These settings live on GitHub, not in this checkout.
4. Preview both forms from the chooser after merging. Confirm their type and
   `needs-triage` label before submitting a real report. Do not post private
   inventory or test reports containing sensitive information.

Use the native type for the kind of work; do not add duplicate bug/feature labels.
Keep `needs-triage` as the initial label. Add area labels only if repeated triage
needs justify them. Maintainers, not reporters, decide priority.

## Review incoming feedback

1. Check for duplicates and current documented limitations. Link duplicates to
   the existing issue and explain the disposition.
2. Confirm or adjust the type, request only missing information needed to proceed,
   and remove `needs-triage` once the initial review is complete.
3. For an accepted request, define the expected outcome and how it will be
   verified. A suggestion is not a delivery commitment.
4. Use Markdown checklists for small steps. Use sub-issues when work needs separate
   owners, discussion, or pull requests. Reporters do not need to decompose their suggestions.

A project board is deliberately deferred. If the backlog warrants it, use
**Triage -> Ready -> In progress -> Review -> Done**, with **Ready** reserved for
accepted, scoped work. Keep workflow status in the board rather than duplicating
it in labels. Consider Discussions later if support-question volume warrants it.

## Link pull requests and follow up on releases

- Use `Fixes #123` when a PR fully resolves an issue; use `Refs #123` for partial
  work. Closing keywords take effect on merge into the default branch, not
  arbitrary release or development branches.
- Describe the checks run and their results in the PR. Explicitly state anything
  not verified. Do not include private inventory or credentials.
- When a fix is published, comment on the original issue with its release version
  and whether users must update their app. If deployment has not been verified,
  say so. An issue closed by a merge does not mean installed apps changed.

For example: `Included in release <version>. Update your installation to receive
the fix.` Documentation-only changes can instead link to the corrected guidance.
Do not report a release as published or deployed until that has been verified.
