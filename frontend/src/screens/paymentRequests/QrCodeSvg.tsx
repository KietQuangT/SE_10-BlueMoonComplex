import React, { useMemo } from 'react';
import { buildQrSvgData } from '../../lib/qrSvg';

interface QrCodeSvgProps {
  payload: string;
  notice?: string;
}

export function QrCodeSvg({ payload, notice = 'MÔ PHỎNG' }: QrCodeSvgProps): React.ReactElement {
  const qr = useMemo(() => buildQrSvgData(payload), [payload]);

  return (
    <div className="v223-qr-paper">
      <svg
        role="img"
        aria-label="Mã QR mô phỏng, không phải mã chuyển tiền thật"
        viewBox={`0 0 ${qr.viewBoxSize} ${qr.viewBoxSize}`}
        shapeRendering="crispEdges"
      >
        <rect width="100%" height="100%" fill="#ffffff" />
        <path d={qr.path} fill="#111820" />
      </svg>
      <strong>{notice}</strong>
      <small>Không phải mã chuyển tiền</small>
    </div>
  );
}
