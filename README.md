# Dishpatch storefront

The website a restaurant's guests order from, and the admin its owner and staff
use under `/admin` on the same site. One deploy serves every restaurant.

The backend is `junkerilabs/dishpatch`. This project only reads its API.

## Run it

Node 26.15.1 and the npm that comes with it (11.21.3) are required. npm refuses
to install on any other version.

```sh
nvm install
npm ci
API_ORIGIN=http://localhost:8080 npm run dev
```

`API_ORIGIN` is the backend's address. `npm start` also needs
`TRUSTED_PROXY_HOPS` (see below). Open `http://demo.localhost:3000` for the
storefront and `http://demo.localhost:3000/admin` for the admin. The part of the
address before `.localhost` names the restaurant.

## How a request finds its restaurant

One deploy serves every restaurant. Nothing about a restaurant is set at build
time.

- `src/proxy.ts` runs before every page. It asks the backend for the
  restaurant at the request's `Host`. An unknown address answers 404 and a
  suspended restaurant answers 403, each with its own short page.
- When the backend answers that first question with an error of its own, the
  page is "Something went wrong" with status 500 and the backend's request
  id. When it does not answer at all, the page is "Online ordering is not
  answering right now" with status 503. An address no page answers gets
  "We can't find that page" with status 404
  (`src/app/(storefront)/[...missing]/route.ts`). All three are in the
  restaurant's theme with its phone number and a link to the menu
  (`src/lib/system-page.ts`). While the backend is failing, the theme and
  phone number are the ones this server last drew for that address; a server
  that has not drawn the site yet answers with the plain page.
- The browser calls `/api/v1/...` on the restaurant's own domain, and
  `src/app/api/v1/[...path]/route.ts` passes the call to the backend. The
  refresh cookie then belongs to the restaurant's site.
- `name.localhost` names the restaurant by its slug (`X-Tenant`), for local
  work and tests: a server with `SITE_ENVIRONMENT` set to `production` or
  `preview` does not take it. Any other
  address is sent as `X-Forwarded-Host`, and the backend looks it up in its
  verified domains.

**The backend must trust this server.** It reads `X-Forwarded-Host` and
`X-Forwarded-For` only from addresses in its `TRUSTED_PROXIES` setting
(default: this computer only). Where the two run on different machines, add
this server's address there. Without it every restaurant on its own domain
answers 404, and the backend counts all guests as one address for its rate
limits.

**This server must be told what stands in front of it.** A caller can write
anything in `X-Forwarded-For`. `TRUSTED_PROXY_HOPS` is the number of our own
proxies in front of this server that each add the caller's address to that
header: 1 for a single load balancer, 2 for a CDN and a load balancer, 0 for
none. Only the entry that many places from the end is passed to the backend.
With 0, no address is passed on. Without `API_ORIGIN` and
`TRUSTED_PROXY_HOPS`, a production server answers 500 to every request and
logs which one is missing.

