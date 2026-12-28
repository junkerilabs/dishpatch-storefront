/**
 * The operator console's origin, such as "https://console.example.com"
 * (`OPERATOR_CONSOLE_ORIGIN`, read when the server answers). The admin takes
 * an operator's one-time code only from a window at exactly this origin
 * (DS-106). Empty when it is not set or is not one origin: the admin then
 * takes no code from anyone.
 *
 * It must be https, except on this computer, where the console runs on
 * `localhost`. `next.config.ts` refuses to build or start with a value that
 * is not an origin at all.
 */
export function consoleOrigin(value = process.env.OPERATOR_CONSOLE_ORIGIN) {
  if (!value || !/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(value)) return "";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "";
  }
  const local =
    url.hostname === "localhost" ||
    url.hostname.endsWith(".localhost") ||
    url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !local) return "";
  // As a browser writes it in a message's `origin`: lower case, and without
  // the port when it is the scheme's own.
  return url.origin;
}
