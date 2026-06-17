# AI Devlog

## 2026-06-17

### Task

Prepare FlowBreak for a public GitHub upload with cleaner project structure, a root README, screenshots, and release-oriented verification.

### Summary

- Added a public-facing root `README.md` with feature overview, screenshots, local run/build commands, privacy notes, known limitations, and a GitHub Issues feedback link.
- Moved early UI prototype HTML files from the misspelled `prototye/` folder into `docs/prototypes/`.
- Moved launch and social copy drafts into `docs/marketing/`.
- Added README screenshots under `docs/assets/screenshots/`.
- Removed generated Tauri schema files and `.DS_Store` from version control indexing while preserving the local generated files.
- Updated the frontend subdirectory README to point to the root README.
- Fixed small README-screenshot polish issues in the tray panel brand text/top spacing and an outdated settings subtitle.
- Marked README/release-note items complete in `docs/flowbreak-mvp-dev-plan.md`.

### Key Files And Areas

- `README.md`
- `frontend/README.md`
- `frontend/src/views/TrayPanel.vue`
- `frontend/src/views/SettingsView.vue`
- `frontend/src/styles.css`
- `docs/assets/screenshots/`
- `docs/prototypes/`
- `docs/marketing/`
- `docs/flowbreak-mvp-dev-plan.md`

### Reused Patterns

- Kept the existing Vue/Tauri folder boundary: product code remains under `frontend/`, while planning, prototypes, screenshots, and launch copy live under `docs/`.
- Used existing package scripts for verification instead of adding new tooling.

### Verification

- `npm run check`: passed.
- `npm run test:unit`: passed, 3 test files and 8 tests.
- `npm run rust:check`: passed.
- `cargo test --manifest-path src-tauri/Cargo.toml`: passed, 1 Rust unit test.
- `npm run build`: passed.
- Browser screenshot smoke check: tray panel, settings page, and Zen break screen rendered and were saved to `docs/assets/screenshots/`.

### Decisions And Risks

- The repository still has no selected open-source license. The README welcomes trial use and feedback, but reuse and redistribution terms should be clarified before a formal release.
- The production build still reports the known `lottie-web` eval warning. This is documented as a security/build risk to revisit before a hardened public release.
- The Tauri signing/notarization flow remains unfinished and should be completed before distributing binaries broadly.