**Photos need the picture storage's address when the app is built.** The
admin sends a photo straight from the browser to the backend's picture
storage, and a page may only connect to hosts its security header names.
Build with `MEDIA_UPLOAD_ORIGIN` set to the storage's origin, such as
`https://bucket.example.com` (the host of the upload addresses the backend
signs; see the backend's `docs/operations/picture-storage.md`), and give the
running server the same value. Without it everything else works, and the
admin says that photos are not available. `npm run build:e2e` builds with the
browser tests' stand-in storage.

**Photos can be resized for each screen, on our own server only.** A
restaurant's photo is kept as the owner sent it, up to 10 MB. With
`PHOTO_RESIZE=1` and `MEDIA_PUBLIC_ORIGIN` set to the origin the backend
serves pictures from (the origin of its `MEDIA_PUBLIC_URL`, such as
`https://pictures.example.com`), guest pages ask this server's image service
(`/_next/image`, part of Next.js) for each photo, and it sends a WebP no wider
than the screen needs: a phone gets a small file and a laptop a larger one.
Both settings are read when the app is built and when it runs, and must be the
same both times.

- It is off unless `PHOTO_RESIZE` is `1`, and always off on Vercel (where
  `VERCEL` is set), because Vercel charges for resizing. When it is off, every
  photo is drawn from its own address as it is, and `/_next/image` answers 404.
- The image service fetches from `MEDIA_PUBLIC_ORIGIN` and from no other host,
  follows no redirect, and resizes none of this site's own files. A photo at
  any other address is drawn as it is. The picture host must be on HTTPS and
  on a public address. The one exception is `localhost`, which the browser
  tests use.
- Resized photos are kept for 31 days, in at most 64 MB under `.next/cache`. A
  new photo has a new address, so an old one is never shown in its place.
- All guest photos go through one component, `src/storefront/photo.tsx`, which
  takes the width the photo is drawn at. The restaurant's logo and the admin's
  own pictures are left as they are.

**Stripe sends every owner back to one address.** The backend has one return
address for all restaurants (`STRIPE_ONBOARDING_RETURN_URL`,
`STRIPE_ONBOARDING_REFRESH_URL` and `STRIPE_OAUTH_REDIRECT_URL`, at
`/settings/payments`, `/settings/payments/refresh` and
`/settings/payments/connected`), while each admin lives on its restaurant's
own site. Point that address at this app and set `PAYMENTS_RETURN_ORIGIN` to
its origin, such as `https://app.example.com`, when the app is built and when
it runs. On the way out to Stripe an owner's admin sends a form to
`/settings/payments/leave` there, which notes the owner's site in a cookie.
When Stripe sends the owner back, the same address sends them on to
`/admin/payments/stripe` on their own site. The site is taken from the
browser's `Origin` header, never from a link, and the backend must know it as
a restaurant's site. Without the setting each restaurant's own site does
this for itself, which only works when the backend's return address is that
site. The code is `src/admin/payments/stripe-return.ts`.

## Live orders

The admin's order list and kitchen view follow the backend's stream of a
location's order changes (`GET /locations/{id}/order-events`, server-sent
events) and read the list again at each one. `src/api/follow-orders.ts` holds
the connection: the generated client connects again when the stream ends,
names the last event it got, and waits longer after each refusal.

- While the stream cannot be had, the list asks every 5 seconds as before, and
  the screen says so beside the count of orders. It also does with more than
  three locations in view, since each is a connection of its own.
- A web server in front must pass the stream on as it comes. The backend sends
  something every 20 seconds and asks nginx not to hold it back; Caddy does not.
- A site served over plain HTTP/1.1 gives a browser six connections in all, so
  several tabs with live orders can use them up. Over HTTPS (HTTP/2) that limit
  does not apply.

## Operators from the console

