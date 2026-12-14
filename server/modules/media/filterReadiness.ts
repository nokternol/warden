import {
  type FindingDescription,
  type ReadinessFinding,
  describeFinding,
  isInformational,
} from '@contract/readiness';
import { type ContentType, DataTypes, type Filter } from '@contract/schemas';
import { scope } from '@contract/scope';
import type { MetadataProviderType } from '../../database/schema';
import { SOURCE_OWNER, providerTypeLabel } from '../providers';
import { type Library, type LibraryCache, reporterReliability } from './libraryCache';
import { type MediaRule, getRule, offeredSuppliersOf, suppliersOf } from './ruleRegistry';

/**
 * A configured provider instance, active or not, as readiness names one a filter value refers to.
 * Whether it is active is the loaded copy's answer (`library.providers`), never this row's.
 */
export interface ConfiguredInstance {
  id: number;
  type: MetadataProviderType;
}

/**
 * Everything filter readiness judges with. The same for every filter list in a request, so it is
 * read once and each list is judged against it in memory.
 */
export interface ReadinessInputs {
  /**
   * Every configured provider instance, active or not: only to name the type of an instance a
   * filter value refers to, which an inactive instance has but the loaded copy does not carry.
   */
  providers: readonly ConfiguredInstance[];
  /** The loaded copy's active providers and refresh records, which say whose facts can be relied on. */
  library: Pick<Library, 'providers' | 'records'>;
}

/** The narrow slice of `ProviderSettingsService` readiness reads. */
export interface ProviderInstancesSource {
  list(): Promise<readonly ConfiguredInstance[]>;
}

/** Reads the inputs filter readiness judges with, once per request. */
export class FilterReadiness {
  private readonly deps: {
    providerSettingsService: ProviderInstancesSource;
    /** The library copy, whose refresh records say whose facts can be relied on. */
    libraryCache: Pick<LibraryCache, 'read'>;
  };

  constructor(deps: FilterReadiness['deps']) {
    this.deps = deps;
  }

  async readInputs(): Promise<ReadinessInputs> {
    const [providers, library] = await Promise.all([
      this.deps.providerSettingsService.list(),
      this.deps.libraryCache.read(),
    ]);
    return {
      providers: providers.map(({ id, type }) => ({ id, type })),
      library: { providers: library.providers, records: library.records },
    };
  }
}

/** Filters to judge: a saved query's, or the Media page's, which has no query id. */
export interface FilterList {
  queryId?: number;
  contentType: ContentType;
  filters: readonly Filter[];
}

/**
 * A finding about `list`. Its id is built from what makes it (kind, query, rule and the
 * provider instances involved), so a re-check that finds the same problem gives the same id.
 */
function finding(
  list: FilterList,
  description: FindingDescription,
  about: { ruleKey?: string; providerIds?: number[] } = {}
): ReadinessFinding {
  const providerIds = about.providerIds ?? [];
  return {
    id: [description.kind, list.queryId ?? '', about.ruleKey ?? '', providerIds.join('+')].join(
      ':'
    ),
    kind: description.kind,
    queryId: list.queryId,
    ruleKey: about.ruleKey,
    providerIds,
    ...describeFinding(description),
  };
}

/** What every filter of one list is judged against. */
interface Judging {
  inputs: ReadinessInputs;
  list: FilterList;
  /** The provider type that owns the list's content type's catalog. */
  sourceType: MetadataProviderType;
  libraryMissing: boolean;
  hasActive(type: MetadataProviderType): boolean;
}

/** Every reason `list` cannot be trusted to select the titles it describes, against `inputs`. */
export function findingsFor(inputs: ReadinessInputs, list: FilterList): ReadinessFinding[] {
  const sourceType = SOURCE_OWNER[list.contentType];
  const hasActive = (type: MetadataProviderType) =>
    inputs.library.providers.some((p) => p.type === type);
  const judging: Judging = {
    inputs,
    list,
    sourceType,
    libraryMissing: !hasActive(sourceType),
    hasActive,
  };
  const library = judging.libraryMissing
    ? [
        finding(list, {
          kind: 'no-library',
          contentType: list.contentType,
          sourceLabel: providerTypeLabel(sourceType),
        }),
      ]
    : [];
  const all = [...library, ...list.filters.flatMap((filter) => filterFindings(judging, filter))];
  return [...new Map(all.map((f) => [f.id, f])).values()];
}

