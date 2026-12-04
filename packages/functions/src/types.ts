/**
 * Function schema types for RayfinClient.
 *
 * AUTO-GENERATED — do not edit manually.
 * Re-generated automatically when function source files change.
 *
 * If this file is not updating automatically, run:
 *   rayfin dev functions apply
 *
 * The schema is a closed object type: only the function names listed
 * below are accepted by RayfinClient.functions.<name>.invoke(...).
 * Adding, renaming, or changing the signature of a udf.func() call
 * regenerates this file and surfaces type errors at every consumer.
 *
 * IMPORTANT: This file must NOT import any Node.js packages — it is
 * resolved by the frontend app's TypeScript compiler.
 */

export type AppFunctionsSchema = {
  discoverInventoryPage: {
    input: { runId: string; callId: string; operation: 'workspaces' | 'endpoints' | 'capacities' | 'domains'; workspaceId: string; continuationToken: string; pageNumber: number };
    output: { workspaces: { id: string; displayName: string; description: string; type: string; capacityId: null | string; capacityRegion: null | string; tags: null | { id: string; displayName: string }[]; domainId?: undefined | null | string }[]; continuationToken: null | string; error: null | { code: string; message: string; requestId: null | string; retryAfterSeconds: null | number }; endpoints: { id: string; displayName: string; description: string; workspaceId: string; tags: null | { id: string; displayName: string }[] }[]; capacities: { id: string; displayName: string; sku: string; region: string; state: string }[]; domains: { id: string; displayName: string; description: string; parentDomainId: null | string }[] };
  };
  discoverWorkspaces: {
    input: { continuationToken: string };
    output: { workspaces: { id: string; displayName: string; description: string; type: string; capacityId: null | string; capacityRegion: null | string; tags: null | { id: string; displayName: string }[]; domainId?: undefined | null | string }[]; continuationToken: null | string; error: null | { code: string; message: string; requestId: null | string; retryAfterSeconds: null | number } };
  };
  discoverEndpoints: {
    input: { workspaceId: string; continuationToken: string };
    output: { endpoints: { id: string; displayName: string; description: string; workspaceId: string; tags: null | { id: string; displayName: string }[] }[]; continuationToken: null | string; error: null | { code: string; message: string; requestId: null | string; retryAfterSeconds: null | number } };
  };
  discoverCapacities: {
    input: { continuationToken: string };
    output: { capacities: { id: string; displayName: string; sku: string; region: string; state: string }[]; continuationToken: null | string; error: null | { code: string; message: string; requestId: null | string; retryAfterSeconds: null | number } };
  };
  discoverDomains: {
    input: { continuationToken: string };
    output: { domains: { id: string; displayName: string; description: string; parentDomainId: null | string }[]; continuationToken: null | string; error: null | { code: string; message: string; requestId: null | string; retryAfterSeconds: null | number } };
  };
  checkMetadataSyncVersion: {
    input: { workspaceId: string; endpointId: string; operationId: string };
    output: { attempt: { kind: 'version' | 'preflight' | 'upgrade'; workspaceId: string; endpointId: string; requestedAt: string; observedAt: string; state: 'Succeeded' | 'Unavailable' | 'Failed' | 'Pending' | 'Unknown' | 'Unmapped'; httpStatus: null | number; requestId: null | string; operationId: null | string; retryAfterSeconds: null | number; message: string }; version: null | 'V1' | 'V2'; tables: null | { name: string; readiness: 'pass' | 'fail' | 'unknown'; finding: string }[]; migrationStatus?: undefined | { syncArchitectureVersion: 'V1' | 'V2'; itemMigrationDirection: null | string; tableFailures: { schema: string; tableName: string; error: { errorCode: string; message: string } }[]; lastMigrationAttempt: null | { sourceSyncArchitectureVersion: 'V1' | 'V2'; targetSyncArchitectureVersion: 'V1' | 'V2'; itemMigrationStatus: string; completedDateTime: string } }; preflight?: undefined | { evaluatedTableCount: number; eligibleTableCount: number; blockers: ({ schema: string; tableName: string } & { correctiveAction: string; error?: undefined | { errorCode: string; message: string } } | { schema: string; tableName: string } & { correctiveAction?: undefined | string; error: { errorCode: string; message: string } })[] }; upgrade?: undefined | { syncArchitectureVersion: 'V1' | 'V2'; itemMigrationStatus: string; tableStatuses: { schema: string; tableName: string; syncArchitectureVersion: 'Unknown' | 'V1' | 'V2'; lastSuccessfulSyncDateTime: null | string; error: null | { errorCode: string; message: string } }[] } };
  };
  runMetadataSyncPreflight: {
    input: { workspaceId: string; endpointId: string; operationId: string };
    output: { attempt: { kind: 'version' | 'preflight' | 'upgrade'; workspaceId: string; endpointId: string; requestedAt: string; observedAt: string; state: 'Succeeded' | 'Unavailable' | 'Failed' | 'Pending' | 'Unknown' | 'Unmapped'; httpStatus: null | number; requestId: null | string; operationId: null | string; retryAfterSeconds: null | number; message: string }; version: null | 'V1' | 'V2'; tables: null | { name: string; readiness: 'pass' | 'fail' | 'unknown'; finding: string }[]; migrationStatus?: undefined | { syncArchitectureVersion: 'V1' | 'V2'; itemMigrationDirection: null | string; tableFailures: { schema: string; tableName: string; error: { errorCode: string; message: string } }[]; lastMigrationAttempt: null | { sourceSyncArchitectureVersion: 'V1' | 'V2'; targetSyncArchitectureVersion: 'V1' | 'V2'; itemMigrationStatus: string; completedDateTime: string } }; preflight?: undefined | { evaluatedTableCount: number; eligibleTableCount: number; blockers: ({ schema: string; tableName: string } & { correctiveAction: string; error?: undefined | { errorCode: string; message: string } } | { schema: string; tableName: string } & { correctiveAction?: undefined | string; error: { errorCode: string; message: string } })[] }; upgrade?: undefined | { syncArchitectureVersion: 'V1' | 'V2'; itemMigrationStatus: string; tableStatuses: { schema: string; tableName: string; syncArchitectureVersion: 'Unknown' | 'V1' | 'V2'; lastSuccessfulSyncDateTime: null | string; error: null | { errorCode: string; message: string } }[] } };
  };
  upgradeMetadataSync: {
    input: { workspaceId: string; endpointId: string; operationId: string };
    output: { attempt: { kind: 'version' | 'preflight' | 'upgrade'; workspaceId: string; endpointId: string; requestedAt: string; observedAt: string; state: 'Succeeded' | 'Unavailable' | 'Failed' | 'Pending' | 'Unknown' | 'Unmapped'; httpStatus: null | number; requestId: null | string; operationId: null | string; retryAfterSeconds: null | number; message: string }; version: null | 'V1' | 'V2'; tables: null | { name: string; readiness: 'pass' | 'fail' | 'unknown'; finding: string }[]; migrationStatus?: undefined | { syncArchitectureVersion: 'V1' | 'V2'; itemMigrationDirection: null | string; tableFailures: { schema: string; tableName: string; error: { errorCode: string; message: string } }[]; lastMigrationAttempt: null | { sourceSyncArchitectureVersion: 'V1' | 'V2'; targetSyncArchitectureVersion: 'V1' | 'V2'; itemMigrationStatus: string; completedDateTime: string } }; preflight?: undefined | { evaluatedTableCount: number; eligibleTableCount: number; blockers: ({ schema: string; tableName: string } & { correctiveAction: string; error?: undefined | { errorCode: string; message: string } } | { schema: string; tableName: string } & { correctiveAction?: undefined | string; error: { errorCode: string; message: string } })[] }; upgrade?: undefined | { syncArchitectureVersion: 'V1' | 'V2'; itemMigrationStatus: string; tableStatuses: { schema: string; tableName: string; syncArchitectureVersion: 'Unknown' | 'V1' | 'V2'; lastSuccessfulSyncDateTime: null | string; error: null | { errorCode: string; message: string } }[] } };
  };
};
