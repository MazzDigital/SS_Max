# SS_Max — Phase 2 feasibility prototype (P2.7)
December 23, 2026. NOT a production app. Use synthetic or independent private test copies only.

## Mac local testing
1. Unzip in a new folder. Stop the old server (Control+C). In Terminal type `cd ` and drag the new unzipped folder into Terminal, then Return.
2. Run `python3 serve.py`. Open http://127.0.0.1:8775/ in Safari.
3. Click Sample. Retest the steps in TEST_RECORD.md. Save locally and Export XLSX. Open exported test files in Excel; do not overwrite originals.

## GitHub Pages update (iPad retest)
Use existing MazzDigital/SS_Max repository. Upload the extracted P2.7 root files to the same root; replace existing filenames and retain grid-view.js (required). Commit all changed files together; wait for green deployment check. No real workbook or private document is included or should be uploaded. No new repository required.
Before updating any device, export a separate synthetic backup. Keep internet available. Close all SS_Max windows/tabs after loading online so the previous service worker can finish switching; relaunch from Home Screen and check the visible P2.7 version and cache status. If an older version persists, reopen online again and report status. Do not delete app or clear site data. Old cache is retained for rollback; workbook IndexedDB key and schema have not changed. Use the same site address and scope.
Retest with Wi-Fi off, including full reboot and export. System files may be cached/evicted; keep independent exported copies.

## Clipboard and editing
Click a cell then type, double-click/double-tap or F2. Return/Tab should commit; Escape or Command+period cancels. Apply & next and Cancel edit buttons are explicit alternatives. Keyboard capture differs by device; retest.
Select a range by Shift+arrow or Shift+click; click column letters (Shift to extend) or Control+Space where supported. Whole columns cover the current prototype extent. Use Cmd+C/V or Copy values/Paste values. If iPad clipboard shortcuts do not work directly, use the text panel; this is a diagnostic fallback, not a waiver of the required shortcuts. Values only, at most 30,000 cells and 2 million characters, destination must fit. Full formulas/styles clipboard, worksheet transfer, new/delete rows/sheets and other formal workbook functionality await Phase 3.
Export XLSX offers Save to Files / Share when browser supports sharing a file, or Download .xlsx. The system controls available destinations; choose Save to Files, possibly under More. Verify the file exists. Neither export action overwrites the input workbook or proves successful external synchronization.
Only one active workspace is persisted in the prototype. Basic arithmetic, SUM/AVERAGE, same-sheet references; imported supported XML styles retained, incomplete rendering. Unsupported workbook objects/links guarded; not a comprehensive security audit. No remote workbook processing; no pivots, consolidation or autocomplete implemented yet.

## Automated checks
Node 24+, Python 3 + openpyxl:
```
node tests/clipboard-test.mjs
node tests/engine-test.mjs
node tests/negative-test.mjs
node tests/export-ui-test.mjs
python3 tests/verify_export.py
```
Remove generated roundtrip.xlsx after testing. The included Stress.xlsx is synthetic (10 tabs, 15,000 transaction rows total). Browser and actual target-device testing remain separate. See TEST_RECORD.md and test results. D01-D04 locked; P2.3 is a feasibility spike, not production qualification.

## Earlier P2.3a UI correction
P2.3a retains the P2.3 workbook and clipboard engine unchanged. Export choices appear immediately in the sticky header; the Export XLSX button is highlighted while open, and status text reports initiation, cancellation or failure. Clipboard fallback panel now appears above the grid; Copy/Paste buttons indicate an open panel. See TEST_RECORD.md for owner-reported Mac results. This is a narrow UI retest before GitHub update.

## P2.3b export correction
The export menu now has an editable file name (default timestamped, .xlsx suffix added or normalized). Both download and share use that name. Web Share receives one File and no separate title/text. iPadOS controls the destination sheet and may rename conflicting files. Verify the named file exists; a share return does not prove a file was saved. Retest on Mac first and on the iPad after GitHub deployment. No change to workbook or clipboard engine or IndexedDB schema.

