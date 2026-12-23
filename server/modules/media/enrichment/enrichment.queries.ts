import { eq } from 'drizzle-orm';
import { enrichmentField, mediaEnrichment } from '../../../database/schema';
import type { DrizzleDb } from '../../../kernel/db';
import type { ReportedFacts } from '../../providers';

interface Deps {
  db: DrizzleDb;
}

/**
 * The DAL seam behind the EAV media_enrichment shape — the one place that
 * pivots (mediaIdentityId, fieldId, value) rows into/out of the
 * ReportedFacts object shape every consumer works with.
 */
/** One fact one provider reported about one title. */
export interface StoredFact {
  mediaIdentityId: number;
  providerId: number;
  field: keyof ReportedFacts;
  value: unknown;
}

export class EnrichmentQueries {
  constructor(private deps: Deps) {}

  /** Every stored fact, with the provider that reported it. */
  async allFacts(): Promise<StoredFact[]> {
    const rows = await this.deps.db
      .select({
        mediaIdentityId: mediaEnrichment.mediaIdentityId,
        providerId: mediaEnrichment.providerId,
        field: enrichmentField.key,
        value: mediaEnrichment.value,
      })
      .from(mediaEnrichment)
      .innerJoin(enrichmentField, eq(enrichmentField.id, mediaEnrichment.fieldId))
      .orderBy(mediaEnrichment.id);
    return rows.map((row) => ({
      ...row,
      field: row.field as keyof ReportedFacts,
      value: JSON.parse(row.value),
    }));
  }

  /**
   * Replaces every fact one provider reported with `factsByTitle`, in one batch so a reader never
   * sees the provider's facts half gone. A title or field the provider no longer reports loses its
   * fact from that provider; other providers' facts are untouched. `isSameServer` answers whether the
   * provider still is the server the facts came from. It is asked after the reads and immediately
   * before the batch, and nothing is written when it answers false.
   */
  async replaceProviderFacts(
    providerId: number,
    factsByTitle: Map<number, Partial<ReportedFacts>>,
    isSameServer: () => boolean
  ): Promise<void> {
    const fieldRows = await this.deps.db.select().from(enrichmentField);
    const fieldIdByKey = new Map(fieldRows.map((f) => [f.key, f.id]));
    const rows = [...factsByTitle.entries()].flatMap(([mediaIdentityId, facts]) =>
      Object.entries(facts)
        .filter(([, value]) => value !== null && value !== undefined)
        .map(([key, value]) => {
          const fieldId = fieldIdByKey.get(key);
          // A key ReportedFacts declares but enrichment_field has no seeded row for is
          // migration/ReportedFacts drift (docs/architecture/media-enrichment-eav-model.md's
          // accepted, documented risk): fail loudly rather than as an opaque constraint error.
          if (fieldId === undefined) {
            throw new Error(
              `enrichment_field has no seeded row for: ${key} — migration seed is out of sync with ReportedFacts`
            );
          }
          return { mediaIdentityId, fieldId, providerId, value: JSON.stringify(value) };
        })
    );
    const removeExisting = this.deps.db
      .delete(mediaEnrichment)
      .where(eq(mediaEnrichment.providerId, providerId));
    const batches = [];
    for (let i = 0; i < rows.length; i += 500) {
      batches.push(this.deps.db.insert(mediaEnrichment).values(rows.slice(i, i + 500)));
    }
    if (!isSameServer()) return;
    await this.deps.db.batch([removeExisting, ...batches]);
  }
}
