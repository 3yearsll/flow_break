# FlowBreak

FlowBreak is a minimalist macOS menu bar app that helps you stop long sitting sessions with firm, calm, full-screen breaks.

It is built for people who can stay in flow for too long: developers, designers, writers, students, and anyone who knows they should stand up but keeps postponing it. FlowBreak stays quiet during focus time, then opens a focused break screen when it is time to move.

> FlowBreak is a strong rest-interruption tool, not a security-grade screen lock.

## Screenshots

![FlowBreak tray panel](docs/assets/screenshots/tray-panel.jpg)

![FlowBreak settings](docs/assets/screenshots/settings.jpg)

![FlowBreak Zen break screen](docs/assets/screenshots/lock-zen.jpg)

## Features

- macOS menu bar timer for focus and break sessions.
- Start, pause, resume, and start a break early from the tray panel.
- Full-screen break window with a quiet kiosk-like presentation.
- Zen Mode with a calm coffee-brewing visual.
- Memory Mode that reveals a local photo during the break.
- Local-only photo library access; photos are not uploaded, analyzed, or synced.
- Emergency unlock with a deliberate 5-second hold.
- Configurable focus duration, break duration, reminder lead time, reward mode, photo directory, sound, theme, and ambient backdrop.

## Current Status

FlowBreak is an early macOS MVP. The core app flow is implemented, but the project is still being polished for public distribution. Known limitations:

- macOS only.
- Not a secure screen lock; system tools, permissions, reboot, or process termination can bypass it.
- Multi-display behavior is still basic.
- Signing, notarization, and polished release packaging still need final setup.
- The current visual assets and copy may continue to evolve.

## Requirements

- macOS
- Node.js 20 or newer
- Rust stable toolchain
- Xcode Command Line Tools
- Tauri 2 prerequisites for macOS development

## Run Locally

```bash
cd frontend
npm install
npm run tauri:dev
```

For browser-only UI preview:

```bash
cd frontend
npm run dev
```

## Build

```bash
cd frontend
npm run tauri:build
```

Build output is generated under `frontend/src-tauri/target/`.

## Verification Commands

```bash
cd frontend
npm run check
npm run test:unit
npm run rust:check
cargo test --manifest-path src-tauri/Cargo.toml
npm run build
```

## Project Structure

```text
.
├── docs/
│   ├── assets/screenshots/     # README screenshots
│   ├── marketing/              # launch and social copy drafts
│   ├── prototypes/             # early UI prototypes
│   ├── flowbreak-prd.md
│   └── flowbreak-mvp-dev-plan.md
└── frontend/
    ├── src/                    # Vue app
    ├── src-tauri/              # Tauri/Rust shell
    └── package.json
```

## Feedback

Welcome to try FlowBreak and tell me what feels useful, annoying, confusing, or broken. Please report bugs and suggestions through [GitHub Issues](https://github.com/3yearsll/flow_break/issues).

Helpful bug reports usually include:

- macOS version
- FlowBreak version or commit
- what you were doing before the issue happened
- expected behavior
- actual behavior
- screenshots or logs if available

## Privacy

Memory Mode reads images from the local directory you choose. FlowBreak does not upload, analyze, or sync your photos.

## License

No open-source license has been selected yet. You are welcome to try the app and send feedback; reuse or redistribution terms will be clarified before a formal release.
