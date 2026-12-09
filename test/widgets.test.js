import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { decodeFrame } from '../src/mbus.js';
import { normalizeConfig } from '../src/config.js';
import { pollMeter, resetStatuses, scanMeters, setMeterReader } from '../src/meters.js';
import { METERS_STATUS_WIDGET, WIDGETS, refreshWidgets } from '../src/widgets.js';
import { sampleFrame } from './helpers.js';

const config = normalizeConfig({ host: 'gw', addresses: '1' });
const widget = WIDGETS[METERS_STATUS_WIDGET];
let previous;
beforeEach(() => {
  resetStatuses();
  previous = setMeterReader(async ({ address }) => decodeFrame(sampleFrame(address)));
});
afterEach(() => setMeterReader(previous));

test('the empty state is valid content', async () => {
  const gladys = createFakeGladys();
  const content = await widget.get(gladys, { settings: {}, config });
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components[0].type, 'text');
});

test('the content shows a live tile, the state and a refresh button', async () => {
  const gladys = createFakeGladys();
  gladys.devices = (await scanMeters(gladys, config)).devices;
  await pollMeter(gladys, gladys.devices[0], config);
  const content = await widget.get(gladys, { settings: {}, config });
  assert.deepEqual(validateWidgetContent(content), []);
  const tile = content.components.find((c) => c.type === 'value');
  assert.ok(tile.device_feature.endsWith(':energy'), 'energy is the main value');
  const status = content.components.find((c) => c.type === 'status');
  assert.equal(status.items[0].color, 'success');
  assert.ok(content.components.some((c) => c.type === 'button'));
});

test('the refresh button reads the meters, an unknown action fails', async () => {
  const gladys = createFakeGladys();
  gladys.devices = (await scanMeters(gladys, config)).devices;
  const toast = await widget.action(gladys, { actionKey: 'refresh', params: {}, config });
  assert.match(toast.en, /1 meter\(s\) read/);
  await assert.rejects(widget.action(gladys, { actionKey: 'nope', config }), /Unknown/);
});

test('refreshWidgets nudges the widget', () => {
  const nudged = [];
  refreshWidgets({ requestWidgetRefresh: (key) => nudged.push(key) });
  assert.deepEqual(nudged, [METERS_STATUS_WIDGET]);
});
