import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { decodeFrame } from '../src/mbus.js';
import { normalizeConfig, parseAddresses } from '../src/config.js';
import {
  OFFLINE_AFTER_FAILURES,
  createPoller,
  pollMeter,
  refreshMeters,
  resetStatuses,
  scanMeters,
  setMeterReader,
} from '../src/meters.js';
import { sampleFrame } from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const config = normalizeConfig({ host: '10.0.0.5', addresses: '1,2' });

// A bus where address 1 is the sample meter and address 2 is silent.
let bus;
let previousReader;
beforeEach(() => {
  resetStatuses();
  bus = { silent: new Set([2]), reads: [] };
  previousReader = setMeterReader(async ({ address }) => {
    bus.reads.push(address);
    if (bus.silent.has(address)) throw new Error('No answer');
    return decodeFrame(sampleFrame(address));
  });
});
afterEach(() => setMeterReader(previousReader));

async function createdMeter(gladys) {
  const { devices } = await scanMeters(gladys, config);
  const device = { ...devices[0], id: 'd1' };
  gladys.devices = [device];
  return device;
}

test('parseAddresses handles lists, ranges and garbage', () => {
  assert.deepEqual(parseAddresses('1, 3-5;2 x 300 250'), [1, 2, 3, 4, 5, 250]);
  assert.deepEqual(parseAddresses(''), []);
});

test('normalizeConfig coerces form strings', () => {
  const c = normalizeConfig({ host: ' gw ', port: '10002', poll_frequency: '120' });
  assert.deepEqual([c.host, c.port, c.poll_frequency], ['gw', 10002, 120]);
  assert.equal(normalizeConfig().timeout, 8);
});

test('scanMeters builds one device per answering meter, and lists the silent ones', async () => {
  const gladys = createFakeGladys();
  const { devices, failed } = await scanMeters(gladys, config);
  assert.deepEqual(failed, [2]);
  assert.equal(devices.length, 1);
  const [device] = devices;
  // The id comes from the meter's serial number, not from its bus address.
  assert.equal(device.external_id, 'ext:test-integration:meter:abc-12345678');
  assert.deepEqual(device.params, [{ name: 'address', value: '1' }]);
  assert.deepEqual(
    device.features.map((f) => f.external_id.split(':').pop()),
    ['energy', 'power', 'voltage'],
  );
  for (const f of device.features) {
    for (const key of ['name', 'min', 'max', 'read_only', 'has_feedback']) {
      assert.notEqual(f[key], undefined, `${f.external_id} lacks ${key}`);
    }
    assert.ok(f.min <= f.max);
  }
});

test('Gladys accepts the discovery payload', async () => {
  const gladys = createFakeGladys();
  const { devices } = await scanMeters(gladys, config);
  await gladys.publishDiscoveredDevices(devices);
  assert.equal(gladys.fake.discoveredDevices.length, 1);
});

test('scanMeters without a gateway host fails every address', async () => {
  const gladys = createFakeGladys();
  const { devices, failed } = await scanMeters(gladys, normalizeConfig({ host: '' }));
  assert.equal(devices.length, 0);
  assert.deepEqual(failed, [1]);
});

test('pollMeter publishes the values in Gladys units', async () => {
  const gladys = createFakeGladys();
  const device = await createdMeter(gladys);
  assert.equal(await pollMeter(gladys, device, config), true);
  const byKey = Object.fromEntries(
    gladys.fake.states.map((s) => [s.device_feature_external_id.split(':').pop(), s.state]),
  );
  assert.deepEqual(byKey, { energy: 12.34, power: 1500, voltage: 230 });
});

test('a meter that fails goes offline after repeated failures, fires once, then recovers', async () => {
  const gladys = createFakeGladys();
  const device = await createdMeter(gladys);
  bus.silent.add(1);
  let nudges = 0;
  for (let i = 0; i < OFFLINE_AFTER_FAILURES + 2; i += 1) {
    assert.equal(await pollMeter(gladys, device, config, () => (nudges += 1)), false);
  }
  const offline = gladys.fake.sceneEvents.filter((e) => e.key === 'meter_offline');
  assert.equal(offline.length, 1, 'fired once, not at every failure');
  assert.equal(nudges, 1);
  assert.equal(offline[0].data.device, device.external_id);
  assert.equal(offline[0].data.address, 1);

  bus.silent.delete(1);
  assert.equal(await pollMeter(gladys, device, config), true);
  assert.equal(gladys.fake.sceneEvents.filter((e) => e.key === 'meter_online').length, 1);
});

test('one lost read does not fire the offline trigger', async () => {
  const gladys = createFakeGladys();
  const device = await createdMeter(gladys);
  bus.silent.add(1);
  await pollMeter(gladys, device, config);
  assert.equal(gladys.fake.sceneEvents.length, 0);
});

test('another meter answering at the address never publishes on this device', async () => {
  const gladys = createFakeGladys();
  const device = await createdMeter(gladys);
  setMeterReader(async ({ address }) => decodeFrame(sampleFrame(address, [0x01, 0, 0, 0])));
  assert.equal(await pollMeter(gladys, device, config), false);
  assert.equal(gladys.fake.states.length, 0);
});

test('the poller applies the refresh interval of the config', async () => {
  const gladys = createFakeGladys();
  const device = await createdMeter(gladys);
  const poll = createPoller();
  assert.equal(await poll(gladys, device, config), true);
  assert.equal(await poll(gladys, device, config), false, 'not due yet');
  assert.equal(await poll(gladys, device, { ...config, poll_frequency: 0 }), true);
});

test('refreshMeters reads one meter or all of them', async () => {
  const gladys = createFakeGladys();
  const device = await createdMeter(gladys);
  assert.deepEqual(await refreshMeters(gladys, config), { refreshed: 1, failed: 0 });
  assert.deepEqual(await refreshMeters(gladys, config, 'ext:test-integration:meter:nope'), {
    refreshed: 0,
    failed: 0,
  });
  assert.deepEqual(await refreshMeters(gladys, config, device.external_id), {
    refreshed: 1,
    failed: 0,
  });
});

test('the offline trigger data only carries declared keys', async () => {
  const gladys = createFakeGladys();
  const device = await createdMeter(gladys);
  bus.silent.add(1);
  for (let i = 0; i < OFFLINE_AFTER_FAILURES; i += 1) await pollMeter(gladys, device, config);
  const [{ data }] = gladys.fake.sceneEvents;
  const trigger = manifest.scene_triggers.find((t) => t.key === 'meter_offline');
  const declared = [...trigger.fields, ...trigger.variables].map((f) => f.key);
  for (const key of Object.keys(data)) assert.ok(declared.includes(key), `${key} undeclared`);
});
