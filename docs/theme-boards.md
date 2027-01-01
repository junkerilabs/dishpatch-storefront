# The storefront against its theme boards (DS-83)

What each guest page looks like beside its board, theme by theme: what
matches, what was changed to match, and what still differs and why. The
boards are the design template; their source is `themes.mjs` (each theme's
values) and `gen.mjs` (every section and page).

Left to other work, and not looked at here: the `/cart` page, the menu page
layouts, sign-in and register, and the Tiffin, Dum and Chowk themes.

## How the pages were compared

Each page was opened in the theme's demo restaurant at 1280 px and 390 px and
saved beside its board. A board's value was read from `gen.mjs` or
`themes.mjs`, never measured from a picture.

Not a difference: dishes, prices, photos, names and hours (boards carry
sample content), the 960 px tablet break, and sections a restaurant has
switched off.

## Smoke: the difference list

Written before any fix. "Shared" means the cause is in the section library
and repeats in other themes; "Smoke" means it is the theme's own.

| Page                                                            | What differs                                                              | Board                                                                                              | App                                                            | Cause                                                                                             |
| --------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Every page                                                      | Header on the home page                                                   | Logo in white on the photo, links and buttons in a card-coloured pill at the right (`nav: 'pill'`) | The floating bar                                               | Smoke and Marquee: the app had no pill header                                                     |
| Every page                                                      | Header on inner pages                                                     | Classic bar with a hairline under it                                                               | The floating bar                                               | Follows from the row above: the pill is the classic bar off the photo                             |
| Every page                                                      | "Order online" in the header                                              | Home page only (`o.inner` leaves it out)                                                           | Every page                                                     | Shared                                                                                            |
| Home, contact, reservation on a phone                           | "Start order" bar fixed to the foot of the screen                         | Present (`footer()`, `.mob`)                                                                       | Missing                                                        | Shared                                                                                            |
| Footers                                                         | Legal links, social links and the Simple footer's links                   | Underlined                                                                                         | Not underlined: the app's reset removes a link's underline     | Shared                                                                                            |
| Home                                                            | Top of the page                                                           | Small line above the headline, "Order pickup" and "Order delivery", a catering link                | Headline, text and the buttons the location offers             | Content and the location's settings, not the theme                                                |
| Home                                                            | Find us                                                                   | One location opened with a map beside it, the others as rows                                       | A card for each location, no map                               | Shared. The map needs a maps key; left as it is                                                   |
| Home                                                            | Footer                                                                    | Tagline at the left of the columns; "Order", "Visit", "Company" columns                            | "Explore", "Hours", "Visit" columns, no tagline                | Shared. The app has no tagline, catering, gift cards, careers or press to link to                 |
| Order tracking, cancelled order                                 | Footer                                                                    | The legal line alone                                                                               | The whole site footer                                          | Shared                                                                                            |
| Order tracking, cancelled order                                 | Line above the headline                                                   | Small capitals in the main colour (`.eb`)                                                          | Plain quiet text                                               | Shared                                                                                            |
| Order tracking, cancelled order                                 | Headline                                                                  | The status word in the main colour                                                                 | One colour                                                     | Shared                                                                                            |
| Order tracking, cancelled order                                 | Panel headings ("Order progress", "Order #…", "Something not right?")     | 20 px, bold, body font                                                                             | The theme's display font                                       | Shared                                                                                            |
| Order tracking                                                  | Steps                                                                     | Done and current steps bold; 30 px dots; a 4 px line                                               | Done steps regular weight; smaller dots; a thin line           | Shared                                                                                            |
| Order tracking                                                  | Order lines                                                               | A small photo beside each dish                                                                     | No photo                                                       | Shared                                                                                            |
| Order tracking                                                  | "Where to collect" panel, the pickup number card, "Keep this order handy" | Present                                                                                            | Missing                                                        | Shared. Partly features the backend does not give (a pickup number card is drawn only when ready) |
| Order history                                                   | Order in progress                                                         | Steps across the card with dots, a line and times                                                  | A row of small dots with words                                 | Shared                                                                                            |
| Order history, account                                          | Width of the side column                                                  | 264 px, then a gap of `clamp(24px,3.6cqi,48px)`                                                    | Narrower page with wider margins                               | Shared                                                                                            |
| Order history, account                                          | Footer                                                                    | None drawn                                                                                         | The site footer                                                | Kept: a page needs its legal links                                                                |
| Account                                                         | Panels                                                                    | Rewards, saved cards, "Your data"                                                                  | Change email, change password; no data download                | Features, not the theme                                                                           |
| Contact                                                         | Page heading                                                              | 12 px under the small line, 14 px above the text, text at 19 px                                    | Tighter, text at 17 px                                         | Shared                                                                                            |
| Contact                                                         | Right-hand column                                                         | Four rows with round icons (call, address, hours, catering) and a map                              | A card for each location                                       | Shared                                                                                            |
| Reservation                                                     | Page heading                                                              | As contact                                                                                         | As contact                                                     | Shared                                                                                            |
| Reservation                                                     | Right-hand column                                                         | A photo, then rows with round icons                                                                | Rows only                                                      | Shared; the photo is the location's own when it has one                                           |
| Reservation                                                     | Confirm button                                                            | Full width, with the party, day and time at its right                                              | Short button, the summary beside it                            | Shared                                                                                            |
| Checkout                                                        | Whole page                                                                | Matches at 1280 px and 390 px apart from features (wallets, saved addresses, texts)                |                                                                |                                                                                                   |
| Declined card                                                   | Whole page                                                                | The three steps folded, the card form open with the error on its field, the order beside it        | A short "ready to pay" page with the error and the card form   | Shared. Built this way for the two-step card payment (DS-98)                                      |
| Dish options                                                    | Add button                                                                | The price at its right                                                                             | No price until the required choices are made                   | Shared                                                                                            |
| Order details pop-up, location picker, pop-ups, forgot password |                                                                           | Match apart from sample content                                                                    |                                                                |                                                                                                   |