A Heyord operator can work inside one restaurant's admin for up to an hour,
under their own name (DS-106; the backend's side is KAN-349 to KAN-356). It
is off until `OPERATOR_CONSOLE_ORIGIN` is set to the console's origin, such
as `https://console.example.com`, on the running server. It must be https,
except on `localhost`. A value that is not one origin stops the build and the
start. Without it the admin takes no code from anyone.

- The console opens `/admin/operator-access` on the restaurant's site in a
  new window, without `noopener`. The admin posts
  `{ type: "dishpatch:operator-access:ready" }` to the window that opened it,
  addressed to the console's origin. The console answers with
  `{ type: "dishpatch:operator-access:code", code }`, addressed to the
  restaurant's origin, where `code` comes from
  `POST /api/v1/operator-access/handover`.
- The admin takes a message only when its `origin` is exactly the setting
  and its `source` is the window that opened it, takes one code, and trades
  it at `POST /api/v1/auth/operator-access`. The code and the token are never
  in an address, a log or browser storage.
- The token stays in that window's memory (`src/api/operator-access.ts`). It
  is not told to other tabs and is never renewed with the staff refresh
  cookie, and that window ignores a staff member signing in or out in
  another tab. A reload forgets the token: the window asks the console for a
  new code. The one thing kept, in `sessionStorage`, is a mark that the
  window was an operator's, so a reload never restores a staff session
  there.
- A bar on every screen names the operator, says when the session ends and
  has the way out. When the session is over the screens close and the window
  says so; the way back in is the console.
- A refund, an order status change, an archive, a delete, starting Stripe
  setup or a new login for a printer first asks for a code from the
  operator's authenticator app and a reason, which goes in
  `X-Operator-Reason`. A code counts for four minutes here, five on the
  backend.
- How much of the admin opens goes by the operator's role, as on the backend
  (`src/admin/permissions.ts`). An administrator gets the owner's admin
  without the activity log, the team and sign-in settings, and opening a
  location. Support and billing operators get one screen, a location's
  printers (KAN-408): they add one, claim it with the code it prints, print a
  test page and change the print settings, and give it a new login or remove
  it with a code and a reason. Every other address says that it is closed to
  them, and its requests are not sent. Which roles the console gets a code for
  is the backend's decision too (`POST /api/v1/operator-access/handover`).
- An administrator sees a location's payment account and payouts, and starts
  its Stripe setup with a code and a reason. Connecting a Stripe account the
  restaurant already has stays with the owner. Coming back from Stripe's pages
  loads the admin again, so the window asks the console for a new code: the
  console has to be open still. If Stripe's pages cut the window's link to the
  console, the window says to open the admin from the console again.

## Chat apps that read a restaurant

An owner can let a chat app read the restaurant, never change it (KAN-400;
the backend's side is KAN-372 and `docs/security/program-access.md` there).
The switch and the list of connected chat agents are on the admin's Settings,
Security. The whole card stays away until the backend's `PROGRAM_APPROVAL_PAGE`
names the page where people approve a chat app. That page is `/connect`, and
there is one for all restaurants:

- Set it to `/connect` on the address of `PAYMENTS_RETURN_ORIGIN`, such as
  `https://app.example.com/connect`. It asks for the restaurant's website and
  goes on to `/admin/connect` there, where the person signs in as always.
- For a single restaurant it can be that restaurant's own `/connect`, which
  asks nothing.

The chat app's request is the address's query. It is passed on as it came, and
only the backend reads it.

## Check it

```sh
npm run check
```

This runs, in order: the generated API client against the OpenAPI file, Biome,
the TypeScript type check, the unit and component tests, the production build,
the production server over HTTP, and `npm audit`. It stops at the first failure.

```sh
npm run check:browser
```

This downloads Playwright's Chromium and runs the storefront and the admin in it
at desktop and phone size, with accessibility checks and screenshots
(`npx playwright show-report`).

Every page these tests open is scanned for WCAG 2.2 AA, the size of what a
finger has to hit included (`e2e/check-page.ts`). `e2e/keyboard.spec.ts` uses no
mouse: it places an order, moves one along in the kitchen, and goes through
every control of the guest's pages and of the admin's screens, forwards and
back. Each has to show that it is chosen, and nothing may lie over it.

### Other browsers, and 200% zoom

`ci.yml` runs Chrome only. The same tests run in Firefox, Safari's engine and
Edge, on a desktop and at a phone's size, and in Chrome at 200% zoom:

```sh
npx playwright install firefox webkit
npm run build:e2e
npm run test:engines -- --project=firefox
```

The projects are `firefox`, `firefox-phone`, `safari`, `iphone`, `edge`,
`edge-phone` and `zoom`. On GitHub, Actions, **Browsers**, Run workflow runs them
all beside the check of every page in every theme below. It also runs when a
pull request changes one of its own files.

What it cannot show, and a real phone has to: VoiceOver and TalkBack, Apple Pay
and Google Pay, and a sign-in kept by Safari over HTTPS. Text on a restaurant's
own photo is only as readable as the photo lets it be; no scan measures that.

### The speed budget

Both checks run on every pull request.

- `e2e/speed.spec.ts` opens home and the menu as a mid-range phone on a 4G
  line would: a processor four times slower than the machine running the
  test, 1.6 Mbit/s down and 150 ms there and back (the settings Lighthouse
  uses for a phone). The main content has to show within 2.5 seconds, the
  page has to react within 200 ms, and what is on screen may move by no more
  than 0.1 (Google's "good" limits). Each page also has a most it may send as
  scripts. The same file checks that pages that take no payment ask Stripe,
  Cloudflare and Google for nothing.
- `e2e/server.spec.ts` reads the scripts of the guest's pages and of the
  admin's, and fails when one holds the other's code.

A page's first fonts are asked for at once (`scripts/theme-fonts.ts` lists
them for each theme), so text does not move when its font arrives. Pages are
built for each request, so a menu change shows on the next visit.

## Check every page in every theme

One run opens every guest page in each of the 20 themes at 360, 390, 768, 1280
and 1920 px, and has each theme place an order, pay by card and follow it. It
fails when a page is wider than its screen, when a link, button or field is cut
off at the side, when the accessibility scan or the keyboard finds a fault,
when a script fails or when a page does not open. It also
opens a restaurant with long names and a large menu, one with no photos and a
single location, and every header, home page top and footer in each theme.

```sh
npm run build:e2e
npm run test:themes                       # everything: about an hour
THEME=olea npm run test:themes            # one theme, or a few: himal,olea
WIDTHS=360,1280 npm run test:themes       # some widths
```

It writes each page's picture to `theme-gallery/`, which git ignores, and
builds `theme-gallery/index.html`: every theme, every page, one picture per
width, with what the run found at the top. It is too long to run with each
pull request, so CI does not run it. It uses the mock backend and a stand-in
for Stripe, as the other browser tests do.

## Test against the real backend

CI runs the browser tests against `e2e/mock-api.ts`. On your own computer, one
command runs them against the real backend and its demo restaurant:

```sh
npm run test:local
```

It needs the backend (`junkerilabs/dishpatch`) running with its `local,seed`
profiles, and a file `.env.e2e` here, which git ignores:

```sh
E2E_API_ORIGIN=http://localhost:8080
E2E_SEED_PASSWORD=<the backend's DISHPATCH_SEED_PASSWORD>
BOARDS_DIR=<folder with the design boards as HTML pages>
E2E_PRINTING=1
```

`E2E_PRINTING=1` adds the printers screen's test, and needs a backend with
`PRINTING_ENABLED=true` in its `.env`. A pretend printer signs in to the
backend's own local broker, prints its code, reports its faults and takes a
kitchen ticket (`e2e/local/pretend-printer.ts`). No paper is tried. Set
`E2E_BROKER_CONTAINER` when the broker's container is not
`dishpatch-mosquitto-1`. It also adds the kitchen ticket to the test of orders
for later, whose delivery half needs a Google Maps server key in the backend
and is left out without one.

If the backend is not running, the command says so and stops. It refuses any
`E2E_API_ORIGIN` that is not on this computer, because the tests change data:
they place an order and cancel it, and turn "pay at pickup" on for the demo
location and back off. Orders cannot be deleted, so cancelled test orders stay
in the backend's history, named "E2E ...".

Every page the tests open is scanned for accessibility problems after its
animations finish. With `BOARDS_DIR` set, each page is also saved beside its
board in `test-results/boards/`.

To put one page beside its board at 1280 px and 390 px without a test:

```sh
npm run board -- http://demo.localhost:3000/ ThemeHimal home
```

## Staging

Staging is one container on the same server as the backend. It is built on the
server from a checkout of this repository. Nothing here deploys by itself:
every step below is a command you run on the server.

The server needs Docker with the compose plugin, git, the backend already
running on a loopback port, and a web server (Caddy or nginx) that holds the
certificates.

**First time**

1. Clone this repository on the server and go into it.
2. `cp deploy/.env.example deploy/.env` and check its four settings:
   `SITE_ENVIRONMENT=staging`, a free `STOREFRONT_PORT`, `API_ORIGIN` set to
   the staging backend's loopback address, and `TRUSTED_PROXY_HOPS=1` for one
   web server in front. To have the server resize photos, also set
   `PHOTO_RESIZE=1` and `MEDIA_PUBLIC_ORIGIN` (see "Photos can be resized"
   above). For photo uploads, see "Connect a picture bucket" below. The file
   holds no secret.
3. `sh deploy/deploy.sh`. It builds the image from the checked-out commit,
   starts it, and waits until `/api/health` answers.
4. In the web server, send each restaurant's domain to
   `127.0.0.1:<STOREFRONT_PORT>`. Keep the `Host` header as the guest sent it,
   and add the guest's address to `X-Forwarded-For`. For Caddy that is:

   ```
   momo.staging.example.test {
       reverse_proxy 127.0.0.1:3100
   }
   ```

   The storefront listens on loopback only, so it cannot be reached past the
   web server.

**Add a restaurant's domain**

1. In the operator console, add the domain to the restaurant and verify it.
   The storefront finds a restaurant only by a domain the backend has
   verified.
2. Point the domain's DNS at the server and add it to the web server as in
   step 4 above.
3. Open the site. An address the backend does not know answers "There is no
   restaurant at this address", which means step 1 is not done.

**Connect a picture bucket**

Until this is done the admin says that photos are not available, and
everything else works. The bucket's own rules, and Cloudflare R2 step by step,
are in the backend's `docs/operations/picture-storage.md`.

1. Set the backend's `MEDIA_` settings in its own `.env` and restart it.
2. In `deploy/.env` here, set `MEDIA_UPLOAD_ORIGIN` to the origin of the
   upload addresses the backend signs. With the backend's
   `MEDIA_BUCKET_PATH_STYLE=false` that is `MEDIA_BUCKET_ENDPOINT` with the
   bucket's name in front of the host, and with `true` it is
   `MEDIA_BUCKET_ENDPOINT` as it is:

   | Backend's endpoint            | Path style | `MEDIA_UPLOAD_ORIGIN`                  |
   | ----------------------------- | ---------- | -------------------------------------- |
   | `https://storage.example.com` | `false`    | `https://<bucket>.storage.example.com` |
   | `https://storage.example.com` | `true`     | `https://storage.example.com`          |

   No path and no slash at the end. A value of another shape stops the build
   and leaves the running storefront as it is.
3. If this server resizes photos, set `MEDIA_PUBLIC_ORIGIN` to the origin of
   the backend's `MEDIA_PUBLIC_URL`.
4. `sh deploy/deploy.sh`. The settings are built into the image, so a restart
   alone changes nothing.
5. In the bucket's browser (CORS) rule, allow every address the admin is
   opened at: each restaurant's own domain.
6. In the admin, put a photo on a dish. "Photos are not available on this site
   yet" means that `MEDIA_UPLOAD_ORIGIN` is not the backend's upload origin.
   "The picture could not be sent to the picture storage" means that the
   bucket's browser rule leaves out this address.

**Update**

```sh
git pull
```

```sh
sh deploy/deploy.sh
```

If the new container does not come up healthy, the script starts the previous
image again and exits with an error. `deploy/deploys.log` keeps one line for
each deploy.

**Go back**

```sh
sh deploy/deploy.sh rollback
```

This starts the image that ran before the last deploy. Running it a second
time returns to the newer one.

**Check it after a deploy**

From any computer with this repository installed:

```sh
SMOKE_SITES=https://momo.staging.example.test,https://thali.staging.example.test npm run test:smoke
```

For each site it opens the home page, the menu and the admin's sign-in, and
checks that the site tells search engines to stay out. With two or more sites
it also checks that each shows its own restaurant. It only reads: it signs in
nowhere and places no order.

**What staging does differently**

- Every page carries `X-Robots-Tag: noindex, nofollow` unless
  `SITE_ENVIRONMENT` is `production`.
- Card payments use whatever Stripe keys the staging backend holds. Use test
  keys there.

## What is where

- `src/storefront`: the storefront's sections and themes.
- `src/storefront/theme`: a theme is data. `data/` holds all 20 themes from the
  design source; `index.ts` lists the ones this version can draw. `css.ts` turns
  a theme into CSS variables (`--sf-*`), and `storefront.css` is the only place
  that reads them. `contrast.ts` checks a restaurant's brand colour.
- `src/admin`: the admin. It loads no theme code, and a guest's page loads no
  admin code.
- `src/api`: the one API client both parts share. `src/api/generated` is written
  by Orval (`npm run api:generate`) from `openapi/dishpatch.json`. Do not edit it.
  `npm run api:refresh` fetches the backend's current file and regenerates.
  Components never call `fetch`; a lint rule refuses it outside `src/api/http.ts`.
- `src/components/ui`: shadcn/ui components on Base UI.
- `src/app`: routes only. `(storefront)` and `admin` each have their own layout.
- `e2e`: browser tests, and `mock-api.ts`, a stand-in backend for them.

## A restaurant's design

`src/storefront/site/get-site-config.ts` is the only place that knows where a
design comes from: the backend's published copy (`GET /site-design`), asked on
every request, so a published change needs no deploy. `config.ts` holds the
checked shape. The look (theme, header, top, footer) is the operator's; the
content (top and sections) is the owner's. Anything this version does not know
falls back to a safe default and is logged as `Site design (...)`.

`/preview/<token>` shows a draft from a preview link for an hour. It is never
cached or indexed.

## What search engines are told

`src/storefront/site/seo.ts` builds each restaurant's titles, description,
preview picture, icon, sitemap, robots file and schema.org data (a
`Restaurant` for each location on the home page, a `Menu` on the menu page)
from that restaurant's own name, words, photos, hours and live menu. The
layout's `generateMetadata`, `src/app/sitemap.ts` and `src/app/robots.ts` call
it with Next.js's own metadata features.

`main-address.ts` is the only place that decides the one address a
restaurant's pages are found at. Today that is the address the request came
to, because the backend's public API does not say which verified domain is
the main one.

Only a site with `SITE_ENVIRONMENT=production` lets search engines in, and
then only to the home page, menu, locations, booking and contact pages.

## How a page is put together

`src/storefront/sections/registry.ts` maps each header, top, footer and section
name to its component. `render.tsx` builds the home page from the design
(`HomePage`) and gives every other page the same frame (`SiteShell`). A section
that is switched off, empty, unknown or failing is left out and the rest of
the page still shows. A section gets `{ section, site }` and nothing else: a
lint rule refuses ordering, cart and payment imports under
`src/storefront/sections`. Catering has no entry in the registry, so it stays
off until its screens are decided.

`/menu` still holds the stack proof's ordering page. The menu, cart and
checkout stories replace it.

## Themes

To see every value a theme sets, start the site with `THEME_TOKENS_PAGE=1` and
open `/theme-tokens/himal`, `/theme-tokens/corner` or `/theme-tokens/table`.
Without that setting the page answers 404.

Theme fonts come from the `@fontsource` packages. `scripts/theme-fonts.ts`
writes one stylesheet per theme to `public/theme-fonts`, with the font files it
names, so a guest downloads one theme's fonts and a build needs no network. It
runs after every `npm ci`; run `npm run fonts` after changing
`src/storefront/theme/fonts.ts`. The folder is not committed.

To add a theme: add its font packages, list their stylesheets in `fonts.ts`,
set the families in its file under `data/`, add it to `index.ts`, and fix any
pair `theme.test.ts` lists as too faint.

## Things to know

- **Next.js editor hints do not work with TypeScript 7.** The `next` plugin in
  `tsconfig.json` does not load in the editor. `npm run typecheck` and
  `npm run build` do check types.
- **Do not run `shadcn add select`.** `src/components/ui/select.tsx` has two
  fixes a fresh copy undoes: the list can render inside the page's main area
  (`container`), and the arrow sits inside the select's own icon part.
  `select.test.tsx` fails if either is lost.
- **After `shadcn add chart`, run `npm install recharts@3.11.3`.** The shadcn
  CLI sets Recharts back to 3.8.0.
- `.npmrc`: exact versions only, and a peer or Node version conflict stops the
  install.
- `package.json` `allowScripts`: esbuild's install script is not allowed to run.
  Nothing here needs it.
- `biome.json`: ten rules are off for `src/components/ui` only, because shadcn's
  own code breaks them. The generated client is not linted.
