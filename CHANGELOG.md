# Changelog

All notable changes to BB_EXCEL (Sri Laxmi Gayatri Traders Invoice ERP) are listed here.

## [1.7.0] - 2026-12-06

### Added
- **Customers and products are saved from Create Invoice.** Type a new shop name and its details (phone, email, GSTIN, address, state, notes), or a new product with its details (code/SKU, category, unit, GST rate, HSN/SAC, description); they are saved to Customers and Products together with the invoice, in one transaction, so nothing is saved if the invoice is not. Existing customers and products are used as they are and never changed. New product codes are generated (ITM-0001, …) when left empty.
- **Duplicate protection.** Customers with the same name (ignoring case and punctuation), phone, GSTIN or email, and products with the same name or code, are pointed out while typing and again when saving, with a clear choice: use the existing one or create a separate one.
- **Simpler start.** The first invoice completes the dashboard's "first customer" and "first product" steps. An administrator whose company details are missing is asked for them once before saving an invoice ("Not now" saves the invoice anyway); they are stored in Settings → Business.
- Products: GST rate and HSN/SAC can be edited on the Products page. Customers: GSTIN, state, address and notes are shown in customer details.

### Changed
- The server refuses invoice lines with a quantity of 0 or less or a negative price.
- Editing a product on the Products page keeps its GST rate (it used to reset it to 0).
- Invoice GST and totals are calculated exactly as before; a product's GST rate and HSN/SAC are stored with the product.

### Fixed (release audit)
- `BB_EXCEL.exe` and `BB_EXCEL-cli.exe` now carry a Windows version resource (File properties → Details shows the version), generated from the same version number as Settings → About.
- The Windows build no longer lists two Python modules that do not exist (`app.schemas.payment`, `app.schemas.reports`), which made every build log import errors; `app.schemas.suggestion` is now listed.
- `scripts/test_packaged_release.py` and `scripts/test_erp_integration.py` can test an instance on any address (`BB_EXL_BASE_URL`); the last packaged-release check no longer always contacted port 8000, and the integration script finds the administrator password again (it fell back to an old default and failed to sign in).
- Releases are now created as drafts by the Windows release workflow and published after their files have been downloaded and tested.

### Upgrading
- Two columns (`customers.notes`, `products.hsn_code`) are added to existing SQLite and PostgreSQL databases at start-up; no existing row is changed. An Alembic revision with the same columns is included.

## [1.6.0] - 2026-12-06

### Added
- **Customisable Create Invoice form.** The Create Invoice page has a new **Customise form** button (staff and administrators). In Customise form mode each block gets a toolbar to move, edit, hide/show, duplicate or delete it, and a block library adds new blocks: Payment details, Delivery/shipping details, Discount details, Terms/remarks, Notes and reference, Custom fields, Divider/spacer and Information/text, alongside the built-in Customer, Suggested products, Add products, Products on this invoice, Extra charges, Invoice type and Invoice summary blocks. Each block's title, description and width can be changed, the side column can be narrow, standard or wide, and built-in blocks let you choose which of their fields to show (for example area, invoice date, SKU or the GST row). The page below is a live preview: nothing is saved until **Save changes**; **Cancel**, **Reset**, deleting a block and saving a business default all ask first. With Customise form off, the page is as simple as before, with no edit controls.
- **Drag-and-drop blocks.** Drag a block by its bar to a new place or into the other column; a line shows where it will land. Move-up, move-down and switch-column buttons do the same from the keyboard.
- **Custom invoice fields.** Add your own fields (short text, long text, number, date, dropdown, checkbox), each with label, placeholder, help text, required or optional, default value, dropdown options, visible or hidden, full/half/third width, and whether it prints on the invoice PDF. Common fields (PO number, delivery date, vehicle number, salesperson, transport name, e-way bill number, customer reference, internal remarks) are one click away. Values are checked as you type and again by the server, saved with the invoice, shown when it is reopened or viewed on the Invoices page, added to the invoice Excel export ("Additional details" column) and printed on the PDF in an "Additional details" box when there is something to print.
- **Saved user layouts.** Each user's layout is saved to their account. Administrators can **Save as business default** for everyone who has not customised their own form, and remove it again. **Reset** goes back to the business default or the original layout. Existing users keep the current page until they customise it.

### Safety protections
- **Customer details, products, quantities, prices, GST calculation and totals cannot be removed.** The Customer, Add products, Products on this invoice and Invoice summary blocks can be moved, renamed, resized or collapsed, never deleted; the server refuses any layout without them. A collapsed one shows as a bar that opens on demand, opens by itself when it holds an error, and comes with a warning and a one-click **Restore default layout**.
- **The Create invoice / Save changes buttons sit outside every configurable block**, so no layout can take away the ability to create a valid invoice.
- **Totals and GST are calculated exactly as before.** Custom fields never change prices, quantities, GST or the grand total; the Discount details block is for reference only.
- **No code in layouts.** Layouts only contain blocks from a fixed list; any HTML or script is never run. All text is length-capped, cleaned of control characters, shown as plain text and HTML-escaped on the PDF.
- **Existing invoices are preserved.** Editing an invoice only changes the custom fields the form shows: values of hidden fields, or of fields from another user's layout, are kept and shown read-only. Invoices without custom values print exactly as before.

