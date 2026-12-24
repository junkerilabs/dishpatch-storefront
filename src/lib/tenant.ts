/** demo.localhost:3000 is the restaurant "demo". A real site maps its domain. */
export function tenantFromHost(host: string | null) {
  return host?.match(/^([a-z0-9-]+)\.localhost(?::\d+)?$/)?.[1];
}