## What was changed

See each pull request named DS-83 for the pictures beside the boards.

1. **The page frame** (this file's first pull request): the pill header for
   Smoke and Marquee, the centred Simple footer for Table, Kaito and Olea,
   "Order online" on the home page only, the phone's "Start order" bar, the
   legal-only footer on order pages, and the footer underlines.
2. **Order tracking and the cancelled order.** The small line above the
   headline, the status word in the main colour, plain bold panel headings,
   the board's steps (30 px marks, a 4 px line, bold done steps), the pickup
   number card when the order is ready, "Where to collect" or "Delivery
   details", "Keep this order handy" for a guest, and the footer by state:
   the site's footer on a live order, the legal line alone once cancelled.
   Still different: no photo beside an order line (an order carries none), no
   map or arrival time (the backend has none), "Back to the menu" and "Print
   receipt" where the board has "Order again" and "View receipt".

3. **Order history and the account pages.** The side column is the board's
   (264 px, 46 px rows, a quiet Sign out) and folds into a row of pills on a
   phone. The order in progress has the board's steps across the card, with
   times. Past orders, panels and headings take the board's sizes and gaps.
   Still different: "Track this order" where the board has "Get directions"
   and "Call us"; no points under the name; the account's panels are the
   app's own (no data download; saved cards without "+ Add a card" and
   "Default", a card is saved at checkout); the site footer stays.

4. **Contact and reservation.** One page heading for both, with the board's
   gaps and a 19 px sentence; the form card and the gaps beside it at the
   board's sizes; the right-hand column as rows with round icons; the
   reservation's Confirm button full width with the booking in words at its
   right. Still different: no map (it needs a maps key); no catering row;
   each location has its own rows where the board draws one location; no
   "We hold your table for 15 minutes", which is a promise the app cannot
   make for a restaurant; no "Occasion" field (the backend has none).

5. **Details found theme by theme.** The dish options pop-up drew its photo
   over the dish's name, price and description. The pop-ups have the board's
   round close button. What is typed in a form is regular weight. A longer
   text box takes half the panel's corner; it was a pill in the themes with
   round buttons. The contact form's fields are in the board's order, open
   times fill their row, the checkout title has the board's one size
   (`clamp(30px,3.8cqi,48px)`), and a header link stays on one line.

## Theme by theme

Compared on Dec 28 at 1280 px, each page beside its board: home, contact,
reservation, tracking, order history, account, checkout and dish options, in
Marquee, Stack, Smoke, Forno, Comal, Saigon, Kaito, Tamarind, Lantern, Pantry,
Bakehouse, Sprout, Detour and Olea. Sprout and Detour have no reservation
board. No theme differs on its own: what is left is shared, and listed above
or here.

- Home: the sections and their order are the restaurant's own design. The
  test restaurant has no rewards panel, "Featuring" row or catering block.
- Header and footer: the restaurant's name is in one colour. The boards colour
  part of a sample name.
- Footer with an order band: a plain title and one "View the menu" button. The
  board's words are sample content.
- Forms: no sample text inside the fields. The labels do that work.

Himal, Corner and Table were compared the same way on Dec 29, and so were the
three themes added that day:

- **Tiffin** and **Chowk** have no reservation board. Their page is the shared
  one in the theme's own colours, fonts and corners. Dum's has a board.
- **Chowk's patterns** (the bands above the header, the strip and the footer,
  the two mandalas behind the top, the lotus behind the offer, the story and
  the reviews) are the board's own drawings, in `public/theme-art/chowk`. A
  theme names them in `decor.art`, and any theme can have its own.
- What still differs is shared with the other themes and listed above: one
  colour for the restaurant's name, no stressed words in a headline, no small
  line above it, no maps, and "View the menu" where the board has two buttons
  and the restaurant takes one kind of order. Tiffin's "Ready in 5 minutes"
  sticker is a sample of the board's, with no field for it.

On Dec 29 every page was opened in all 20 themes at 360, 390, 768, 1280 and
1920 px, with an order paid by card in each, and the phone pages were looked at
beside the boards at 390 px. What that found is fixed: controls past the edge
of their card at 360 px, location cards drawn as a pill, titles of pop-ups in a
lighter weight than the board's, and a long dish name cut on a tile with no
photo. One difference stays on purpose:

- Dish options at 390 px: the boards let "Add to order" run past the sheet. The
  button goes under the quantity when the two do not fit side by side.

## Each theme's own values

Every colour, font, size, radius, button shape and layout choice in
`themes.mjs` was compared by script with `src/storefront/theme/data/`, for the
first 17 themes, and read from the boards for Tiffin, Dum and Chowk. They are
the same, with two exceptions, both made on purpose for
contrast. The boards are the ones to correct:

| Theme     | Value               | Board     | App       | Why                                                               |
| --------- | ------------------- | --------- | --------- | ----------------------------------------------------------------- |
| Bakehouse | Quiet text, light   | `#7A5D4E` | `#775A4B` | The board's falls just short of readable where a photo is missing |
| Tamarind  | Second colour, dark | `#D7422B` | `#CA3E28` | The board's leaves badge text at 4.1 to 1                         |

So what differs between a page and its board comes from the shared sections,
not from a theme: one fix reaches all 20.