## P2.4 — Workbook compatibility diagnostic
This narrow feasibility update renders common Excel dates, time, numeric, currency and percent formats using imported style IDs. Formula bar and clipboard keep raw values; date entry remains raw or text until typed-date editing is implemented. Unsupported/custom number formats may display raw values; not full Excel formatting fidelity. Compatibility warnings report individual features by sheet number and relationship type (no relationship targets). External or unsupported objects still block editing/export; no automatic cleanup. Opens files only locally. Open the private duplicate on the iPad and report feature labels only, not contents. Do not upload the workbook to GitHub or ChatGPT. The existing cell styles, layout, conditional formatting, validation and merged areas still await fuller rendering/editor support. P2.4 remains feasibility, not release.

## P2.4a — Offline cache recovery
December 23, 2026. After an iPadOS update, the installed Home Screen app showed Offline Asset Unavailable while Safari could open P2.4. This release changes only app startup status and static app caching. Missing known assets are downloaded and recached when online; SHA-256 checks prevent mixing assets from different releases. All 13 files must be available for a verified readiness report. The old worker may not switch immediately: keep Wi-Fi on, allow deployment to finish, launch the existing Home Screen icon, allow time for the new worker to install, close all SS_Max windows, then reopen. Do not uninstall or clear website data. If it remains stuck, report the error rather than deleting anything. If files were evicted and there is no internet, recovery cannot be guaranteed; keep separate XLSX backups. No changes to database identity/schema, workbook engine, styles, or clipboard.

## P2.5 — Local editable-copy compatibility
Open a private duplicate on the iPad. When obsolete workbook links or names block editing, tap Prepare editable copy and confirm. The tool scans formulas, defined names and validation expressions for potential dependencies; if an unsafe dependency or other remaining blocker is found, it refuses the copy and explains why. Otherwise it removes stale external workbook metadata and unused broken names from a new local workspace named -SSMax-Copy.xlsx. Original is not overwritten. The new copy can be exported under a separate name. External hyperlinks remain inert in SS_Max and are preserved in XLSX. Merged, validated and hyperlinked cell ranges are preserved and locked against editing/paste/deletion; ordinary cells can be edited. Full merged/validation UI and rule enforcement still pending. Other blockers (protected sheets, conditional formatting, unknown package parts, unsupported formulas) remain. P2.5 also attempts offline readiness verification via an existing worker before network registration. Continuous scroll and color/style rendering are not included in this release. Never upload the private workbook.

## P2.6 — iPad interface
Continuous two-axis scrolling renders only visible cells plus a small margin. Existing address and command-arrow navigation remains. Common imported static fill/font colors, bold, italic, underline, font size, basic cell borders and row/column dimensions are displayed approximately; no new style-editing features. Existing merged/validated/hyperlinked ranges remain protected. Select and type, double-tap, or use the explicit Edit cell button. On app return the keyboard focus is reset so a deliberate tap can restore it. Existing database schema and export engine are unchanged. Browser/device behavior is unqualified until tested on iPad. Download/export a separate backup before updating; never upload your financial workbook.


## P2.7 — Budget structural operations and expanded viewport
Test on a duplicate only. The grid exposes at least 15,000 rows and 256 columns per worksheet, with extra capacity for imported extents. The saved worksheet dimension grows only as needed; visual zoom 50–200% does not alter exported formatting. Range selection is shaded; Delete/Backspace or Clear cells clears stored values/formulas atomically and preserves existing styles. Whole-column values clipboard spans the used extent (minimum 40 rows), not all virtual blank rows.
Select column/row headers, then Rows / columns. Insert blank adds before the first selected heading; Delete selected removes selected headings following confirmation. For inserting copied columns, select source columns, choose Copy columns for insert or Cmd+C, select destination column on same sheet, then choose Insert copied columns. For moving, choose Cut columns for insert or Cmd+X, then select destination and Insert cut columns. Source remains in place until successful move. Copy preserves cell formulas/styles and column metadata; supported relative/absolute references are translated; moved cells keep references to the corresponding logical cells. Copy/move across sheets is not supported; normal clipboard remains values only. Source selection expires after a workbook edit. Structural change is checked on a detached candidate, then automatically checkpointed; original file remains untouched. Single operations limited to 256 rows/columns. Deletion of directly referenced cells and movement splitting a referenced range are refused. Sheets with merged/validated/hyperlinked regions, filters, frozen panes or unsupported metadata are refused for structural changes; simple print areas are remapped. Only supported same-sheet formula grammar is handled. Structural edits do not support undo yet; export independent backups before testing.
Compatibility messages can be collapsed. Zoom is session-only. Browser executable unavailable in developer environment; actual device and Excel tests remain pending.
