/**
 * The connection details for a provider that a test stands up at `host`, written as
 * `scheme://machine[:port][/path]`, spread into the provider the test creates, updates or probes.
 */
export function serviceAt(host: string): { url: string } {
  return { url: host };
}
