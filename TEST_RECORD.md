# P2.3 feasibility test record — December 22, 2026

## Owner-reported P2.2 results (preliminary; not formal D03 acceptance)
- MacBook Safari: direct cell entry, double-click, Return/Tab, Escape, Cmd+S, refresh recovery and Excel round-trip passed.
- GitHub Pages: build succeeded; sample opened in hosted app on Mac.
- iPad Air 5th generation, iPadOS 27.0, external keyboard/trackpad: Home Screen install, direct entry, double-click, Return, grid Tab/Shift+Tab, Command+period cancellation, Cmd+S, Command-arrow and Shift/range selection passed. Touch and trackpad scrolling reported smooth; worksheet switching passed.
- With Wi-Fi off and Airplane Mode on: app relaunched, edited, saved; after device restart restored C2=450 and D4=1550. Offline .xlsx saved in iCloud Drive Downloads; after reconnect synced to Mac. Mac Excel opened with no repair; both tabs intact; C2=500 recalculated D4=1500. Exported workbook reimported on iPad.
- Defects: P2-001 Tab while editing fails even after direct typing/double-click; Return works. P2-002 export requires More then choosing Files. P2-003 direct grid Command+C/V fails both ways, while paste in formula bar works. P2-004 no physical Escape key; Cmd+period succeeded; visible cancellation desirable.

## P2.3 changes under test
- P2-001: textarea editor, capture-phase normalization of keyboard events, Tab keyup/beforeinput fallback as available; explicit Apply & next. A real iPad retest is necessary; OS-intercepted keys may never reach web app.
- P2-002: export chooser, file sharing via Web Share API when supported, Download fallback, explicit instructions. iPadOS controls system sheet; Save to Files may still be under More.
- P2-003: focused native textarea grid target, document clipboard events, keyboard copy with feature-detected Clipboard API, toolbar Copy/Paste with native text panel fallback, select column headers/Shift adjacent columns, row headers and Control+Space selection when delivered. Values only; row alignment, blanks, quoted TSV, safe bounded batch paste. Whole column is the current prototype extent (at least 40 rows, within worksheet extent), not all Excel's million rows. Prototype cap: 30,000 cells / 2 million text characters / destination extent; no formula or formatting preservation through clipboard in this revision. Full F10/F11/F12/F26 remains Phase 3/4.
- P2-004: visible Cancel edit; explicit Command+period when delivered.
- Offline cache version v3, stored workbook key/schema unchanged. Reopen after update; do not delete installed app/site data. Back up synthetic workbook before updating.
- Automated core/negative/clipboard tests and independent Python round-trip verification are not browser UI evidence. No real browser/iPad test in development environment; proposed fixes require user retesting.

## Retest
1. Mac localhost 8768, Sample → C2=300 Return; double-click C2=350 Tab should move to D2 and D4=1650. Cancel 500 using Escape and button; Cmd+S/reopen.
2. Copy C2 to E2 by keyboard and buttons; click C header and copy/paste into E header; verify row alignment and blank cells. Shift-select C:D and copy to E:F on fresh sample; formulas copied as values. Test paste from/to another app and repeat on iPad.
3. Export/download/open in Excel; exercise Save to Files / Share on iPad; compare values, tabs and formulas. Retest offline launch/restart and save after update, in Airplane Mode with Wi-Fi off. Verify independent export.
4. Retest command arrows, range selection, editor and touch. If Tab still fails, record it; Apply & next is not an approved shortcut waiver. If keyboard clipboard still fails, record it; panel is not a waiver.
5. Only synthetic workbooks. Phase 2 remains open; remaining D02 technical gates not closed by this record.

## P2.3a UI correction — Mac regression observations
Bill reported P2.3 Mac direct cell edit, Return/Tab, Cancel edit, single-cell and entire-column keyboard paste, adjacent multi-column selection/copy, save/refresh persistence all passed. Export panel originally appeared below the grid without changing the button state. Download succeeded; Excel opened from File > Open, preserved copied columns, and C2=400 recalculated D4=1600. P2.3a moves panel into the header, highlights open action and provides immediate status; clipboard fallback panel is above the grid. Workbook and clipboard engines unchanged. Mac/iPad UI retest required. No formal D03 test closed.

