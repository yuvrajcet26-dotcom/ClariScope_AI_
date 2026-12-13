import { FULL_BRIEF_SECTION_META, type FullProjectBrief } from '../engine/briefBuilder';
import type { AnalysisResult } from '../types/brief';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function generateStatusChartPngDataUrl(confirmed: number, unclear: number, missing: number, domainLabel: string): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 680;
  canvas.height = 240;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Soft ivory background with lavender frame
  ctx.fillStyle = '#FFFDF9';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#DDD6FE';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  // Header band
  ctx.fillStyle = '#F3E8FF';
  ctx.fillRect(6, 6, canvas.width - 12, 42);
  ctx.fillStyle = '#4C1D95';
  ctx.font = 'bold 15px Segoe UI, sans-serif';
  ctx.fillText(`ClariScope AI · Requirement Clarity Breakdown (${domainLabel})`, 20, 32);

  const total = Math.max(1, confirmed + unclear + missing);
  const bars = [
    { label: 'Understood (Confirmed ✓)', value: confirmed, fill: '#10B981', text: '#065F46' },
    { label: 'Needs Double-Check (?)', value: unclear, fill: '#F59E0B', text: '#92400E' },
    { label: 'Still Needed (○)', value: missing, fill: '#3B82F6', text: '#1E40AF' },
  ];

  bars.forEach((b, idx) => {
    const y = 76 + idx * 50;
    ctx.fillStyle = b.text;
    ctx.font = 'bold 13px Segoe UI, sans-serif';
    ctx.fillText(b.label, 22, y + 16);

    const trackX = 240;
    const trackW = 350;
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(trackX, y, trackW, 24);

    const barW = Math.max(b.value > 0 ? 14 : 0, Math.round((b.value / total) * trackW));
    ctx.fillStyle = b.fill;
    ctx.fillRect(trackX, y, barW, 24);

    ctx.fillStyle = '#1F1B2E';
    ctx.font = 'bold 13px Segoe UI, sans-serif';
    ctx.fillText(`${b.value} (${Math.round((b.value / total) * 100)}%)`, trackX + trackW + 12, y + 17);
  });

  return canvas.toDataURL('image/png');
}

function generateBrandBannerPngDataUrl(title: string, domainLabel: string): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 680;
  canvas.height = 110;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, '#F3E8FF');
  grad.addColorStop(0.5, '#FCE7F3');
  grad.addColorStop(1, '#E0F2FE');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#6D28D9';
  ctx.font = 'bold 12px Segoe UI, sans-serif';
  ctx.fillText('CLARISCOPE AI · NOTHING WITHOUT A QUOTE.', 24, 30);

  ctx.fillStyle = '#1F1B2E';
  ctx.font = 'bold 22px Segoe UI, sans-serif';
  ctx.fillText(title.slice(0, 48), 24, 62);

  ctx.fillStyle = '#9D174D';
  ctx.font = 'bold 13px Segoe UI, sans-serif';
  ctx.fillText(`Application Domain: ${domainLabel}   |   Contact: patilwork4@gmail.com   |   +91 7262039577`, 24, 88);

  return canvas.toDataURL('image/png');
}

