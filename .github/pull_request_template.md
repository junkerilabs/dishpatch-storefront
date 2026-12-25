## Summary

<!-- What changes for a guest, an owner or a developer, and why. One short paragraph. -->

Jira: DS-

## How it was tested

<!-- What was run, what failed, and anything checked by hand. -->

- [ ] `npm run check` passes locally
- [ ] `npm run check:browser` passes locally
- [ ] Unit or browser tests cover the new or changed behaviour

## Screenshots beside the boards

<!-- Storefront: Himal, Corner and Table at 1280 px and 390 px.
     Admin: each changed screen, and at 390 px where a phone board exists.
     Write "No visible change" if there is none. -->

## Checks

- [ ] Keyboard use works and the page meets WCAG 2.2 AA
- [ ] Money comes from the server and is only formatted
- [ ] No token in `localStorage`, `sessionStorage` or a readable cookie
- [ ] Nothing from the boards (names, numbers, photos) ships as real data
- [ ] No endpoint is invented; a missing one is mocked behind one function and listed below
- [ ] No type or lint rule is switched off

## New packages

<!-- "None", or each package with its version, where its current stable release was checked, and why it is needed. -->

## Not checked

<!-- What could not be verified, and why. -->
