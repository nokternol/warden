import { api } from '@app/lib/api/client';
import { useApi } from '@app/lib/api/useApi';
import type { MediaRuleDescriptor } from '@contract/media';

/** Every offered rule, each naming the content types an active provider supplies it for. */
export function useMediaRules(): {
  rules: MediaRuleDescriptor[] | undefined;
  isLoading: boolean;
  error: Error | undefined;
  refresh: () => unknown;
} {
  const { data, isLoading, error, mutate } = useApi(api.media.rules, undefined);
  return { rules: data, isLoading, error, refresh: mutate };
}
