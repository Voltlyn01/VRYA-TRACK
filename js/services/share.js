// Achievement Share Card Generator (Royal Red + Gold + Black + Blue Palette, Privacy-First)

export function generateShareCardDataUrl({
  title,
  metric,
  subtitle,
  dateLabel,
  displayName = '',
  theme = 'dark'
}) {
  const canvas = document.createElement('canvas');
  canvas.width = 880;
  canvas.height = 460;
  const ctx = canvas.getContext('2d');

  const isDark = theme !== 'light';
  const bg = isDark ? '#080A0F' : '#F8F6F2';
  const surface = isDark ? '#171B25' : '#FFFFFF';
  const border = isDark ? '#34303A' : '#CFC7BA';
  const textPrimary = isDark ? '#F7F4EF' : '#141216';
  const textSecondary = isDark ? '#C2C0C0' : '#4B4650';
  const accent = isDark ? '#D6AA42' : '#A51F35';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const pad = 36;
  const cardW = canvas.width - pad * 2;
  const cardH = canvas.height - pad * 2;
  ctx.fillStyle = surface;
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  roundRect(ctx, pad, pad, cardW, cardH, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accent;
  roundRect(ctx, pad + 36, pad + 36, 48, 5, 3);
  ctx.fill();

  ctx.fillStyle = textSecondary;
  ctx.font = '600 15px Inter, -apple-system, sans-serif';
  ctx.fillText('VYRA TRACK  ·  PERSONAL PROGRESS', pad + 36, pad + 72);

  ctx.fillStyle = textPrimary;
  ctx.font = '700 34px Inter, -apple-system, sans-serif';
  ctx.fillText(truncateText(title, 36), pad + 36, pad + 140);

  ctx.fillStyle = accent;
  ctx.font = '700 54px Inter, -apple-system, sans-serif';
  ctx.fillText(String(metric), pad + 36, pad + 225);

  ctx.fillStyle = textSecondary;
  ctx.font = '400 20px Inter, -apple-system, sans-serif';
  ctx.fillText(truncateText(subtitle || '', 58), pad + 36, pad + 275);

  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad + 36, pad + cardH - 72);
  ctx.lineTo(pad + cardW - 36, pad + cardH - 72);
  ctx.stroke();

  ctx.fillStyle = textSecondary;
  ctx.font = '500 16px Inter, -apple-system, sans-serif';
  const leftText = displayName ? `${displayName}  ·  ${dateLabel}` : dateLabel;
  ctx.fillText(leftText, pad + 36, pad + cardH - 34);

  ctx.textAlign = 'right';
  ctx.fillText('Verified Personal Milestone', pad + cardW - 36, pad + cardH - 34);

  return canvas.toDataURL('image/png');
}

function truncateText(text, max) {
  if (!text) return '';
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function downloadPngDataUrl(dataUrl, filename = 'vyra-track-achievement.png') {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function shareAchievementNative({ title, text, dataUrl }) {
  if (!navigator.share) return false;
  try {
    if (dataUrl && navigator.canShare) {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], 'vyra-track-achievement.png', { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ title, text, files: [file] });
        return true;
      }
    }
    await navigator.share({ title, text });
    return true;
  } catch {
    return false;
  }
}