export function buildColoredReportHtml(
  analysis: AnalysisResult,
  brief: FullProjectBrief,
  checklist: Array<{ text: string; checked: boolean; sourceLabel?: string }>,
  forWord = false,
): string {
  const confirmed = analysis.items.filter((i) => i.status === 'confirmed');
  const unclear = analysis.items.filter((i) => i.status === 'unclear');
  const missing = analysis.items.filter((i) => i.status === 'missing');
  const domainLabel = analysis.domainLabel || 'Custom Application';
  const title = (brief.overview || '').slice(0, 64) || 'ClariScope AI Project Requirement Specification';

  const bannerPng = generateBrandBannerPngDataUrl(title, domainLabel);
  const chartPng = generateStatusChartPngDataUrl(confirmed.length, unclear.length, missing.length, domainLabel);

  const briefRowsHtml = FULL_BRIEF_SECTION_META.map(
    (sec) => `
      <tr>
        <td style="padding:10px 12px;border:1px solid #E9E2F5;background:#F3E8FF;font-weight:700;color:#4C1D95;width:32%;vertical-align:top;">
          ${sec.number}. ${escapeHtml(sec.label)}
        </td>
        <td style="padding:10px 12px;border:1px solid #E9E2F5;background:#FFFFFF;color:#1F1B2E;white-space:pre-wrap;">
          ${escapeHtml(brief[sec.key] || 'To be confirmed')}
        </td>
      </tr>`,
  ).join('');

  const reqRowsHtml = analysis.items
    .map((item) => {
      const badgeBg =
        item.status === 'confirmed' ? '#DCFCE7' : item.status === 'unclear' ? '#FEF9C3' : '#DBEAFE';
      const badgeText =
        item.status === 'confirmed' ? '#166534' : item.status === 'unclear' ? '#854D0E' : '#1E40AF';
      const label =
        item.status === 'confirmed'
          ? 'Understood ✓'
          : item.status === 'unclear'
            ? 'Needs Double-Check ?'
            : 'Still Needed ○';
      return `
        <tr>
          <td style="padding:8px 10px;border:1px solid #E9E2F5;background:${badgeBg};color:${badgeText};font-weight:700;width:18%;">
            ${label}
          </td>
          <td style="padding:8px 10px;border:1px solid #E9E2F5;font-weight:600;color:#1F1B2E;">
            ${escapeHtml(item.label)}
          </td>
          <td style="padding:8px 10px;border:1px solid #E9E2F5;color:#4C4563;">
            ${item.quote ? `“${escapeHtml(item.quote)}”` : 'To be confirmed'}
          </td>
        </tr>`;
    })
    .join('');

  const checklistHtml = checklist
    .map(
      (c) => `
      <li style="margin:6px 0;color:#1F1B2E;">
        <span style="color:${c.checked ? '#059669' : '#6D28D9'};font-weight:700;">${c.checked ? '☑' : '☐'}</span>
        ${escapeHtml(c.text)}
      </li>`,
    )
    .join('');

  const xmlnsAttrs = forWord
    ? `xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"`
    : `lang="en"`;

  return `<!DOCTYPE html>
<html ${xmlnsAttrs}>
<head>
  <meta charset="utf-8" />
  <title>ClariScope AI Official Colored Report</title>
  <style>
    @page { size: A4; margin: 16mm; }
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      background: #FFFDF9;
      color: #1F1B2E;
      margin: 0;
      padding: 24px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    h1 { color: #4C1D95; border-bottom: 3px solid #DDD6FE; padding-bottom: 6px; font-size: 20px; margin-top: 22px; }
    h2 { color: #9D174D; font-size: 16px; margin-top: 18px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; }
  </style>
</head>
<body>
  ${bannerPng ? `<div style="text-align:center;margin-bottom:14px;"><img src="${bannerPng}" alt="ClariScope AI Banner" style="max-width:100%;height:auto;border-radius:12px;" /></div>` : ''}

  <div style="background:#FAF5FF;border:1px solid #DDD6FE;border-radius:10px;padding:12px 16px;margin-bottom:16px;">
    <strong style="color:#6D28D9;">1. Executive Summary &amp; Original Request</strong>
    <p style="margin:6px 0 0;color:#332E47;font-size:13px;">${escapeHtml(analysis.sourceText)}</p>
  </div>

  <h1>2. Visual Requirement Clarity Chart</h1>
  ${chartPng ? `<div style="text-align:center;margin:10px 0;"><img src="${chartPng}" alt="ClariScope AI Clarity Chart" style="max-width:100%;height:auto;border-radius:10px;" /></div>` : ''}

  <h1>3. Quote-Locked Requirements Breakdown</h1>
  <table>
    <thead>
      <tr>
        <th style="padding:9px 10px;background:#6D28D9;color:#FFFFFF;text-align:left;">Status</th>
        <th style="padding:9px 10px;background:#6D28D9;color:#FFFFFF;text-align:left;">Requirement / Decision</th>
        <th style="padding:9px 10px;background:#6D28D9;color:#FFFFFF;text-align:left;">Exact Supporting Quote</th>
      </tr>
    </thead>
    <tbody>${reqRowsHtml}</tbody>
  </table>

  <h1>4. Complete 13-Section Project Specification</h1>
  <table>${briefRowsHtml}</table>

  <h1>5. Project Deliverables Checklist</h1>
  <ul style="background:#ECFDF5;border:1px solid #6EE7B7;border-radius:10px;padding:14px 24px;list-style:none;">
    ${checklistHtml}
  </ul>

  <div style="margin-top:24px;padding:12px 16px;background:#F3E8FF;border-radius:10px;font-size:11px;color:#4C1D95;text-align:center;">
    Generated by <strong>ClariScope AI</strong> ("Nothing Without a Quote.") · Official Support: patilwork4@gmail.com · +91 7262039577 · ${new Date().toLocaleDateString()}
  </div>
</body>
</html>`;
}

export function openColoredPdfReport(
  analysis: AnalysisResult,
  brief: FullProjectBrief,
  checklist: Array<{ text: string; checked: boolean; sourceLabel?: string }>,
): void {
  const html = buildColoredReportHtml(analysis, brief, checklist, false);
  const win = window.open('', '_blank', 'width=960,height=800');
  if (!win) {
    window.print();
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  window.setTimeout(() => {
    win.print();
  }, 300);
}

export function downloadColoredWordReport(
  analysis: AnalysisResult,
  brief: FullProjectBrief,
  checklist: Array<{ text: string; checked: boolean; sourceLabel?: string }>,
): void {
  const html = buildColoredReportHtml(analysis, brief, checklist, true);
  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ClariScopeAI-${(analysis.domainLabel || 'Project').replace(/[^A-Za-z0-9]+/g, '-')}-Report.doc`;
  a.click();
  URL.revokeObjectURL(url);
}
