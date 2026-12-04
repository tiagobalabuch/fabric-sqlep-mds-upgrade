# Maintain the inventory

Keep discovery current and remove obsolete app registrations without deleting
the underlying Fabric resources.

[Guide home](app-guide.md) | [Access and help](app-guide.md#access-and-help)

## Refresh saved inventory

Rediscover when the environment changes and review new findings.
Follow [Discovery](discovery.md) to scan the environment and investigate
incomplete observations.

Inventory is shared, not copied per user. Workspace saves use a key derived
from the Fabric workspace ID, independent of who runs discovery. Legacy
per-user copies are displayed once using the latest observation and earliest
first-seen date; workspaces with the same name but different IDs stay distinct.
New registrations with a known Fabric ID also use a shared key and reject an
already registered target instead of overwriting its evidence. Name-only
registrations cannot establish resource identity and are not merged by name.

The database primary key prevents two current clients from creating separate
rows for the same key. Concurrent first saves can report a conflict; reload
and retry discovery or open the existing registration. This is not a
cross-user operation lock: continue to coordinate evidence edits and upgrades.
Refresh old browser tabs after updating the app.

### Repair legacy duplicate rows

Changing access policies does not remove historical per-user rows. Before a
maintainer consolidates these rows, stop discovery in all sessions and back up
all app data collections, including every evidence chunk and discovery audit
event. Validate each
snapshot's chunk count, content hash, and Fabric workspace ID.

For identical workspace snapshots, publish and verify one shared-key header
per workspace, retaining the earliest first-seen metadata, before deleting
only the superseded workspace headers. Retain the old evidence chunks and all
discovery runs. If snapshots differ, investigate before deleting anything.
Do not use **Remove** for deduplication: it intentionally deletes evidence.

Duplicate migration registrations need separate review. Merge activity only
when their target IDs and saved plans agree, retain original snapshots, and
repoint discovery-run registration references before removing a redundant
registration header. Never discard distinct migration outcomes or guess a
merge based on display names. Verify unique target counts and reload all
published snapshots after cleanup.

## Remove an item from the app

- For an endpoint, use its **Actions** menu or **Remove** on its detail page.
- For a workspace, use **Workspace actions** (the three-dot menu) or **Remove**
  on its detail page.

Confirm the named item. **Actual Fabric workspaces and SQL endpoints are not
deleted or changed.** App migration records and evidence are permanently removed;
workspace removal includes its associated saved endpoint registrations.
[Export evidence](evidence.md) first if needed.

Discovery history remains. Rediscovery can add the resource back, but not its
deleted evidence. Removal is unavailable during discovery or another operation.
If removal fails or is uncertain, review the refreshed inventory and error before retrying.

[Previous: Evidence](evidence.md) | [Next: Discovery](discovery.md)
