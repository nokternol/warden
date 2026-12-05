/**
 * A provider's stored URL is the host the owner typed with the type's API path appended, which the
 * server does when it saves or tests the address (`addressOf` in `providerInput`). This is the
 * inverse, for showing the host again when the owner edits a saved provider.
 */

/** The host the user entered, recovered from a stored URL by removing `apiPath`. */
export function hostOf(url: string, apiPath: string): string {
  if (apiPath && url.endsWith(apiPath)) return url.slice(0, -apiPath.length);
  return url;
}
