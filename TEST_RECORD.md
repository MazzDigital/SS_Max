# Phase 2 test record — P2.1 and P2.2
Date: December 22, 2026
Target iPad: iPad Air 5th generation, iPadOS 27.0 (owner-reported), external keyboard with trackpad.
Mac: owner's MacBook, Safari and installed Excel; exact hardware/OS/Excel versions not yet recorded.

## P2.1 owner-reported Mac tests
- Local server originally served app.mjs but Safari did not request engine.mjs. Explicit JavaScript MIME handling corrected startup on port 8766.
- Sample imported; Budget C2 edited through formula bar to 300; D4 updated.
- Manual Save timestamp displayed; Cmd+R restored local save and retained changes.
- Export opened in Mac Excel without repair; both sheets and tested values retained; C2 changed to 350 in Excel and D4 recalculated to 1650.
- Offline edit C2=400, D4=1600, manual save and refresh worked. After stopping server, cached application still loaded.
- Cmd+Down/Cmd+Up, copy C2 to E2 and offline export worked as instructed.
- Direct cell editing was missing by design in P2.1; addressed in P2.2.

Evidence is owner report in project conversation (not independently observed screenshots or measured timings). These are feasibility observations, not completion of D03 cases or entire gates.

## P2.2 changes
- Browser modules now use .js; local Python launcher explicitly sets JavaScript MIME and port 8767. Startup failures display diagnostics; new service-worker cache version.
- Direct cell typing, double-click/tap, F2, Return/Tab commit and move, Escape cancel; formula bar retained. Clipboard in an inline editor stays native to the text field.
- Regression: 25 Node assertions on synthetic fixtures (including stress 15,000 rows/1,000 formulas), five negative checks, one independent synthetic openpyxl verification group. Reference derivative not included or rerun; engine algorithm unchanged apart from filename.
- Browser interaction and iPad behavior not yet tested. The actual financial workbook is excluded and should NOT be used.

## Next tests
1. On Mac run python3 serve.py in the extracted folder, open http://127.0.0.1:8767/. Sample: select C2; type 300 directly, Return -> D4=1700; double-click C2, replace with 350, Tab -> D4=1650; try Escape without applying a new value. Check local Save, reopen, native Excel export, offline cache and clipboard regressions.
2. Install from owner-approved static HTTPS test origin on iPad; verify Home Screen app and cache readiness, disconnect Wi-Fi/cellular, close/relaunch, open sample, edit, save, reopen and export via Files. Test external keyboard/trackpad and touch.
3. Resolve remaining gate evidence before full development; no changes to D01–D04. No published deployment and no real financial data.
