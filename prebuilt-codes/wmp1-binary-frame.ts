/**
 * WMP1 24-Byte Big-Endian Binary Frame Encoder & Decoder
 *
 * Wire Layout (24-byte header + N-byte payload):
 *   Offset  Size  Type     Field
 *   ------  ----  -------  -----------------------------------------
 *   0       4     uint32   Magic bytes: "WMP1" (0x574D5031)
 *   4       2     uint16   fileId (0..65535)
 *   6       2     uint16   flags bitmask (compressed / encrypted / eof)
 *   8       8     uint64   byte offset (BigInt, big-endian, >4 GiB safe)
 *   16      4     uint32   payloadLength (bytes)
 *   20      4     uint32   payload CRC32 (IEEE 802.3)
 *   24      N     bytes    payload
 */

export const WMP1_MAGIC = 0x574d5031; // ASCII "WMP1"
export const WMP1_HEADER_BYTES = 24;

export const WMP1_FLAGS = {
  NONE: 0x0000,
  COMPRESSED: 0x0001,
  ENCRYPTED: 0x0002,
  FINAL_CHUNK: 0x0004,
} as const;

export interface Wmp1Frame {
  fileId: number;
  flags: number;
  offset: bigint;
  crc32: number;
  payload: Uint8Array;
}

// Precomputed IEEE 802.3 CRC32 table (polynomial 0xEDB88320)
const CRC32_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/**
 * Computes unsigned 32-bit IEEE 802.3 CRC32 over a byte slice.
 */
export function computeCrc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Encodes a payload and metadata into a 24-byte big-endian WMP1 binary frame.
 */
export function encodeWmp1Frame(
  fileId: number,
  offset: bigint,
  payload: Uint8Array,
  flags: number = WMP1_FLAGS.NONE
): ArrayBuffer {
  if (!Number.isInteger(fileId) || fileId < 0 || fileId > 0xffff) {
    throw new RangeError(`fileId must be a uint16 (0..65535), got ${fileId}`);
  }
  if (!Number.isInteger(flags) || flags < 0 || flags > 0xffff) {
    throw new RangeError(`flags must be a uint16 (0..65535), got ${flags}`);
  }
  if (offset < 0n || offset > 0xffffffffffffffffn) {
    throw new RangeError(`offset must be a uint64 BigInt, got ${offset.toString()}`);
  }

  const buffer = new ArrayBuffer(WMP1_HEADER_BYTES + payload.byteLength);
  const view = new DataView(buffer);
  const checksum = computeCrc32(payload);

  view.setUint32(0, WMP1_MAGIC, false);
  view.setUint16(4, fileId, false);
  view.setUint16(6, flags, false);
  view.setBigUint64(8, offset, false);
  view.setUint32(16, payload.byteLength, false);
  view.setUint32(20, checksum, false);

  new Uint8Array(buffer, WMP1_HEADER_BYTES).set(payload);
  return buffer;
}

/**
 * Decodes a WMP1 binary frame and optionally verifies its CRC32 checksum.
 */
export function decodeWmp1Frame(
  input: ArrayBuffer | Uint8Array,
  verifyCrc = true
): Wmp1Frame {
  const bytes =
    input instanceof Uint8Array
      ? input
      : new Uint8Array(input);

  if (bytes.byteLength < WMP1_HEADER_BYTES) {
    throw new Error(
      `WMP1 frame too short: expected at least ${WMP1_HEADER_BYTES} bytes, got ${bytes.byteLength}`
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, false);
  if (magic !== WMP1_MAGIC) {
    throw new Error(`Invalid WMP1 magic header: 0x${magic.toString(16).toUpperCase()}`);
  }

  const fileId = view.getUint16(4, false);
  const flags = view.getUint16(6, false);
  const offset = view.getBigUint64(8, false);
  const payloadLength = view.getUint32(16, false);
  const crc32 = view.getUint32(20, false);

  const actualPayloadBytes = bytes.byteLength - WMP1_HEADER_BYTES;
  if (actualPayloadBytes !== payloadLength) {
    throw new Error(
      `WMP1 payload length mismatch: header declares ${payloadLength} bytes, frame contains ${actualPayloadBytes}`
    );
  }

  const payload = bytes.subarray(WMP1_HEADER_BYTES, WMP1_HEADER_BYTES + payloadLength);

  if (verifyCrc) {
    const computed = computeCrc32(payload);
    if (computed !== crc32) {
      throw new Error(
        `WMP1 CRC32 mismatch: expected 0x${crc32.toString(16)}, computed 0x${computed.toString(16)}`
      );
    }
  }

  return { fileId, flags, offset, crc32, payload };
}
