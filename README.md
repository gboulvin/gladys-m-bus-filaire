# M-Bus filaire

Wired M-Bus meters for Gladys Assistant, read locally through a TCP gateway (serial-to-Ethernet / `ser2net`).

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: first version. Follow the progress in the [issues](https://github.com/gboulvin/gladys-m-bus-filaire/issues).

## Install

From Gladys: **Integrations** → external integrations store → **M-Bus filaire** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/gboulvin/gladys-m-bus-filaire · Open in a codespace: https://codespaces.new/gboulvin/gladys-m-bus-filaire

The Docker image is published by the **Release** workflow as `ghcr.io/gboulvin/gladys-m-bus-filaire:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
