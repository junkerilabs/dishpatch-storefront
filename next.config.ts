import type { NextConfig } from "next";

// What a page may load, and nothing else: itself, Stripe for card payments,
// Cloudflare Turnstile for the bot check, Google Maps for address suggestions
// (only loaded where a restaurant has a map key), and pictures over HTTPS (dish and
// restaurant photos are served by the backend's picture host). Next's own
// inline scripts and the themes' inline styles need 'unsafe-inline'.
const dev = process.env.NODE_ENV !== "production";
// The picture storage a browser uploads photos to, such as
// "https://bucket.example.com". Read when the app is built. Without it the
// admin says that photos are not available.
const uploads = process.env.MEDIA_UPLOAD_ORIGIN ?? "";
if (uploads && !/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(uploads))
  throw new Error(
    "MEDIA_UPLOAD_ORIGIN must be one origin, such as https://bucket.example.com",
  );
// The one address Stripe sends every owner back to, such as
// "https://app.example.com", when it is not each restaurant's own site. Read
// when the app is built and when it runs. An owner's admin sends a form
// there on the way out to Stripe.
const payments = process.env.PAYMENTS_RETURN_ORIGIN ?? "";
if (payments && !/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(payments))
  throw new Error(
    "PAYMENTS_RETURN_ORIGIN must be one origin, such as https://app.example.com",
  );
// The operator console's origin, such as "https://console.example.com". The
// admin takes an operator's one-time code only from a window at this exact
// origin, and from nobody without it. Read when the server answers
// (src/admin/operator/console-origin.ts); checked here so a wrong value
// stops the build and the start.
const operatorConsole = process.env.OPERATOR_CONSOLE_ORIGIN ?? "";
if (
  operatorConsole &&
  !/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(operatorConsole)
)
  throw new Error(
    "OPERATOR_CONSOLE_ORIGIN must be one origin, such as https://console.example.com",
  );
// Photos in the size and format a guest's screen needs (DS-86). Off unless
// PHOTO_RESIZE is 1, and always off on Vercel, where resizing is charged for:
// there, and wherever it is off, a photo is drawn from its own address as it
// is and this server's image service answers 404. Read when the app is built
// and when it runs.
const resizePhotos = process.env.PHOTO_RESIZE === "1" && !process.env.VERCEL;
// The one host the image service may fetch from: where the backend serves
// pictures (its MEDIA_PUBLIC_URL), such as "https://pictures.example.com".
const pictures = process.env.MEDIA_PUBLIC_ORIGIN ?? "";
// Over HTTPS, or on this computer, as the browser tests' stand-in is.
if (
  resizePhotos &&
  !/^(https:\/\/[a-z0-9.-]+|http:\/\/localhost)(:\d+)?$/i.test(pictures)
)
  throw new Error(
    "PHOTO_RESIZE=1 needs MEDIA_PUBLIC_ORIGIN, one HTTPS origin such as https://pictures.example.com",
  );
const images: NextConfig["images"] = resizePhotos
  ? {
      remotePatterns: [new URL(`${pictures}/**`)],
      // Nothing of this site's own is resized.
      localPatterns: [],
      formats: ["image/webp"],
      qualities: [75],
      // A redirect could lead to a host that is not the picture host.
      maximumRedirects: 0,
      // A new photo gets a new address, so a resized one keeps for 31 days.
      minimumCacheTTL: 31 * 24 * 60 * 60,
      // The container keeps resized photos in memory (deploy/compose.yaml).
      maximumDiskCacheSize: 64 * 1024 * 1024,
      // The backend takes no photo over 10 MB.
      maximumResponseBody: 11 * 1024 * 1024,
      // A picture host on this computer, as in the browser tests. Any other
      // private address is refused.
      dangerouslyAllowLocalIP: /\/\/localhost(:|$)/.test(pictures),
    }
  : { unoptimized: true };
const policy = (change: Record<string, string> = {}) =>
  basePolicy
    .map((rule) => {
      const name = rule.split(" ")[0] ?? "";
      return change[name] ?? rule;
    })
    .join("; ");
const basePolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} https://js.stripe.com https://challenges.cloudflare.com https://maps.googleapis.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' https:",
  "font-src 'self' data:",
  `connect-src 'self' https://api.stripe.com https://challenges.cloudflare.com https://maps.googleapis.com https://places.googleapis.com${dev ? " ws:" : ""}`,
  "frame-src https://js.stripe.com https://hooks.stripe.com https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
];
const ruleFor = (name: string) =>
  basePolicy.find((one) => one.startsWith(name)) ?? "";
const connect = ruleFor("connect-src");
const script = ruleFor("script-src");
const style = ruleFor("style-src");
const font = ruleFor("font-src");
const mapHosts = "https://maps.gstatic.com";
const contentSecurityPolicy = policy();

const nextConfig: NextConfig = {
  allowedDevOrigins: ["demo.localhost"],
  // The admin's pages need the first in the browser, to know where to send
  // the form. A photo needs the second, to know whether its host is resized.
  env: {
    NEXT_PUBLIC_PAYMENTS_RETURN_ORIGIN: payments,
    NEXT_PUBLIC_PHOTO_RESIZE_ORIGIN: resizePhotos ? pictures : "",
  },
  images,
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            // Google Pay opens from Stripe's own frame on checkout.
            value:
              'camera=(), microphone=(), geolocation=(self), payment=(self "https://js.stripe.com")',
          },
        ],
      },
      {
        // The admin frames the dish preview below and, on its sign-in,
        // Cloudflare's bot check. It sends photos to the picture storage.
        // Nothing else may. Its delivery zones are set on
        // Google's map, which brings its own scripts, fonts and styles.
        source: "/admin/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: policy({
              "frame-src": "frame-src 'self' https://challenges.cloudflare.com",
              "script-src": `${script} ${mapHosts}`,
              "style-src": `${style} https://fonts.googleapis.com`,
              "font-src": `${font} https://fonts.gstatic.com`,
              "connect-src": uploads
                ? `${connect} ${mapHosts} ${uploads}`
                : `${connect} ${mapHosts}`,
              ...(payments
                ? { "form-action": `form-action 'self' ${payments}` }
                : {}),
            }),
          },
        ],
      },
      {
        // The dish preview is shown in a frame by this site's own admin.
        source: "/preview/:kind(dish|announcement)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: policy({ "frame-ancestors": "frame-ancestors 'self'" }),
          },
        ],
      },
      {
        // A design preview is private. Its link holds the token, so it is
        // never stored, indexed, or passed on to a picture's host.
        source: "/preview/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        // Pages about one person, or opened by a link that holds a token. What
        // they show is read by the browser and is not in the page itself; no
        // cache keeps them all the same, and no address is passed on whole.
        source:
          "/:page(account|admin|checkout|orders|reservations|sign-in|register|forgot-password|reset-password|verify-email|confirm-email|accept-invite|gift-cards|app-check|connect)/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Referrer-Policy", value: "strict-origin" },
        ],
      },
      {
        // A font file's address holds its package version, so it never changes.
        // The restaurant's emails use its theme's fonts too, and a mail program
        // is another origin, which a font needs permission for.
        source: "/theme-fonts/files/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
