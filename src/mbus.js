// -----------------------------------------------------------------------------
// Wired M-Bus (EN 13757-2/-3) master, over a TCP serial gateway.
//
// Why TCP: the integration container is sandboxed and has no serial port. A
// M-Bus level converter behind a serial-to-Ethernet gateway (or `socat`, or
// `ser2net` on the host) exposes the bus as a TCP socket, which is all we need.
//
// Two parts: a pure decoder (frames in, readings out, unit-tested with real
// frames) and a small client doing the SND_NKE + REQ_UD2 exchange.
// -----------------------------------------------------------------------------

import net from 'node:net';

const ACK = 0xe5;
const START_SHORT = 0x10;
const START_LONG = 0x68;
const STOP = 0x16;
const C_SND_NKE = 0x40;
const C_REQ_UD2 = 0x5b;
const CI_VARIABLE_LSB = 0x72;
const CI_VARIABLE_MSB = 0x76;

export const MEDIUMS = {
  0x00: 'other',
  0x01: 'oil',
  0x02: 'electricity',
  0x03: 'gas',
  0x04: 'heat',
  0x05: 'steam',
  0x06: 'hot_water',
  0x07: 'water',
  0x08: 'heat_cost_allocator',
  0x0a: 'cooling',
  0x0b: 'cooling',
  0x0c: 'heat',
  0x0d: 'heat_cooling',
  0x0e: 'bus',
  0x15: 'hot_water',
  0x16: 'cold_water',
  0x17: 'dual_water',
  0x18: 'pressure',
  0x19: 'ad_converter',
};

// Sum modulo 256 of the bytes between the start and the checksum.
export function checksum(bytes) {
  return bytes.reduce((sum, byte) => (sum + byte) & 0xff, 0);
}

/** Short frame, the master's commands (SND_NKE, REQ_UD2). */
export function shortFrame(control, address) {
  return Buffer.from([START_SHORT, control, address, checksum([control, address]), STOP]);
}

export const sndNke = (address) => shortFrame(C_SND_NKE, address);
export const reqUd2 = (address) => shortFrame(C_REQ_UD2, address);

/**
 * Length of the first complete frame at the start of `buffer`, 0 while it is
 * incomplete, -1 when the bytes cannot be a frame.
 */
export function frameLength(buffer) {
  if (buffer.length === 0) return 0;
  if (buffer[0] === ACK) return 1;
  if (buffer[0] === START_SHORT) return buffer.length >= 5 ? 5 : 0;
  if (buffer[0] === START_LONG) {
    if (buffer.length < 4) return 0;
    const length = buffer[1];
    if (buffer[2] !== length || buffer[3] !== START_LONG) return -1;
    return buffer.length >= length + 6 ? length + 6 : 0;
  }
  return -1;
}

const bcdToNumber = (bytes) => {
  // LSB first; an `F` nibble in the top digit is a minus sign.
  let value = 0;
  let negative = false;
  for (let i = bytes.length - 1; i >= 0; i -= 1) {
    const high = bytes[i] >> 4;
    const low = bytes[i] & 0x0f;
    if (i === bytes.length - 1 && high === 0x0f) {
      negative = true;
      value = low;
    } else {
      if (high > 9 || low > 9) return null; // not a number (error code)
      value = value * 100 + high * 10 + low;
    }
  }
  return negative ? -value : value;
};

const readInt = (bytes) => {
  let value = 0n;
  for (let i = bytes.length - 1; i >= 0; i -= 1) value = (value << 8n) | BigInt(bytes[i]);
  const bits = BigInt(bytes.length * 8);
  if (value >> (bits - 1n)) value -= 1n << bits; // two's complement
  return Number(value);
};

// Length in bytes of a data field, from the low nibble of the DIF.
const DATA_LENGTHS = {
  0: 0,
  1: 1,
  2: 2,
  3: 3,
  4: 4,
  5: 4,
  6: 6,
  7: 8,
  8: 0,
  9: 1,
  10: 2,
  11: 3,
  12: 4,
  14: 6,
};

function decodeData(code, bytes) {
  if (code === 5) return bytes.readFloatLE(0);
  if (code >= 9) return bcdToNumber(bytes);
  if (code >= 1 && code <= 7) return readInt(bytes);
  return null;
}

