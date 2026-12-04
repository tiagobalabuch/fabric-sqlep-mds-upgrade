# Keep and share evidence

Review saved events and API attempts, then export the history you need without
exposing private inventory or credentials.

[Guide home](app-guide.md) | [Access and help](app-guide.md#access-and-help)

## Review and export item history

1. Open an item's **Item history** to review saved events and API attempts.
2. Filter the activities when you need a narrower history.
3. Use **Copy evidence summary** or **Download JSON** for all history or the
   filtered activities.
4. Review exports and screenshots before sharing: they can contain resource
   identifiers, internal names, and messages.

Changes save automatically. If saving fails or the outcome is uncertain, review
the saved record before continuing. Avoid editing one record in multiple tabs.
History is supporting evidence, **not an immutable audit log** or proof that an
operation is still running. Never store credentials, tokens, or confidential raw responses.

For optional operator confirmations and acceptance references, see
[Operational follow-up](upgrade-results.md#record-optional-operational-follow-up).
Those records do not change API-derived technical completion.

## Export discovery evidence

Expand a run in **Discovery > Run history**, inspect its **Overview**,
**Activity**, **API calls**, and **Inventory changes**, then select **Export run**.
The JSON contains the saved run header, export time, observation manifest when
available, and every saved audit page, independent of the current detail filters.
If there is no manifest, `manifestStatus` is `not-recorded` and `manifest` is
`null`; this is not evidence that collection or saving succeeded.

Exports distinguish historical runs without detailed tracing from audited runs.
They preserve unconfirmed attempts without inventing their outcomes. Credentials,
authorization headers, continuation-token values, raw provider bodies, and full
before/after resource snapshots are not collected in the audit. Names, resource
IDs, actor IDs, request IDs, and safe error codes can still be sensitive; review
the file before sharing.

An export is not an atomic snapshot of ongoing work: attempts may finish later.
Reload a settled run and export again when you need its latest saved evidence.
Missing or invalid audit pages cause an explicit export error, not a silently
truncated download. Archive preserves discovery events; it does not delete them.

[Previous: Upgrade and results](upgrade-results.md) | [Next: Maintenance](maintenance.md)
