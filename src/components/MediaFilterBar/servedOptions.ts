import type { MediaRuleDescriptor } from '@contract/media';

// For stories and tests: the options the rules answer serves on each rule, read from the lists a
// library holds, so a fixture describes the library and the rules carry its options.

/** An entry of an instance's stored list, named by its instance. */
export interface InstanceEntry {
  id: number;
  label?: string;
  name?: string;
  providerId: number;
  providerName: string;
}

/** The lists a library holds, which the rules answer serves as each rule's options. */
export interface LibraryLists {
  tags: { radarr: InstanceEntry[]; sonarr: InstanceEntry[] };
  qualityProfiles: { radarr: InstanceEntry[]; sonarr: InstanceEntry[] };
  genres: { movies: string[]; series: string[] };
  networks: string[];
  studio: string[];
  fileContainers: string[];
  videoCodecs: string[];
  audioCodecs: string[];
  fileResolutions: string[];
  labels: string[];
  releaseGroups: string[];
  collectionNames: string[];
  languageProfiles: InstanceEntry[];
}

/** A multi-value rule's options, as the rules answer reads them from the library's lists. */
function optionsFrom(rule: MediaRuleDescriptor, lists: LibraryLists): unknown[] | undefined {
  const movie = rule.contentTypes.includes('movie');
  const byInstance = (pair: { radarr: InstanceEntry[]; sonarr: InstanceEntry[] }) =>
    movie ? pair.radarr : pair.sonarr;
  const named = (entries: InstanceEntry[]) =>
    entries.map((e) => ({
      value: e.id,
      label: e.label ?? e.name ?? '',
      providerId: e.providerId,
      providerName: e.providerName,
    }));
  const strings = (values: string[]) => values.map((v) => ({ value: v, label: v }));
  switch (rule.key) {
    case 'tagIds':
      return named(byInstance(lists.tags));
    case 'qualityProfileIds':
      return named(byInstance(lists.qualityProfiles));
    case 'languageProfileIds':
      return named(lists.languageProfiles);
    case 'genres':
      return strings(movie ? lists.genres.movies : lists.genres.series);
    case 'network':
      return strings(lists.networks);
    case 'studio':
      return strings(lists.studio);
    case 'fileContainer':
      return strings(lists.fileContainers);
    case 'videoCodec':
      return strings(lists.videoCodecs);
    case 'audioCodec':
      return strings(lists.audioCodecs);
    case 'fileResolution':
      return strings(lists.fileResolutions);
    case 'labels':
      return strings(lists.labels);
    case 'releaseGroups':
      return strings(lists.releaseGroups);
    case 'collectionName':
      return strings(lists.collectionNames);
    default:
      return undefined;
  }
}

/** The rules as the rules answer serves them over a library holding `lists`. */
export function withOptions(
  rules: MediaRuleDescriptor[],
  lists: LibraryLists
): MediaRuleDescriptor[] {
  return rules.map((rule) => {
    const options = optionsFrom(rule, lists);
    return options ? ({ ...rule, options } as MediaRuleDescriptor) : rule;
  });
}
