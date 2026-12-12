import QRCode from 'qrcode';

export interface QrSvgData {
  moduleCount: number;
  quietZone: number;
  viewBoxSize: number;
  path: string;
}

const QUIET_ZONE_MODULES = 4;

/**
 * Encodes an exact server-provided QR payload into a deterministic SVG path.
 * Uses explicit UTF-8 byte segments so Vietnamese characters (e.g. "MÔ PHỎNG")
 * encode losslessly without SJIS fallback or string corruption.
 */
export function buildQrSvgData(payload: string): QrSvgData {
  const bytes = new TextEncoder().encode(payload);
  const qr = QRCode.create([{ data: bytes, mode: 'byte' }], {
    errorCorrectionLevel: 'M',
  });
  const moduleCount = qr.modules.size;
  const parts: string[] = [];

  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (qr.modules.get(row, col)) {
        parts.push(`M${col + QUIET_ZONE_MODULES} ${row + QUIET_ZONE_MODULES}h1v1h-1z`);
      }
    }
  }

  return {
    moduleCount,
    quietZone: QUIET_ZONE_MODULES,
    viewBoxSize: moduleCount + QUIET_ZONE_MODULES * 2,
    path: parts.join(''),
  };
}
