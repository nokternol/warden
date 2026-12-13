import type { MediaRuleDescriptor } from '@contract/media';
import type { ContentType } from '@contract/schemas';

// Fixture data for stories and tests: rule descriptors as the rules answer serves them. Which
// stored list or field a rule's options come from is the server's alone; a fixture only states the
// options each rule is served with.

/** The options a fixture serves, by rule key: under a content type for a rule that serves only
 *  that content type, or under `shared` for any rule with that key. */
export type ServedOptions = { [K in ContentType | 'shared']?: Record<string, readonly unknown[]> };

/** `rules`, each served with the options `options` states for it; any other rule is unchanged. */
export function servedWith(
  rules: readonly MediaRuleDescriptor[],
  options: ServedOptions
): MediaRuleDescriptor[] {
  return rules.map((rule) => {
    const own = rule.contentTypes.length === 1 ? options[rule.contentTypes[0]] : undefined;
    const stated = own?.[rule.key] ?? options.shared?.[rule.key];
    return stated ? ({ ...rule, options: stated } as MediaRuleDescriptor) : rule;
  });
}

/** An option an instance minted: a tag or profile, named by its instance. */
export function instanceOption(
  value: number,
  label: string,
  providerId: number,
  providerName: string
) {
  return { value, label, providerId, providerName };
}

/** Options whose value is their own label: genres, codecs, networks and the like. */
export function textOptions(values: readonly string[]) {
  return values.map((value) => ({ value, label: value }));
}
