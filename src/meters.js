// -----------------------------------------------------------------------------
// M-Bus meters as Gladys devices.
//
// One device per meter, identified by what the meter itself reports
// (manufacturer + serial number), NOT by its bus address: an address is a
// setting that an installer can change. The address is kept as a device
// param, which is what polling uses.
// -----------------------------------------------------------------------------

import {
  createLogger,
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';
import { currentRecords, readMeter } from './mbus.js';
import { parseAddresses } from './config.js';

const logger = createLogger({ name: 'meters' });

export const DEVICE_TYPE = 'meter';
export const METER_OFFLINE_TRIGGER = 'meter_offline';
export const METER_ONLINE_TRIGGER = 'meter_online';
export const SCENE_TRIGGER_KEYS = [METER_OFFLINE_TRIGGER, METER_ONLINE_TRIGGER];

// Consecutive failed reads before a meter is declared offline: one lost frame
// on a slow bus is normal.
export const OFFLINE_AFTER_FAILURES = 3;

const C = DEVICE_FEATURE_CATEGORIES;
const T = DEVICE_FEATURE_TYPES;
const U = DEVICE_FEATURE_UNITS;

// What we expose, by M-Bus quantity. `convert` maps the decoded value and unit
// into the Gladys unit; a quantity/unit pair it returns null for is ignored.
export const QUANTITIES = {
  energy: {
    name: 'Energy',
    category: C.ENERGY_SENSOR,
    type: T.ENERGY_SENSOR.ENERGY,
    unit: U.KILOWATT_HOUR,
    min: 0,
    max: 1_000_000_000,
    convert: (v, unit) => (unit === 'Wh' ? v / 1000 : unit === 'J' ? v / 3_600_000 : null),
  },
  power: {
    name: 'Power',
    category: C.ENERGY_SENSOR,
    type: T.ENERGY_SENSOR.POWER,
    unit: U.WATT,
    min: -1_000_000_000,
    max: 1_000_000_000,
    convert: (v, unit) => (unit === 'W' ? v : unit === 'J/h' ? v / 3600 : null),
  },
  voltage: {
    name: 'Voltage',
    category: C.ENERGY_SENSOR,
    type: T.ENERGY_SENSOR.VOLTAGE,
    unit: U.VOLT,
    min: 0,
    max: 100_000,
    convert: (v) => v,
  },
  current: {
    name: 'Current',
    category: C.ENERGY_SENSOR,
    type: T.ENERGY_SENSOR.CURRENT,
    unit: U.AMPERE,
    min: 0,
    max: 100_000,
    convert: (v) => v,
  },
  volume: {
    name: 'Volume',
    category: C.VOLUME_SENSOR,
    type: T.VOLUME_SENSOR.DECIMAL,
    unit: U.CUBIC_METER,
    min: 0,
    max: 1_000_000_000,
    convert: (v, unit) => (unit === 'm3' ? v : null),
  },
  flow: {
    name: 'Flow',
    category: C.VOLUME_SENSOR,
    type: T.VOLUME_SENSOR.DECIMAL,
    unit: U.CUBIC_METER_PER_HOUR,
    min: 0,
    max: 1_000_000,
    convert: (v, unit) =>
      unit === 'm3/h' ? v : unit === 'm3/min' ? v * 60 : unit === 'm3/s' ? v * 3600 : null,
  },
  flow_temperature: temperature('Flow temperature'),
  return_temperature: temperature('Return temperature'),
  external_temperature: temperature('External temperature'),
};

function temperature(name) {
  return {
    name,
    category: C.TEMPERATURE_SENSOR,
    type: T.TEMPERATURE_SENSOR.DECIMAL,
    unit: U.CELSIUS,
    min: -100,
    max: 500,
    convert: (v, unit) => (unit === 'C' ? v : null),
  };
}

/**
 * The values of a decoded meter, `{ quantity: value }` in Gladys units: the
 * first current-storage record of each supported quantity.
 */
export function extractValues(meter) {
  const values = {};
  for (const record of currentRecords(meter)) {
    const spec = QUANTITIES[record.quantity];
    if (!spec || record.quantity in values) continue;
    const converted = spec.convert(record.value, record.unit);
    if (converted !== null && Number.isFinite(converted)) {
      values[record.quantity] = Number(converted.toFixed(6));
    }
  }
  return values;
}

const MEDIUM_NAMES = {
  electricity: 'Electricity meter',
  gas: 'Gas meter',
  heat: 'Heat meter',
  cooling: 'Cooling meter',
  heat_cooling: 'Heat/cooling meter',
  water: 'Water meter',
  hot_water: 'Hot water meter',
  cold_water: 'Cold water meter',
  dual_water: 'Water meter',
};

// Stable platform id of a meter: manufacturer and serial number.
export const platformIdOf = (meter) => `${meter.manufacturer}-${meter.id}`.toLowerCase();

export const meterName = (meter) =>
  `${MEDIUM_NAMES[meter.medium] ?? 'M-Bus meter'} ${meter.manufacturer} ${meter.id}`;

/**
 * Discovery payload of a read meter.
 */
export function buildDevice(gladys, meter, address) {
  const ids = gladys.externalIds(DEVICE_TYPE, platformIdOf(meter));
  const values = extractValues(meter);
  return {
    name: meterName(meter),
    external_id: ids.device,
    // The user's own interval is applied by the poller (createPoller).
    should_poll: true,
    poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
    params: [{ name: 'address', value: String(address) }],
    features: Object.keys(values).map((quantity) => {
      const spec = QUANTITIES[quantity];
      return {
        name: spec.name,
        external_id: ids.feature(quantity),
        category: spec.category,
        type: spec.type,
        unit: spec.unit,
        min: spec.min,
        max: spec.max,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      };
    }),
  };
}

// --- Bus access --------------------------------------------------------------

let reader = readMeter;

/** Replace the bus reader (tests). Returns the previous one. */
export function setMeterReader(fn) {
  const previous = reader;
  reader = fn;
  return previous;
}

// A M-Bus is a single shared wire and many gateways accept one connection at a
// time: reads are strictly sequential.
let queue = Promise.resolve();
function onBus(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

function read(config, address) {
  if (!config.host) {
    return Promise.reject(new Error('No M-Bus gateway host configured'));
  }
  return onBus(() =>
    reader({
      host: config.host,
      port: config.port,
      address,
      timeout: config.timeout * 1000,
    }),
  );
}

/**
 * Read every configured address. Resolves the devices of the meters that
 * answered, and the addresses that did not.
 */
export async function scanMeters(gladys, config) {
  const devices = [];
  const failed = [];
  for (const address of parseAddresses(config.addresses)) {
    try {
      const meter = await read(config, address);
      devices.push(buildDevice(gladys, meter, address));
    } catch (error) {
      logger.warn(`No meter at address ${address}: ${error.message}`);
      failed.push(address);
    }
  }
  return { devices, failed };
}

// --- Status of each meter ----------------------------------------------------

// external_id -> { online, failures, lastRead (Date), values }
const statuses = new Map();

export const getStatus = (externalId) => statuses.get(externalId);
export const resetStatuses = () => statuses.clear();

const ownDevices = (gladys) =>
  (gladys.devices ?? []).filter((d) => d.external_id.includes(`:${DEVICE_TYPE}:`));

export const listMeters = (gladys) => ownDevices(gladys);

const addressOf = (device) => Number(device.params?.find((p) => p.name === 'address')?.value);

async function fireTrigger(gladys, key, device) {
  await gladys.publishSceneEvent(key, {
    device: device.external_id,
    meter: device.name ?? device.external_id,
    address: addressOf(device),
  });
}

/**
 * Read one meter and publish its states. Fires the offline/online triggers on
 * transitions. Resolves true when the meter answered. `onChange` is called
 * when the online/offline state changed (the widget shows it).
 */
export async function pollMeter(gladys, device, config, onChange = () => {}) {
  const address = addressOf(device);
  const previous = statuses.get(device.external_id) ?? { online: true, failures: 0 };
  try {
    if (Number.isNaN(address)) throw new Error('The device has no M-Bus address');
    const meter = await read(config, address);
    const ids = gladys.externalIds(DEVICE_TYPE, platformIdOf(meter));
    if (ids.device !== device.external_id) {
      // Another meter answers at this address: never publish its values on this device.
      throw new Error(`Another meter answers at address ${address}`);
    }
    const values = extractValues(meter);
    await gladys.publishStates(
      Object.entries(values).map(([quantity, state]) => ({
        device_feature_external_id: ids.feature(quantity),
        state,
      })),
    );
    statuses.set(device.external_id, { online: true, failures: 0, lastRead: new Date(), values });
    if (previous.offlineNotified) {
      await fireTrigger(gladys, METER_ONLINE_TRIGGER, device);
    }
    // The widget shows the last read time: nudge it on the first read and on recovery.
    if (previous.offlineNotified || previous.lastRead === undefined) onChange();
    return true;
  } catch (error) {
    const failures = previous.failures + 1;
    const offlineNotified = Boolean(previous.offlineNotified) || failures >= OFFLINE_AFTER_FAILURES;
    statuses.set(device.external_id, {
      ...previous,
      online: !offlineNotified,
      failures,
      offlineNotified,
    });
    logger.warn(`Reading ${device.external_id} failed (${failures}): ${error.message}`);
    if (!previous.offlineNotified && offlineNotified) {
      await fireTrigger(gladys, METER_OFFLINE_TRIGGER, device);
      onChange();
    }
    return false;
  }
}

/** Refresh one meter (by external_id) or all of them. Resolves the counts. */
export async function refreshMeters(gladys, config, externalId, onChange) {
  const targets = ownDevices(gladys).filter((d) => !externalId || d.external_id === externalId);
  let refreshed = 0;
  for (const device of targets) {
    if (await pollMeter(gladys, device, config, onChange)) refreshed += 1;
  }
  return { refreshed, failed: targets.length - refreshed };
}

// Gladys' poll ticks drift by a few milliseconds: a read due within the next
// half-minute runs now, so a 900 s interval does not slip to 960 s.
const POLL_TOLERANCE_MS = DEVICE_POLL_FREQUENCIES.EVERY_MINUTES / 2;

/**
 * The `onPoll` dispatcher: reads a meter at the interval the user chose.
 * Resolves true when the meter was read, false when the poll was skipped.
 */
export function createPoller() {
  const lastAttempts = new Map();
  return async function poll(gladys, device, config, onChange) {
    const now = Date.now();
    const last = lastAttempts.get(device.external_id);
    if (last !== undefined && now - last < config.poll_frequency * 1000 - POLL_TOLERANCE_MS) {
      return false;
    }
    lastAttempts.set(device.external_id, now);
    await pollMeter(gladys, device, config, onChange);
    return true;
  };
}
