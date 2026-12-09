import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import {
  checksum,
  currentRecords,
  decodeFrame,
  frameLength,
  readMeter,
  reqUd2,
  sndNke,
} from '../src/mbus.js';
import { sampleFrame } from './helpers.js';

test('the master frames are well formed', () => {
  assert.deepEqual([...sndNke(5)], [0x10, 0x40, 0x05, 0x45, 0x16]);
  assert.deepEqual([...reqUd2(5)], [0x10, 0x5b, 0x05, 0x60, 0x16]);
  assert.equal(checksum([0xff, 0x02]), 0x01, 'modulo 256');
});

test('frameLength waits for a full frame and rejects garbage', () => {
  const frame = sampleFrame();
  assert.equal(frameLength(frame), frame.length);
  assert.equal(frameLength(frame.subarray(0, 10)), 0);
  assert.equal(frameLength(Buffer.from([0xe5])), 1);
  assert.equal(frameLength(Buffer.from([0x42])), -1);
});

test('decodeFrame decodes the header and the records', () => {
  const meter = decodeFrame(sampleFrame(7));
  assert.equal(meter.address, 7);
  assert.equal(meter.id, '12345678');
  assert.equal(meter.manufacturer, 'ABC');
  assert.equal(meter.medium, 'electricity');
  const energy = meter.records.find((r) => r.quantity === 'energy' && r.storage === 0);
  assert.deepEqual([energy.value, energy.unit], [12340, 'Wh']);
  const voltage = meter.records.find((r) => r.quantity === 'voltage');
  assert.equal(voltage.value, 230);
  assert.equal(meter.records.filter((r) => r.storage === 1).length, 1);
});

test('currentRecords keeps the instantaneous storage-0 numeric records', () => {
  const records = currentRecords(decodeFrame(sampleFrame()));
  assert.deepEqual(records.map((r) => r.quantity).sort(), ['energy', 'power', 'voltage']);
});

test('decodeFrame refuses a corrupted frame', () => {
  const frame = sampleFrame();
  frame[10] ^= 0xff;
  assert.throws(() => decodeFrame(frame), /checksum/);
});

test('decodeFrame refuses a truncated record', () => {
  const frame = sampleFrame();
  // Cut the payload in the middle of the first record, fixing the framing.
  const body = [...frame.subarray(4, 4 + 15 + 3)];
  const cut = Buffer.from([0x68, body.length, body.length, 0x68, ...body, checksum(body), 0x16]);
  assert.throws(() => decodeFrame(cut), /Truncated/);
});

test('readMeter does SND_NKE then REQ_UD2 against a gateway', async () => {
  const received = [];
  const server = net.createServer((socket) => {
    socket.on('data', (chunk) => {
      received.push(Buffer.from(chunk));
      if (chunk[1] === 0x40) socket.write(Buffer.from([0xe5]));
      else if (chunk[1] === 0x5b) socket.write(sampleFrame(chunk[2]));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const meter = await readMeter({
      host: '127.0.0.1',
      port: server.address().port,
      address: 3,
      timeout: 2000,
    });
    assert.equal(meter.address, 3);
    assert.deepEqual(
      received.map((b) => b[1]),
      [0x40, 0x5b],
    );
  } finally {
    server.close();
  }
});

test('readMeter times out when the meter stays silent', async () => {
  const server = net.createServer(() => {});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await assert.rejects(
      readMeter({ host: '127.0.0.1', port: server.address().port, address: 9, timeout: 100 }),
      /No answer/,
    );
  } finally {
    server.close();
  }
});
