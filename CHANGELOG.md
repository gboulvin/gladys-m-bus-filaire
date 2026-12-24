# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-24

### Security

- Runtime dependency `ws` updated to 8.23.4 (GHSA-37g9-w4hg-h9qr: memory exhaustion through unbounded automatic pong replies).

## [1.1.0] - 2026-12-09

### Added

- Reading of wired M-Bus meters (libmbus-style primary addressing) through a TCP gateway, with a built-in decoder of the variable data structure.
- One device per meter, identified by manufacturer and serial number: energy, power, voltage, current, volume, flow and temperatures.
- Scene triggers `meter_offline` and `meter_online`, scene action `refresh_meters`, dashboard widget `meters_status`.
- Configuration test action, manifest texts and documentation in English, French, German and Spanish, cover image.

### Changed

- `@gladysassistant/integration-sdk` checked: already at the latest version (0.16.1).

### Removed

- The demo devices, the Open-Meteo weather example and their tests from the template.

[Unreleased]: https://github.com/gboulvin/gladys-m-bus-filaire/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/gboulvin/gladys-m-bus-filaire/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/gboulvin/gladys-m-bus-filaire/releases/tag/v1.1.0
