# M-Bus filaire — Wired M-Bus meters

Reads wired M-Bus meters (electricity, water, gas, heat) through a TCP gateway, locally, without any cloud.

## Requirements

- A M-Bus master (level converter) wired to your meters.
- A serial-to-Ethernet gateway (or `ser2net` / `socat` on a host) that exposes the M-Bus serial port as a TCP socket. The integration runs in a sandboxed container with no serial access, so it talks TCP only.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **M-Bus filaire** and click **Install**.
3. Wait for the container to start.

## Configuration

Open the **Configuration** tab:

- **Gateway address** and **Gateway port**: where the M-Bus TCP gateway listens.
- **Meter addresses**: the primary addresses (0 to 250) of your meters, separated by commas, ranges allowed (`1, 2, 5-8`).
- **Refresh interval**: how often meters are read (one minute minimum, 15 minutes by default: M-Bus is slow, do not read too often).
- **Answer timeout**: how long to wait for a meter.

Use **Test the gateway and meters** to check the wiring, then open the integration's Discovery tab to add your meters.

## Usage

Each meter becomes a device named after its type, manufacturer and serial number. The serial number identifies the meter, so changing its bus address does not create a new device. Depending on what the meter reports, you get energy (kWh), power (W), voltage (V), current (A), volume (m³), flow (m³/h) and temperatures. Values are kept in history and can be charted.

## Scenes and dashboards

- Trigger **Meter offline**: a meter failed three reads in a row. Variables: `meter`, `address`.
- Trigger **Meter back online**: a meter that was offline answers again.
- Action **Read the meters now**: reads one meter or all of them; outputs `refreshed` and `failed`.
- Widget **M-Bus meters**: live main value of each meter, its connection state, and a refresh button.

## Troubleshooting

Check that the gateway address and port are reachable from Gladys, that the meters are powered on the bus, and that their primary addresses are right. Meters answer slowly: raise the answer timeout if reads fail.