// Primary VIF (7 low bits) -> { quantity, unit, exponent }.
// The value is `raw * 10^exponent`, in the unit given.
function describePrimaryVif(vif) {
  const group = vif & 0x78;
  const n = vif & 0x07;
  const n2 = vif & 0x03;
  if (group === 0x00) return { quantity: 'energy', unit: 'Wh', exponent: n - 3 };
  if (group === 0x08) return { quantity: 'energy', unit: 'J', exponent: n };
  if (group === 0x10) return { quantity: 'volume', unit: 'm3', exponent: n - 6 };
  if (group === 0x18) return { quantity: 'mass', unit: 'kg', exponent: n - 3 };
  if (group === 0x28) return { quantity: 'power', unit: 'W', exponent: n - 3 };
  if (group === 0x30) return { quantity: 'power', unit: 'J/h', exponent: n };
  if (group === 0x38) return { quantity: 'flow', unit: 'm3/h', exponent: n - 6 };
  if (group === 0x40) return { quantity: 'flow', unit: 'm3/min', exponent: n - 7 };
  if (group === 0x48) return { quantity: 'flow', unit: 'm3/s', exponent: n - 9 };
  if (group === 0x50) return { quantity: 'mass_flow', unit: 'kg/h', exponent: n - 3 };
  const upper = vif & 0x7c;
  if (upper === 0x58) return { quantity: 'flow_temperature', unit: 'C', exponent: n2 - 3 };
  if (upper === 0x5c) return { quantity: 'return_temperature', unit: 'C', exponent: n2 - 3 };
  if (upper === 0x60) return { quantity: 'temperature_difference', unit: 'K', exponent: n2 - 3 };
  if (upper === 0x64) return { quantity: 'external_temperature', unit: 'C', exponent: n2 - 3 };
  if (upper === 0x68) return { quantity: 'pressure', unit: 'bar', exponent: n2 - 3 };
  if (upper === 0x20 || upper === 0x24) return { quantity: 'duration', unit: 'time', exponent: 0 };
  if (vif === 0x6c || vif === 0x6d) return { quantity: 'datetime', unit: '', exponent: 0 };
  if (vif === 0x78) return { quantity: 'fabrication_number', unit: '', exponent: 0 };
  if (vif === 0x79) return { quantity: 'enhanced_identification', unit: '', exponent: 0 };
  return { quantity: 'unknown', unit: '', exponent: 0 };
}

// Extension table 0xFD: only the electrical quantities are worth exposing.
function describeExtendedVif(code) {
  const c = code & 0x7f;
  if (c >= 0x40 && c <= 0x4f) return { quantity: 'voltage', unit: 'V', exponent: (c & 0x0f) - 9 };
  if (c >= 0x50 && c <= 0x5f) return { quantity: 'current', unit: 'A', exponent: (c & 0x0f) - 12 };
  return { quantity: 'unknown', unit: '', exponent: 0 };
}

/**
 * Decode the user data of a variable data structure response (CI 0x72/0x76):
 * the 12-byte fixed header, then the data records.
 * @param {Buffer} data bytes following the CI field
 * @param {boolean} msbFirst CI 0x76 (header fields in the other byte order)
 */