function filterFindings(judging: Judging, filter: Filter): ReadinessFinding[] {
  const { ruleKey } = filter;
  const rule = getRule(ruleKey, judging.list.contentType);
  if (!rule) return [finding(judging.list, { kind: 'unknown-rule', ruleKey }, { ruleKey })];
  const supply = supplyFindings(judging, rule);
  return [
    ...supply,
    ...(supply.length === 0 ? reportedFactFindings(judging, rule) : []),
    ...instanceFindings(judging, rule, filter),
  ];
}

/**
 * Whether a reported-fact rule's data is complete: incomplete while none of the fact's active
 * reporters can be relied on (`reporterReliability`, the answer a destructive run's gate reads too).
 * Warden believes a successful refresh, so a fact no title holds raises nothing (north-star belief
 * 6). The finding is informational: it names the reporters and never stops a run itself.
 */
function reportedFactFindings(judging: Judging, rule: MediaRule): ReadinessFinding[] {
  if (rule.reads === 'catalog') return [];
  const { inputs, list } = judging;
  const reporters = reporterReliability(inputs.library, rule, list.contentType);
  if (reporters.length === 0 || reporters.some((r) => r.unrefreshed === null)) return [];
  return [
    finding(
      list,
      { kind: 'data-incomplete', ruleLabel: rule.label },
      { ruleKey: rule.key, providerIds: reporters.map((r) => r.providerId).sort((a, b) => a - b) }
    ),
  ];
}

/** Whether an active, offered supplier of what `rule` reads serves the list's content type. */
function supplyFindings(judging: Judging, rule: MediaRule): ReadinessFinding[] {
  const { list, hasActive } = judging;
  const suppliers = suppliersOf(rule, list.contentType);
  const offered = offeredSuppliersOf(rule, list.contentType, scope);
  // A catalog rule depends on the source alone, whose absence the no-library finding says once.
  if (rule.reads === 'catalog' || offered.some(hasActive)) return [];
  return [
    finding(
      list,
      {
        kind: 'no-provider',
        ruleLabel: rule.label,
        supplierLabels: (offered.length > 0 ? offered : suppliers).map(providerTypeLabel),
        offered: offered.length > 0,
      },
      { ruleKey: rule.key }
    ),
  ];
}

/** Whether the instances a filter value names are active sources of the list's content type,
 *  one finding per named instance that is not. */
function instanceFindings(judging: Judging, rule: MediaRule, filter: Filter): ReadinessFinding[] {
  if (filter.dataType !== DataTypes['instance-ids']) {
    return [];
  }
  const mintedIds = filter.value;
  const providerIds = mintedIds.map(({ providerId }) => providerId);
  const findings: ReadinessFinding[] = [];
  for (const providerId of providerIds) {
    const named = judging.inputs.providers.find((p) => p.id === providerId);
    const isActive = judging.inputs.library.providers.some((p) => p.id === providerId);
    const instance = { id: providerId, typeLabel: named && providerTypeLabel(named.type) };
    if (isActive && named?.type === judging.sourceType) continue;
    const expectedLabel = isActive ? providerTypeLabel(judging.sourceType) : undefined;
    findings.push(
      finding(
        judging.list,
        { kind: 'inactive-instance', ruleLabel: rule.label, instance, expectedLabel },
        { ruleKey: rule.key, providerIds: [providerId] }
      )
    );
  }
  return findings;
}

/** What the screens that show a filter list on its own do with its findings. */
export interface FilterAnswer {
  queryList: 'clear' | 'broken';
  mediaPage: 'clear' | 'warns';
}

export function filterAnswer(all: readonly ReadinessFinding[]): FilterAnswer {
  const findings = all.filter((f) => !isInformational(f));
  if (findings.length === 0) return { queryList: 'clear', mediaPage: 'clear' };
  return { queryList: 'broken', mediaPage: 'warns' };
}

/**
 * The findings that stop an automation: every finding that is not informational. Each names
 * something that cannot work until it is fixed, so a run on either trigger does not act.
 */
export function needsFix(all: readonly ReadinessFinding[]): ReadinessFinding[] {
  return all.filter((f) => !isInformational(f));
}
