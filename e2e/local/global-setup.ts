/** Says plainly what is missing, before any browser opens. */
export default async function globalSetup() {
  const api = process.env.E2E_API_ORIGIN ?? "http://localhost:8080";
  const running = await fetch(`${api}/actuator/health`)
    .then((response) => response.ok)
    .catch(() => false);
  if (!running)
    throw new Error(
      `The backend is not running at ${api}. Start it with its demo restaurant (README, "Test against the real backend"), or set E2E_API_ORIGIN in .env.e2e.`,
    );
  if (!process.env.E2E_SEED_PASSWORD)
    throw new Error(
      "Set E2E_SEED_PASSWORD in .env.e2e to the backend's DISHPATCH_SEED_PASSWORD.",
    );
}
