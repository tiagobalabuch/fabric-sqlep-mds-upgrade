import { useEffect, useState } from 'react';
import { loadIssueSummary, type IssueSummary } from '@/services/discovery-issues';

export function useDiscoveryReview(revision = 0) {
  const [refreshRevision, setRefreshRevision] = useState(0);
  const key = `${revision}:${refreshRevision}`;
  const [response, setResponse] = useState<{ key: string; summary?: IssueSummary; error: string }>({ key: '', error: '' });
  useEffect(() => {
    let active = true;
    loadIssueSummary().then(summary => {
      if (active) setResponse({ key, summary, error: '' });
    }).catch(cause => {
      if (active) setResponse({ key, error: `Could not load finding review state. ${cause instanceof Error ? cause.message : 'Check the data service and retry.'}` });
    });
    return () => { active = false; };
  }, [key]);
  return { summary: response.key === key ? response.summary : undefined, pending: response.key !== key,
    error: response.key === key ? response.error : '', refresh: () => setRefreshRevision(value => value + 1) };
}
