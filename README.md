# Codexia

Codexia is a free, open-source, local-first worldbuilding wiki and optional AI co-writer that runs as a self-hosted desktop server and browser-based editor.

## Highlights

- **Local-First Storage**: Every project lives in a standard folder on your computer (`workspace.json`, individual page JSON files, and revision snapshots).
- **Rich Worldbuilding Editor**: Nested collections and pages, `[[wiki links]]`, backlinks, styled tables, callout boxes, full formatting ribbon, and reusable page typography style collections.
- **Customizable Appearance**: Separate app interface themes (built-in and custom) and per-page / reusable document style sets.
- **Optional AI Co-Writer**: Bring your own API key (Gemini, OpenAI, Anthropic, or local Ollama) configured in the Desktop Server Control Panel.

## Download & Installation

Pre-built desktop installers for Windows, macOS, and Linux are published automatically on the [GitHub Releases](https://github.com/Thromboisis/Codexia/releases) page.

---

## Code Signing Policy

Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

### Signed Artifacts

Official Windows releases built via GitHub Actions are submitted for Authenticode code signing:

- `Codexia-Setup-*-x64.exe` (NSIS installer)
- `Codexia-Portable-*-x64.exe` (Portable executable)

Locally built binaries and third-party upstream runtime components are not signed with the SignPath Foundation certificate.

### Build & Signing Pipeline

- All official release binaries are built exclusively on GitHub-hosted runners using `.github/workflows/build-desktop.yml`.
- Private signing keys are managed solely within SignPath's Hardware Security Modules (HSMs) and are never accessible to build agents or contributors.

### Team Roles

- **Maintainer / Committer / Approver**: [@Thromboisis](https://github.com/Thromboisis)

### Privacy Policy

Codexia does **not** collect telemetry, analytics, or personal data, and does not send any user content to SignPath or any third-party servers. All wiki pages and settings are stored locally on your machine. Optional AI co-writer requests are sent only when explicitly triggered by the user and only to the AI provider/model configured by the user in the Server Control Panel.

## License

Codexia is released under the [MIT License](LICENSE).
