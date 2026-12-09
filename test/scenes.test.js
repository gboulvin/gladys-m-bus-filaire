import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { decodeFrame } from '../src/mbus.js';
import { normalizeConfig } from '../src/config.js';
import { resetStatuses, scanMeters, setMeterReader } from '../src/meters.js';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { sampleFrame } from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const config = normalizeConfig({ host: 'gw', addresses: '1' });
let previous;
beforeEach(() => {
  resetStatuses();
  previous = setMeterReader(async ({ address }) => decodeFrame(sampleFrame(address)));
});
afterEach(() => setMeterReader(previous));

test('refresh_meters reads the meters and returns the declared outputs', async () => {
  const gladys = createFakeGladys();
  gladys.devices = (await scanMeters(gladys, config)).devices;
  const outputs = await SCENE_ACTIONS.refresh_meters(gladys, { fields: {}, config });
  assert.deepEqual(outputs, { refreshed: 1, failed: 0 });
  assert.equal(gladys.fake.states.length, 3);
  const declared = manifest.scene_actions
    .find((a) => a.key === 'refresh_meters')
    .outputs.map((o) => o.key);
  for (const key of Object.keys(outputs)) assert.ok(declared.includes(key));
});

test('refresh_meters counts the meters that failed', async () => {
  const gladys = createFakeGladys();
  gladys.devices = (await scanMeters(gladys, config)).devices;
  setMeterReader(async () => {
    throw new Error('No answer');
  });
  const outputs = await SCENE_ACTIONS.refresh_meters(gladys, { fields: {}, config });
  assert.deepEqual(outputs, { refreshed: 0, failed: 1 });
});
