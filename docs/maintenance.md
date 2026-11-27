# Maintain the inventory

Keep discovery current and remove obsolete app registrations without deleting
the underlying Fabric resources.

[Guide home](app-guide.md) | [Access and help](app-guide.md#access-and-help)

## Refresh saved inventory

Rediscover when the environment changes and review new findings.
Follow [Discovery](discovery.md) to scan the environment and investigate
incomplete observations.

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
