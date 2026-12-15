# Changelog

Every released version of this template, newest first. Pull a release into
your store with `pnpm sync`; see the README's "Updating your storefront".

## v1.1.0

- Quickstart no longer asks for brand colors. The store starts on the
  shipped palette and the README's Customizing your brand section shows
  how to change it in app/brand.config.ts.
- UI polish across auth pages, dialogs and checkout: consistent card
  header rhythm, mobile dialog gutters restored, checkout heading
  line-height fixed.
- The North hosted card form sizes itself from the height North reports,
  so no configuration can clip the postal-code input, and two mounted
  forms no longer take each other's size.
- The account menu shows as the selected nav entry on the profile page.

## v1.0.1

- Add this changelog.

## v1.0.0

- First release: full storefront (catalog, product pages, cart, checkout,
  orders, accounts), `pnpm quickstart` guided setup, `pnpm sync` updates,
  one-file branding in `app/brand.config.ts`.
