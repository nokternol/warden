import { api } from '@app/lib/api/client';
import { useApi } from '@app/lib/api/useApi';

/** One theme's evidence, read only while the caller asks for it: pass a null name to defer. */
export function useThemeEvidence(name: string | null) {
  const { data, error, isLoading, mutate } = useApi(
    api.additions.theme,
    name === null ? null : { contentType: 'movie', theme: name }
  );
  return { evidence: data, error, isLoading, refresh: mutate };
}
