import { checksum } from '../src/mbus.js';

// A real-shaped REQ_UD2 answer: electricity meter ABC 12345678, 12.34 kWh,
// 1500 W, 230 V, plus a storage-1 energy record (history, must be ignored).
export function sampleFrame(address = 1, serial = [0x78, 0x56, 0x34, 0x12]) {
  const data = [
    ...serial,
    0x43,
    0x04, // manufacturer "ABC"
    0x01, // version
    0x02, // medium: electricity
    0x05, // access number
    0x00, // status
    0x00,
    0x00, // signature
    0x0c,
    0x04,
    0x34,
    0x12,
    0x00,
    0x00, // energy 1234 x 10 Wh
    0x04,
    0x2b,
    0xdc,
    0x05,
    0x00,
    0x00, // power 1500 W
    0x02,
    0xfd,
    0x49,
    0xe6,
    0x00, // voltage 230 V
    0x4c,
    0x04,
    0x99,
    0x99,
    0x00,
    0x00, // energy at storage 1
    0x2f,
    0x2f,
  ];
  const body = [0x08, address, 0x72, ...data];
  return Buffer.from([0x68, body.length, body.length, 0x68, ...body, checksum(body), 0x16]);
}
