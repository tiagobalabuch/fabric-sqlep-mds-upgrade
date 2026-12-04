import { describe, expect, it } from 'vitest';
import { getEntityMetadata, isRayfinEntity } from '@microsoft/rayfin-core';
import { schema } from '../../../data/src/index';

describe('shared app data authorization', () => {
  it.each(schema.map(entity => ({ name: entity.name, entity })))('shares every row of $name only with authenticated users', ({ entity }) => {
    if (!isRayfinEntity(entity)) throw new Error('Registered schema entry is not an entity.');
    const { roles } = getEntityMetadata(entity);
    expect(roles).toEqual([{
      role: 'authenticated', actions: ['*'], policy: undefined, includedFields: undefined, excludedFields: undefined,
    }]);
  });
});
