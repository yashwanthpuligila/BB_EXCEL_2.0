# Changelog

All notable changes to BB_EXCEL (Sri Laxmi Gayatri Traders Invoice ERP) are listed here.

## [1.3.0] - 2026-12-06

A fresh Windows release that packages the redesigned interface from 1.2.0: hamburger navigation drawer instead of the permanent sidebar, Light/Dark/System themes, smart product suggestions from each customer's invoice history, and the complete removal of the Voice AI assistant.

### Added
- The app version is shown at the bottom of the navigation drawer and returned by `GET /api/health`, and the desktop launcher prints it in its banner.

### Fixed
- Installs upgraded from 1.0.0 reported version 1.0.0 because their `%LOCALAPPDATA%\BB_EXL\.env` held `VERSION="1.0.0"`. The version now always comes from the running build (`backend/app/version.py`); a `VERSION` line left in `.env` is ignored, and new configuration files no longer write one.

## [1.2.0] - 2026-12-06

### Added
- **Suggested for this customer** on the create/edit invoice screen: products the selected customer buys often, ranked from their own invoice history, with short explanations ("Purchased 8 times", "Last purchased 14 days ago", "Usually orders 12 pcs"). One click adds the product with the suggested quantity; nothing is added or saved without a click. New customers see an empty state. Cancelled and draft invoices, archived products and lines typed without a catalog product are ignored. Served by `GET /api/customers/{id}/suggestions` from the local database only (see `docs/PRODUCT_SUGGESTIONS.md`).
- Light, Dark and System colour themes, with Dark as the default for new users and the choice saved on the PC. Every screen, dialog, table, form, chart, tooltip and toast follows the theme; printing stays light and ink-friendly.

### Changed
- The permanent left sidebar is replaced by a menu button in the header that opens a navigation drawer on desktop, tablet and phone. The drawer keeps keyboard focus inside while open, closes on Escape, an outside click, its close button or choosing a page, and returns focus to the menu button. It also holds the theme switcher, the database status, the invoice export and Logout.
- Colours are now design tokens (CSS variables used through Tailwind) instead of hard-coded hex values.

### Removed
- The Voice AI assistant: the floating voice button and panel, microphone recording and speech playback, the `/api/voice` endpoints, the Groq and Anthropic integrations, their settings (`LLM_PROVIDER`, `ANTHROPIC_*`, `GROQ_*`, `VOICE_AGENT_ENABLED`, `VOICE_DEFAULT_LANGUAGE`) and the `groq` and `anthropic` Python dependencies. Leftover voice settings in an existing `.env` file are ignored and can be deleted. Business data is unchanged.

## [1.1.0] - 2026-12-05

### Improved user experience and interface consistency
- One consistent look across every screen: shared buttons, inputs, cards, tables, dialogs and page headers, with clear hover, focus, disabled and loading states.
- Loading, empty and error states (with **Try again**) on the dashboard, invoices, customers, products and settings, instead of blank areas or placeholder numbers.
- **Create / edit invoice**: numbered sections (customer, add products, lines on the invoice), keyboard-friendly customer and product pickers (arrow keys + Enter), Enter adds a line, `Ctrl+S` saves, inline validation that points at the field to fix, a live summary with GST shown explicitly, and a warning before leaving with unsaved changes.
- **Invoices**: paging (the list used to stop at the first 50), a status filter, a working “Last month” filter, debounced search, a balance column, readable status badges, and the header search now actually filters the list.
- **Dashboard**: figures and charts come only from your data (no sample numbers while loading), the time period now applies to revenue and the chart, the repeat-customer gauge reflects the real rate, and “Customize” really shows or hides sections and remembers the choice.
- **Settings**: business profile gains GSTIN, email, city and invoice-prefix fields, warns about unsaved changes, and is read-only for non-admins; the Users tab is shown to administrators only; the Database tab shows the real engine and record counts.
- Responsive layout: the sidebar becomes a slide-over menu on small screens, and the login page adapts to phones.
- Accessibility: visible keyboard focus everywhere, a “Skip to main content” link, labelled form fields and icon buttons, accessible dialogs (focus kept inside, Escape closes, focus returns), screen-reader announcements for totals and results, stronger text contrast, and reduced motion when the system asks for it.

### Improved Google Sign-In reliability and feedback
- Google's script is loaded only when a valid client ID is configured; otherwise the login page explains that Google Sign-In isn't set up (with admin setup help) instead of showing a broken button.
- The sign-in button shows progress and can't be submitted twice.
- Clear messages for a cancelled sign-in or blocked pop-up, expired tokens (with a hint about the PC clock), Google being unreachable, a malformed client ID, an unconfigured server, and uninvited accounts.
- Server-side verification is unchanged in strength (signature, expiry, issuer, exact audience) and now tolerates a few seconds of clock drift.
- Accounts link only by a Google-verified email or the stable Google account ID; an account already linked to a different Google identity is refused; expired invitations are rejected; inviting the same email again renews the invitation instead of failing.
- Email and password sign-in no longer comes pre-filled with the default admin password.
- `VITE_GOOGLE_CLIENT_ID` is no longer needed; `GOOGLE_CLIENT_ID` in `%LOCALAPPDATA%\BB_EXL\.env` is read at runtime.

### Invoices, data safety and desktop packaging
- The Windows desktop build stores data in a local SQLite database by default (`%LOCALAPPDATA%\BB_EXL\data\bb_exl.db`); PostgreSQL is still used when configured.
- BB_EXL refuses to start, with a clear message, if a configured PostgreSQL server is not running, instead of silently opening an empty database. Older configurations without `DATABASE_URL` keep using PostgreSQL.
- New installs get a random administrator password, shown once on first launch and saved in the `.env` file.
- Deleting an issued invoice now cancels it and keeps it on record with its audit history; drafts can still be deleted; invoices with payments can't be removed.
- Only staff and administrators can confirm changes made through the voice assistant.
- The Database settings page works with SQLite.
- Backend tests run against a throwaway database and never touch real data.
- The release build installs frontend dependencies before building.

## [1.0.0]
- First Windows installer release.
