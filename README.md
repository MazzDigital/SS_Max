# SS_Max — Phase 2 feasibility prototype (P2.2)
December 22, 2026. NOT a production application. No real financial workbook should be tested yet.

## Try on Mac (local-only)
1. Unzip this package into a new folder. Open Terminal in that folder.
2. If Python 3 is already installed, run `python3 serve.py`.
3. Open `http://127.0.0.1:8767/` in a compatible modern browser.
4. Click Sample, select Budget C2, type 300 directly, press Return, then inspect D4 (= 1700). Double-click C2 to edit the existing value; Escape cancels. The formula bar remains available. Save locally, close/reopen the page, Export XLSX. Open exported *test* file in Mac Excel and compare. Do not overwrite any original.
5. Test Cmd+arrows and Shift+arrows with an external keyboard, and rectangular native copy/paste on the grid (values only, paste limit 400 cells). Cmd+S triggers Save locally. Direct cell typing, double-click/double-tap and F2 open the new cell editor. Return/Tab commits and moves; Escape cancels. These additions require device testing.
6. Click Blank for an independent blank fixture or Open XLSX to choose the included synthetic Stress.xlsx. Use the page controls or direct address to view different rows/columns. Only one active workspace persists in this prototype. Export an independent file before replacing it.
7. Stop the local HTTP server using Ctrl+C in Terminal.

The included launcher serves JavaScript with an explicit MIME type on port 8767, avoiding the prior server issue and the old service-worker cache. No server install, GitHub upload or internet is required for the Mac localhost test once Python and browser are installed. Do not expose the local server to the network. The iPad cannot directly use the Mac's localhost address, and a ZIP is not an installed iPad app. To try a home-screen PWA on iPad, use an owner-approved HTTPS static origin, then verify cache, airplane-mode reopen, local save and Files export. No site has been published. Cached assets and device storage may be evicted. P2.1 cached operation was reported successful on Mac; P2.2 and iPad behavior remain unverified.

## Status and limits
- Native JavaScript ZIP/OOXML adapter experiment (no spreadsheet runtime or dependency selected for production yet). Uses browser DecompressionStream('deflate-raw') for compressed XLSX; actual Safari/iPadOS support not yet verified.
- Basic arithmetic, parentheses, SUM and AVERAGE, same-sheet A1/range references. Error/cycle indicators. Original XML part bytes are preserved for untouched sheets and styles; edited worksheet XML is reserialized, supported formula caches updated, calculation chain removed if present, workbook requests Excel recalculation.
- Sheet tabs, paginated grid, raw cell values, direct in-cell and formula-bar editing, Cmd arrows/shift selection and values clipboard handlers; date/currency styling is not rendered in full. Original supported styles/row/column dimensions are preserved on export in tested fixtures; *not* full Excel editing. No worksheet transfer, add/delete rows or sheets, full formatting editor, interactive pivots, consolidation or autocomplete yet.
- Always-visible manual local Save, Command+S, autosave and one active IndexedDB snapshot (original bytes + patch list). P2.1 manual Save and refresh recovery passed on the owner’s MacBook as reported by Bill; P2.2 regression testing and actual iPad transaction/recovery behavior remain pending. Export initiates download, does not prove it was saved to Files.
- ZIP entries are bounded (64 MiB total, 32 MiB/entry, <=1000 entries), CRC checked, named parts allowlisted; DTD/entity rejected. External links, native pivot objects, macros, unqualified components, shared/array formulas, merged/conditional/validated or protected worksheets trigger preview-only or rejection. This is a conservative compatibility guard, not a comprehensive security audit.
- Browser has no API to upload workbooks; local server only serves static assets. No cloud-data integration or analytics. Not yet independently network-audited. Source uses SAX 1.6.1 included locally; see vendor/SAX-LICENSE.md. Browser ZIP APIs are native. P2.2 is an evaluation spike, not a change to D02's approved stack selection process.

## Reproduce automated checks (development environment only)
Node 24+, Python 3 with openpyxl installed.
```
node tests/engine-test.mjs
python3 tests/verify_export.py
node tests/negative-test.mjs
```
The included fixture generator `python3 tests/fixtures.py` regenerates all three synthetic fixtures. The optional reference arguments to engine-test.mjs are for a locally provided original sanitized template and a separately prepared clean derivative only; the reference workbook and any derivative are intentionally NOT included. Verification code and logs contain no workbook values beyond fictitious test fixtures and the 42 test edit. Remove newly produced roundtrip files after testing.

## What remains
P2.1 Mac Excel sample export opened and recalculated successfully as reported by Bill; full Mac Excel workbook fidelity, P2.2 browser regression, failure injection, iPad Safari/Home Screen installation, offline reboot, export through Files and real keyboard; licensing/security review, physical device performance and remaining D03 cases. Use only synthetic workbooks until these gates pass. Formal release remains subject to owner approval.