export function decodeVariableData(data, msbFirst = false) {
  if (data.length < 12) throw new Error('M-Bus response too short');
  const idBytes = data.subarray(0, 4);
  const id = bcdToNumber(msbFirst ? Buffer.from(idBytes).reverse() : idBytes);
  const manufacturerCode = msbFirst ? data.readUInt16BE(4) : data.readUInt16LE(4);
  const manufacturer = String.fromCharCode(
    ((manufacturerCode >> 10) & 0x1f) + 64,
    ((manufacturerCode >> 5) & 0x1f) + 64,
    (manufacturerCode & 0x1f) + 64,
  );
  const header = {
    id: id === null ? idBytes.toString('hex') : String(id).padStart(8, '0'),
    manufacturer,
    version: data[6],
    medium: MEDIUMS[data[7]] ?? 'other',
    mediumCode: data[7],
    accessNumber: data[8],
    status: data[9],
  };

  const records = [];
  let pos = 12;
  while (pos < data.length) {
    const dif = data[pos];
    pos += 1;
    if (dif === 0x2f) continue; // idle filler
    if ((dif & 0x0f) === 0x0f) break; // manufacturer specific data: stop
    let storage = (dif >> 6) & 1;
    let tariff = 0;
    let subunit = 0;
    let extIndex = 0;
    let last = dif;
    while (last & 0x80) {
      if (pos >= data.length) throw new Error('Truncated M-Bus record');
      last = data[pos];
      pos += 1;
      storage |= (last & 0x0f) << (1 + 4 * extIndex);
      tariff |= ((last >> 4) & 0x03) << (2 * extIndex);
      subunit |= ((last >> 6) & 0x01) << extIndex;
      extIndex += 1;
    }
    if (pos >= data.length) throw new Error('Truncated M-Bus record');
    let vif = data[pos];
    pos += 1;
    let description;
    let text;
    if ((vif & 0x7f) === 0x7c) {
      // Plain-text VIF: length byte then the ASCII unit (sent reversed).
      const length = data[pos];
      text = Buffer.from(data.subarray(pos + 1, pos + 1 + length))
        .reverse()
        .toString('latin1');
      pos += 1 + length;
      description = { quantity: 'unknown', unit: text, exponent: 0 };
    } else if (vif === 0xfd) {
      description = describeExtendedVif(data[pos]);
      vif = data[pos];
      pos += 1;
    } else if (vif === 0xfb) {
      description = { quantity: 'unknown', unit: '', exponent: 0 };
      vif = data[pos];
      pos += 1;
    } else if ((vif & 0x7f) === 0x7f) {
      description = { quantity: 'manufacturer', unit: '', exponent: 0 };
    } else {
      description = describePrimaryVif(vif & 0x7f);
    }
    // VIFE chain: skipped (we keep the base quantity; qualifiers like "max" are
    // already carried by the DIF function field).
    let hasExtension = (vif & 0x80) !== 0 && vif !== 0xff;
    while (hasExtension) {
      if (pos >= data.length) throw new Error('Truncated M-Bus record');
      hasExtension = (data[pos] & 0x80) !== 0;
      pos += 1;
    }

    const code = dif & 0x0f;
    let length = DATA_LENGTHS[code];
    if (code === 13) {
      // Variable length: LVAR byte, then ASCII (sent reversed).
      length = data[pos];
      pos += 1;
    }
    if (length === undefined || pos + length > data.length) {
      throw new Error('Truncated M-Bus record');
    }
    const bytes = data.subarray(pos, pos + length);
    pos += length;

    let value =
      code === 13 ? Buffer.from(bytes).reverse().toString('latin1') : decodeData(code, bytes);
    if (typeof value === 'number' && description.quantity !== 'unknown') {
      value = Number((value * 10 ** description.exponent).toFixed(6));
    }
    records.push({
      quantity: description.quantity,
      unit: description.unit,
      value,
      function: ['instantaneous', 'maximum', 'minimum', 'error'][(dif >> 4) & 0x03],
      storage,
      tariff,
      subunit,
    });
  }
  return { ...header, records };
}

/**
 * Decode a complete frame (the answer to REQ_UD2).
 */
export function decodeFrame(frame) {
  if (frame.length === 1 && frame[0] === ACK) return { ack: true };
  if (frame[0] !== START_LONG) throw new Error('Not a M-Bus long frame');
  const length = frame[1];
  const body = frame.subarray(4, 4 + length);
  if (frame[4 + length] !== checksum(body)) throw new Error('M-Bus checksum mismatch');
  if (frame[5 + length] !== STOP) throw new Error('M-Bus frame without stop byte');
  const ci = body[2];
  if (ci !== CI_VARIABLE_LSB && ci !== CI_VARIABLE_MSB) {
    throw new Error(`Unsupported M-Bus CI field 0x${ci.toString(16)}`);
  }
  return {
    address: body[1],
    ...decodeVariableData(body.subarray(3), ci === CI_VARIABLE_MSB),
  };
}

/** The instantaneous, current-storage, base-tariff records of a decoded meter. */
export function currentRecords(meter) {
  return meter.records.filter(
    (r) =>
      r.function === 'instantaneous' &&
      r.storage === 0 &&
      r.tariff === 0 &&
      r.subunit === 0 &&
      typeof r.value === 'number',
  );
}

/**
 * Open the gateway, send SND_NKE (the meters answer with an ACK that we
 * ignore) then REQ_UD2, and resolve the decoded answer.
 */
export function readMeter({ host, port, address, timeout = 5000 }) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    let buffer = Buffer.alloc(0);
    let sentRequest = false;
    let settled = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error);
      else resolve(result);
    };
    const timer = setTimeout(
      () => finish(new Error(`No answer from M-Bus address ${address}`)),
      timeout,
    );
    socket.on('error', (error) => finish(error));
    socket.on('connect', () => socket.write(sndNke(address)));
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        const length = frameLength(buffer);
        if (length === -1) return finish(new Error('Invalid M-Bus data received'));
        if (length === 0) return undefined;
        const frame = buffer.subarray(0, length);
        buffer = buffer.subarray(length);
        if (!sentRequest) {
          sentRequest = true;
          socket.write(reqUd2(address));
          continue;
        }
        try {
          const decoded = decodeFrame(frame);
          if (decoded.ack) continue;
          return finish(null, decoded);
        } catch (error) {
          return finish(error);
        }
      }
    });
  });
}
