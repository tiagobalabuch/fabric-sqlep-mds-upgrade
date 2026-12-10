# Keep and share evidence

Review saved events and API attempts, then export the history you need without
exposing private inventory or credentials.

[Guide home](app-guide.md) | [Access and help](app-guide.md#access-and-help)

## Review and export item history

1. Open an item's **Item history** to review saved events and API attempts.
2. Review calendar-date groups and event times in **UTC**. Each date shows an
   activity count and can be collapsed without removing saved evidence.
3. Combine category filters, **Recorded outcome**, and **Search history** to
   narrow the activities. Search covers recorded titles, summaries, original
   saved text, and recorded identifiers; it does not search current inventory or
   infer outcomes. A request without a paired result is **No outcome recorded**,
   not a pending operation. **Reset filters** restores the default view.
4. Choose **Newest first** (the default) or **Oldest first**. Equal timestamps
   are ordered deterministically by their original saved-entry position.
5. Select **View evidence** for the evidence panel (full width on small screens).
   Expand the request/trace or saved-evidence details for original entries,
   recorded targets, API references, and identifier copy controls. Escape or
   **Close evidence** closes the panel and returns focus. If a filter removes the
   selected activity, the panel closes and focus returns to search.
   Alternatively, each activity's chevron independently expands the same original
   evidence inline. Opening one does not close another or start an operation.
   Category colors organize the timeline; they do not establish an outcome.
6. Use **Copy evidence summary** or **Download JSON** with **Export scope**:
   **All history** includes every activity regardless of filters, ordering, or
   collapsed groups; **Filtered activities** includes the exact matching set in
   the chosen order, including activities in collapsed groups or closed cards.
7. Review exports and screenshots before sharing: they can contain resource
   identifiers, internal names, and messages.

Changes save automatically. If saving fails or the outcome is uncertain, review
the saved record before continuing. Avoid editing one record in multiple tabs.
History is supporting evidence, **not an immutable audit log** or proof that an
operation is still running. Never store credentials, tokens, or confidential raw responses.

![Current item-history timeline with search, outcome filters, export scope and generated activities grouped by UTC date](images/item-history.png)

*Three generated activities for the synthetic completed endpoint, shown in the
current app's Item history tab. Saved events are not live operation monitoring.*

![Current evidence panel with expanded request and trace details for a generated version-check activity](images/history-evidence.png)

*Generated evidence only; no Fabric request occurred. Opening evidence or its
trace disclosure does not repeat the recorded operation.*

Item-history JSON retains `schemaVersion: 1` and the existing `scope`, item,
counts, activities, and original saved-entry fields. The additive top-level
`criteria` object explicitly records `category`, `search`, `outcome`, `order`,
`timeZone: "UTC"`, and `includesCollapsedGroups: true`. All-history exports record
unrestricted criteria and newest-first ordering; filtered exports record the
selected criteria. Text summaries include these criteria too. Existing correlation
rules are unchanged: only matching explicit attempt metadata pairs entries;
legacy or conflicting entries remain separate.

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
