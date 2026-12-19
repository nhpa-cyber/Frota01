import { formatDuration, formatKm, formatLiters } from '../../shared/comparison.ts';
import { formatPlateDisplay, isMercosulPlate } from '../../shared/plates.ts';
import type { FieldMatchStatus, FuelRecord } from '../types.ts';

function statusLabel(status: FieldMatchStatus): string {
  if (status === 'match') return 'CONFERIDO';
  if (status === 'mismatch') return 'DIVERGENTE';
  if (status === 'unreadable') return 'REVISÃO MANUAL';
  return 'PENDENTE';
}

export function formatRecordDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildWhatsAppDescription(record: FuelRecord): string {
  const plate = formatPlateDisplay(record.plate);
  const lines: string[] = [
    `Motorista: ${record.driverName}`,
    `Km: ${formatKm(record.kmTyped)}`,
    `Litragem: ${formatLiters(record.litersTyped)}`,
    `Placa: ${plate}`,
  ];

  if (record.startTime) {
    lines.push(`Início: ${record.startTime}`);
  }
  if (record.endTime) {
    lines.push(`Final: ${record.endTime}`);
  }

  return lines.join('\n');
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.clip();

  const imgRatio = img.width / img.height;
  const boxRatio = w / h;
  let drawW = w;
  let drawH = h;
  let offsetX = x;
  let offsetY = y;

  if (imgRatio > boxRatio) {
    drawW = h * imgRatio;
    offsetX = x - (drawW - w) / 2;
  } else {
    drawH = w / imgRatio;
    offsetY = y - (drawH - h) / 2;
  }

  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  ctx.restore();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

/**
 * Generates a high-resolution shareable PNG receipt ("Print do Registro")
 * containing both photos, typed vs. photo-read comparison, and metadata.
 */
export async function generateReceiptPng(
  record: FuelRecord,
  kmPhotoUrl: string | null,
  litersPhotoUrl: string | null
): Promise<string> {
  const W = 1080;
  const hasObs = Boolean(record.observation);
  const hasPrevAlert = record.kmBelowPrevious && record.previousKm !== null;
  const H = 1258 + (hasObs ? 88 : 0) + (hasPrevAlert ? 56 : 0);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas não disponível.');

  const [kmImg, litersImg] = await Promise.all([
    kmPhotoUrl ? loadImage(kmPhotoUrl) : Promise.resolve(null),
    litersPhotoUrl ? loadImage(litersPhotoUrl) : Promise.resolve(null),
  ]);

  // Background
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, W, H);

  // Outer card
  const pad = 40;
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 24);
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.stroke();

  const innerX = pad + 44;
  const innerW = W - (pad + 44) * 2;

  // Plate & Driver section
  let y = pad + 48;
  // Draw Brazilian plate miniature
  const plateW = 280;
  const plateH = 104;
  const mercosul = isMercosulPlate(record.plate);
  ctx.fillStyle = mercosul ? '#FFFFFF' : '#E2E8F0';
  drawRoundedRect(ctx, innerX, y, plateW, plateH, 10);
  ctx.fill();
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Top bar of plate
  ctx.fillStyle = mercosul ? '#1D4ED8' : '#334155';
  drawRoundedRect(ctx, innerX + 1.5, y + 1.5, plateW - 3, 28, 8);
  ctx.fill();
  ctx.fillRect(innerX + 1.5, y + 18, plateW - 3, 12);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 13px "DM Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(mercosul ? 'BRASIL' : 'FROTA', innerX + plateW / 2, y + 21);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 40px "JetBrains Mono", monospace';
  ctx.fillText(formatPlateDisplay(record.plate), innerX + plateW / 2, y + 80);
  ctx.textAlign = 'left';

  // Driver & operator info right of plate
  const infoX = innerX + plateW + 38;
  ctx.fillStyle = '#64748B';
  ctx.font = '600 16px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Motorista', infoX, y + 24);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(record.driverName.slice(0, 28), infoX, y + 58);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 18px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    `Registrado por ${record.operatorName} (${record.operatorRole === 'admin' ? 'Administrador' : 'Manobrista'})`,
    infoX,
    y + 92
  );

  // Comparison table
  y += 156;
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Comparativo: Digitado x Leitura da Foto', innerX, y);

  y += 20;
  const colItem = innerX + 20;
  const colTyped = innerX + 260;
  const colDetected = innerX + 490;
  const colDiff = innerX + 720;

  // Table header
  ctx.fillStyle = '#F1F5F9';
  drawRoundedRect(ctx, innerX, y, innerW, 46, 8);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.font = '600 16px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Medição', colItem, y + 29);
  ctx.fillText('Digitado', colTyped, y + 29);
  ctx.fillText('Lido na foto', colDetected, y + 29);
  ctx.fillText('Resultado', colDiff, y + 29);

  // Row 1: KM
  y += 46;
  const rowH = 74;
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(innerX, y + rowH);
  ctx.lineTo(innerX + innerW, y + rowH);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = '600 20px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Quilometragem', colItem, y + 44);
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(formatKm(record.kmTyped), colTyped, y + 44);
  ctx.fillStyle = record.kmDetected !== null ? '#0F172A' : '#94A3B8';
  ctx.fillText(formatKm(record.kmDetected), colDetected, y + 44);

  const kmColor =
    record.kmStatus === 'match'
      ? '#059669'
      : record.kmStatus === 'mismatch'
        ? '#B45309'
        : '#64748B';
  ctx.fillStyle = kmColor;
  ctx.font = '700 18px "DM Sans", system-ui, sans-serif';
  ctx.fillText(statusLabel(record.kmStatus), colDiff, y + 36);
  ctx.font = '500 15px "JetBrains Mono", monospace';
  const kmDiffSub =
    record.kmDiff === null
      ? 'sem leitura'
      : record.kmDiff === 0
        ? 'dif: 0 km'
        : `dif: ${record.kmDiff > 0 ? '+' : ''}${record.kmDiff.toLocaleString('pt-BR')} km`;
  ctx.fillText(kmDiffSub, colDiff, y + 58);

  // Row 2: Liters
  y += rowH;
  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(innerX, y + rowH);
  ctx.lineTo(innerX + innerW, y + rowH);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = '600 20px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Litragem', colItem, y + 44);
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(formatLiters(record.litersTyped), colTyped, y + 44);
  ctx.fillStyle = record.litersDetected !== null ? '#0F172A' : '#94A3B8';
  ctx.fillText(formatLiters(record.litersDetected), colDetected, y + 44);

  const litColor =
    record.litersStatus === 'match'
      ? '#059669'
      : record.litersStatus === 'mismatch'
        ? '#B45309'
        : '#64748B';
  ctx.fillStyle = litColor;
  ctx.font = '700 18px "DM Sans", system-ui, sans-serif';
  ctx.fillText(statusLabel(record.litersStatus), colDiff, y + 36);
  ctx.font = '500 15px "JetBrains Mono", monospace';
  const litDiffSub =
    record.litersDiff === null
      ? 'sem leitura'
      : `dif: ${record.litersDiff > 0 ? '+' : ''}${record.litersDiff.toFixed(2).replace('.', ',')} L`;
  ctx.fillText(litDiffSub, colDiff, y + 58);

  // Row 3: Hora de início e Hora final
  y += rowH;
  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(innerX, y + rowH);
  ctx.lineTo(innerX + innerW, y + rowH);
  ctx.stroke();

  const durationText = formatDuration(record.startTime, record.endTime);
  ctx.fillStyle = '#0F172A';
  ctx.font = '600 20px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Horário', colItem, y + 44);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 13px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Início', colTyped, y + 24);
  ctx.fillStyle = record.startTime ? '#0F172A' : '#94A3B8';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(record.startTime ?? '—', colTyped, y + 52);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 13px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Final', colDetected, y + 24);
  ctx.fillStyle = record.endTime ? '#0F172A' : '#94A3B8';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(record.endTime ?? '—', colDetected, y + 52);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 13px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Duração', colDiff, y + 24);
  ctx.fillStyle = durationText ? '#0F172A' : '#94A3B8';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(durationText || '—', colDiff, y + 52);

  y += rowH + 22;

  if (hasPrevAlert && record.previousKm !== null) {
    ctx.fillStyle = '#FEF2F2';
    drawRoundedRect(ctx, innerX, y, innerW, 42, 8);
    ctx.fill();
    ctx.fillStyle = '#991B1B';
    ctx.font = '600 17px "DM Sans", system-ui, sans-serif';
    ctx.fillText(
      `Alerta: KM informado (${formatKm(record.kmTyped)}) é menor que o último registro (${formatKm(record.previousKm)}).`,
      innerX + 18,
      y + 27
    );
    y += 56;
  }

  // Photos section
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Fotos de Comprovação', innerX, y + 16);
  y += 34;

  const photoGap = 24;
  const photoW = (innerW - photoGap) / 2;
  const photoH = 440;

  const photoSpecs: Array<{
    title: string;
    subtitle: string;
    img: HTMLImageElement | null;
    x: number;
  }> = [
    {
      title: 'Foto do KM (Hodômetro)',
      subtitle: `Digitado: ${formatKm(record.kmTyped)} · Foto: ${formatKm(record.kmDetected)}`,
      img: kmImg,
      x: innerX,
    },
    {
      title: 'Foto da Litragem (Bomba)',
      subtitle: `Digitado: ${formatLiters(record.litersTyped)} · Foto: ${formatLiters(record.litersDetected)}`,
      img: litersImg,
      x: innerX + photoW + photoGap,
    },
  ];

  for (const spec of photoSpecs) {
    ctx.fillStyle = '#F1F5F9';
    drawRoundedRect(ctx, spec.x, y, photoW, photoH, 14);
    ctx.fill();

    if (spec.img) {
      drawImageCover(ctx, spec.img, spec.x, y, photoW, photoH, 14);
    } else {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 20px "DM Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Imagem indisponível', spec.x + photoW / 2, y + photoH / 2);
      ctx.textAlign = 'left';
    }

    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, spec.x, y, photoW, photoH, 14);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 18px "DM Sans", system-ui, sans-serif';
    ctx.fillText(spec.title, spec.x + 4, y + photoH + 30);

    ctx.fillStyle = '#475569';
    ctx.font = '500 15px "JetBrains Mono", monospace';
    ctx.fillText(spec.subtitle, spec.x + 4, y + photoH + 56);
  }

  y += photoH + 88;

  if (hasObs) {
    ctx.fillStyle = '#F8FAFC';
    drawRoundedRect(ctx, innerX, y, innerW, 74, 10);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '600 15px "DM Sans", system-ui, sans-serif';
    ctx.fillText('Observação:', innerX + 18, y + 26);

    ctx.fillStyle = '#0F172A';
    ctx.font = '400 17px "DM Sans", system-ui, sans-serif';
    const lines = wrapText(ctx, record.observation, innerW - 36, 2);
    lines.forEach((line, idx) => {
      ctx.fillText(line, innerX + 18, y + 50 + idx * 20);
    });
  }

  // Footer
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 15px "DM Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    'PostoControle · Registro gerado automaticamente com conferência visual de hodômetro e bomba',
    W / 2,
    H - pad - 42
  );
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

export function dataUrlToFile(dataUrl: string, filename: string): File {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = /data:(.*?);base64/.exec(header || '');
  const mime = mimeMatch?.[1] || 'image/png';
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], filename, { type: mime });
}