## P2.3a owner-reported iPad evidence — December 22, 2026
- GitHub Pages deployment green; Home Screen version P2.3a confirmed.
- Editing C2 and committing with Tab, movement to D2 and recalculation: pass.
- Internal keyboard copy/paste and clipboard exchange with Apple Notes: pass.
- Single and multiple entire-column value copy/paste: pass.
- Export menu and Download .xlsx: pass. Save to Files via the share sheet offered two items and no filename change: open defect P2-002. Suspected cause: extra share title. Actual iPad behavior requires retest.
- Wi-Fi off/Airplane Mode, save C2=500, complete restart, reopen, D4=1500, offline download: owner-reported pass.
- P2.3b correction only: name field and share file-only payload. Cut/paste and full formula/style-preserving clipboard remain Phase 3. Formal D03 acceptance remains open.
- P2.3b retest: export with custom name via download and Share/Save to Files; confirm one valid XLSX, cancel and confirm no false saving message. Retest offline and verify file in Mac Excel. Confirm version and local data preservation.
- P2.3b automated regression: 21 clipboard assertions, 25 engine assertions, 5 negative cases, independent XLSX round-trip validation, mocked filename/share/download/cancel checks passed. Engine and clipboard files byte-identical to P2.3a. No actual iPadOS share sheet test performed by developer.

## P2.4 — December 22, 2026
Owner confirmed P2.3b hosted version, one-item named Save to Files online and offline, Excel round trip; 10-sheet 15,000-row workbook opened rapidly and whole-column copy/paste, responsiveness, consistency to Mac Excel passed (qualitative, no timing samples). Actual private duplicate opened read-only with stale external links/defined names and grouped unsupported worksheet features; dates displayed as raw serials. No actual private workbook supplied. P2.4 adds display-only common date and numeric formats, granular feature warnings, and resets stale clipboard status on load, without relaxing edit/export guards. Automated existing regression suites plus new display/compatibility checks passed. Actual target-device retest required. Do not use for production.

## P2.4a — December 23, 2026
Owner reported iPadOS 27.3.1 update followed by Offline Asset Unavailable on Home Screen app after full shutdown; Safari online showed P2.4. Cause suspected missing cache entries, not established loss of workbook data. Prior worker returned 503 on missing asset even online. P2.4a adds release-specific validated network recovery and truthful readiness check. Mocked worker tests exercise offline cache hit, missing offline asset, online repair, wrong-release rejection and no private URL interception. No actual iPadOS cache-recovery validation yet. Core regression suites rerun; release-blocking defect remains pending device retest.

## P2.5 — December 23, 2026
Owner confirmed P2.4a Home Screen update and offline hard restart; readiness message was misleading offline. P2.4 numeric/date display accepted; worksheet shading/colors absent, address/command-arrow beyond current 40x12 page works. Real duplicate reported hyperlink relationship; external workbook link, one external name, six broken names; merged ranges on sheets 2/5/6 and validation on sheet 2. P2.5 adds explicit locally prepared copy, dependency refusal, preserves hyperlink XML without activating links, guards merged/validated/hyperlinked ranges, leaves other restrictions intact. Synthetic fixture edit/export/reimport and atomic-rejection checks passed; prior stripped template cleanup also succeeded (not bundled). Offline status recovery adjusted; actual iPad retest needed. Full color and seamless scrolling not yet implemented; not a release build.

## P2.6 — December 23, 2026
Owner reported P2.5 actual test copy could be prepared, ordinary cells edited, calculations and save/restore worked; editing focus became intermittent after switching apps. P2.6 adds persistent virtual grid and keyboard target, two-axis native scrolling, display-only imported static styles and dimensions, explicit Edit cell control, resume-time focus reset. Current edit/export safeguards, IndexedDB key and schema unchanged. Automated engine (25 assertions), clipboard (21), compatibility, formatting, negative, mock share/export, independent XLSX round-trip, simulated offline cache (14 assets), and grid geometry/static styling checks passed. Browser smoke test script included but not executed successfully: Chromium executable missing from developer environment. No iPadOS focus/scroll/keyboard/clipboard performance verdict. Verify on independent private copy with app switches, actual touch scrolling, formatted worksheets, manual save/reopen and named export. No private workbook included. Do not use for production.