### Upgrading
- Two new tables (`invoice_form_layouts`, `invoice_custom_field_values`) are added at start-up; no existing table or invoice is changed. An Alembic revision with the same tables is included. A full business data reset also clears saved form layouts; a normal reset keeps them.

## [1.5.1] - 2026-12-06

### Fixed
- **Upgrading while BB Excel was running failed** with "DeleteFile failed; code 5. Access is denied." on `BB_EXCEL.exe`. BB Excel keeps a background server running after its window closes, and that server kept the program files locked. The installer and uninstaller now stop BB Excel first: they ask the installed version to stop (`BB_EXCEL-cli.exe --stop`), then end any `BB_EXCEL` process still running from the install folder. Copies running from other folders are not touched. Business data in `%LOCALAPPDATA%\BB_EXL` is not affected.

## [1.5.0] - 2026-12-06

### Fixed
- **A new installation opened with sample business data** (customers such as "vinayaka sanitory", 34 catalog products, 7 invoices, and made-up company details: GSTIN, bank account, IFSC, phone). The data was not in a bundled database: every start-up ran `seed_initial_database`, which inserted the sample customers, products and invoices whenever the customers table was empty, and the business settings table had the sample company details as column defaults. Now:
  - first start-up creates only the tables, a business settings record with **blank** company details, and the administrator account. No customers, products, invoices or payments;
  - the sample data lives in `backend/tests/demo_data.py` for the automated tests only, and is never packaged;
  - deleting every customer no longer brings the sample customers back on the next start-up (the old seed refilled an empty customers table);
  - the sign-in page no longer shows a made-up revenue figure and invoice ("sri laxmi", INV-20260914-150742-001).
- `.env.example` no longer carries a default administrator password.
- The desktop launcher now checks the same port the backend listens on (`PORT`, then `BACKEND_PORT`, default 8000). Before, a `PORT` setting moved the backend but the launcher kept waiting on port 8000.

### Added
- **Getting started** checklist on the dashboard of a new installation: enter company details, add the first customer, add the first product. It disappears once all three are done.
- **Settings → Database → Reset business data** (administrators only). Permanently deletes customers, products, invoices, payments, reports, imported data and suggestion history after you type `RESET`. A backup is saved to `%LOCALAPPDATA%\BB_EXL\backups` first; if the backup fails, nothing is deleted. The administrator account and company details are kept; *Full reset* also clears the company details and other user accounts. It never runs automatically.
- New installation vs. existing data is decided from where the data lives (`%LOCALAPPDATA%\BB_EXL\.env`, `data\bb_exl.db`, a PostgreSQL data folder or learning database from older releases, and `.env` files of earlier release folders), not from the install folder. The launcher records the result once in `%LOCALAPPDATA%\BB_EXL\runtime\first_run.json`. If only an older release's PostgreSQL data exists and its configuration file is missing, BB_EXL stays on PostgreSQL instead of opening a new empty database. If the configuration file is recreated for existing data, the launcher no longer shows a new password that would not work.
- The Windows build and the ZIP packaging fail if the release contains any database file, `.env` file, backup, user-data folder, test code, the demo dataset, or any of the sample records (checked in files and in the Python modules compiled into `BB_EXCEL.exe`). `scripts\test_erp_integration.py`, which creates test records in the running app, is no longer shipped.

### Upgrading
- Upgrades and reinstalls keep every existing record: start-up only adds missing tables and accounts and never changes or deletes data. Installations that already contain the old sample records keep them, because they cannot be told apart safely from records you have edited. To remove them, use **Settings → Database → Reset business data**.

## [1.4.0] - 2026-12-06

### Fixed
- **After upgrading, the app window kept showing the old interface** (permanent sidebar, Voice AI button, "PostgreSQL active") even though the new version was installed and running. The server sent the start page without a `Cache-Control` header, so the BB_EXL window's Edge profile kept a copy and reused it for days without asking the server, along with the old script bundle. Now:
  - the start page and every app route are sent with `Cache-Control: no-cache`, and hashed `/assets/*` files are cached permanently because their names change with every build;
  - the launcher opens the window at `/?v=<version>`, so each release starts from a page no older version can have cached;
  - after an upgrade, the launcher clears the window's HTTP, code and GPU caches once. Sign-in, the theme choice and business data are kept;
  - a backend left running by an older version is stopped and replaced instead of being reused;
  - an interface that finds a newer server version reloads itself once;
  - the installer removes the previous version's `frontend\dist` and `_internal` folders before copying new files, so old bundles can no longer linger.

### Added
- **Settings → About** shows the app version, Git commit, build date and time, whether it is a release build, and the server's version, with a warning if they differ. The navigation drawer and the sign-in page show the version and commit, for example `v1.4.0 · 1a2b3c4`. These values are built into the interface itself, so an outdated cached interface cannot show the new version.
- The Windows build stops if the release version does not match `backend/app/version.py` and `frontend/package.json`, so the version in the app always matches the Git tag.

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
