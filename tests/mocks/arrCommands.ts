import { type HttpHandler, HttpResponse, http } from 'msw';
import { z } from 'zod';

/**
 * In-memory stand-ins for the command queues of Radarr and Sonarr. Each answers `POST .../command`
 * as the service does: it reads only the id field its command has, finds the command's name in
 * any letter case, and records which titles the command would act on. A field the command does not
 * have is ignored; a name the service does not have answers 500.
 *
 * Oracle (commits read on 2026-12-22), the command and handler sources each service runs:
 * - Sonarr `bc54afb`: `IndexerSearch/SeriesSearchCommand.cs` (`SeriesId`),
 *   `MediaFiles/Commands/RescanSeriesCommand.cs` (`SeriesId`),
 *   `MediaFiles/DiskScanService.cs` (no id: whole library),
 *   `Tv/Commands/RefreshSeriesCommand.cs` (`SeriesIds` list),
 *   `MediaFiles/Commands/RenameSeriesCommand.cs` (`SeriesIds` list).
 * - Radarr `20851c9`: `MediaFiles/Commands/RescanMovieCommand.cs` (`MovieId`),
 *   `MediaFiles/DiskScanService.cs` (no id: whole library),
 *   `Movies/Commands/RefreshMovieCommand.cs` (`MovieIds` list),
 *   `IndexerSearch/MoviesSearchCommand.cs` (`MovieIds` list),
 *   `MediaFiles/Commands/RenameMovieCommand.cs` (`MovieIds` list),
 *   `Movies/Commands/RefreshCollectionsCommand.cs` (`CollectionIds` list),
 *   `src/Radarr.Api.V3/Commands/CommandController.cs` and `src/Radarr.Http/ErrorManagement/RadarrErrorPipeline.cs`.
 *
 * Not modelled: ids outside `library`, and a command equal to one still queued or running.
 */

export interface AcceptedCommand {
  command: string;
  titles: readonly number[];
}

export interface CommandQueue {
  handler: HttpHandler;
  accepted: readonly AcceptedCommand[];
}

type IdField = 'movieId' | 'movieIds' | 'collectionIds' | 'seriesId' | 'seriesIds';

/** What a command reads for its titles, and what the service acts on when that field is missing or empty. */
interface CommandSpec {
  field: IdField;
  withoutField: 'nothing' | 'library';
}

const ONE_ID = z.number().nullish();
const ID_LIST = z.array(z.number()).nullish();

const COMMAND_BODY = z.looseObject({
  name: z.string(),
  movieId: ONE_ID,
  movieIds: ID_LIST,
  collectionIds: ID_LIST,
  seriesId: ONE_ID,
  seriesIds: ID_LIST,
});

const RADARR_COMMANDS: Record<string, CommandSpec> = {
  MoviesSearch: { field: 'movieIds', withoutField: 'nothing' },
  RefreshMovie: { field: 'movieIds', withoutField: 'library' },
  RescanMovie: { field: 'movieId', withoutField: 'library' },
  RenameMovie: { field: 'movieIds', withoutField: 'nothing' },
  RefreshCollections: { field: 'collectionIds', withoutField: 'library' },
};

function commandQueue(
  url: string,
  library: readonly number[],
  commands: Record<string, CommandSpec>
): CommandQueue {
  const accepted: AcceptedCommand[] = [];
  const handler = http.post(url, async ({ request }) => {
    const sent = COMMAND_BODY.parse(await request.json());
    const found = Object.entries(commands).find(
      ([name]) => name.toLowerCase() === sent.name.toLowerCase()
    );
    if (!found) {
      return HttpResponse.json(
        { message: 'Sequence contains no matching element' },
        { status: 500 }
      );
    }
    const [name, spec] = found;
    const value = sent[spec.field];
    const ids = typeof value === 'number' ? [value] : (value ?? []);
    const titles = ids.length > 0 ? ids : spec.withoutField === 'library' ? [...library] : [];
    accepted.push({ command: name, titles });
    return HttpResponse.json({ id: accepted.length, name, status: 'queued' }, { status: 201 });
  });
  return { handler, accepted };
}

/** Radarr's command queue. `library` is every movie id Radarr holds. */
export function radarrCommandQueue(library: readonly number[]): CommandQueue {
  return commandQueue('*/api/v3/command', library, RADARR_COMMANDS);
}

const SONARR_COMMANDS: Record<string, CommandSpec> = {
  SeriesSearch: { field: 'seriesId', withoutField: 'nothing' },
  RefreshSeries: { field: 'seriesIds', withoutField: 'library' },
  RescanSeries: { field: 'seriesId', withoutField: 'library' },
  RenameSeries: { field: 'seriesIds', withoutField: 'nothing' },
};

/** Sonarr's command queue. `library` is every series id Sonarr holds. */
export function sonarrCommandQueue(library: readonly number[]): CommandQueue {
  return commandQueue('*/api/v3/command', library, SONARR_COMMANDS);
}
