import { jsPDF } from 'jspdf';
import type { DailyMilkRecord, FarmerProfile, MonthlyMilkSummary } from '../types';

export function downloadMonthlyStatementPDF(
  farmer: FarmerProfile,
  monthLabel: string,
  summary: MonthlyMilkSummary | undefined,
  records: DailyMilkRecord[]
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(46, 125, 50);
  doc.rect(0, 0, pageWidth, 82, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.text('KsheeraSetu — Monthly Milk Statement', 40, 38);
  doc.setFontSize(10);
  doc.text(`Karnataka Dairy Procurement Network  |  Statement Period: ${monthLabel}`, 40, 60);

  // Farmer Details
  doc.setTextColor(20, 40, 23);
  doc.setFontSize(11);
  doc.text(`Farmer Name: ${farmer.full_name}`, 40, 112);
  doc.text(`Farmer ID: ${farmer.farmer_id}`, 40, 130);
  doc.text(`Village / District: ${farmer.village}, ${farmer.district} (${farmer.pin_code})`, 40, 148);
  doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')}`, 400, 112);

  // Summary Strip
  doc.setFillColor(239, 246, 236);
  doc.roundedRect(40, 168, pageWidth - 80, 58, 6, 6, 'F');
  doc.setFontSize(9);
  doc.setTextColor(70, 95, 74);
  doc.text('TOTAL MILK', 56, 188);
  doc.text('AVG FAT', 180, 188);
  doc.text('AVG SNF', 280, 188);
  doc.text('DAYS', 380, 188);
  doc.text('TOTAL EARNINGS', 450, 188);

  doc.setFontSize(13);
  doc.setTextColor(20, 40, 23);
  doc.text(`${summary?.total_litres?.toFixed(2) || '0.00'} L`, 56, 210);
  doc.text(`${summary?.avg_fat?.toFixed(2) || '0.00'} %`, 180, 210);
  doc.text(`${summary?.avg_snf?.toFixed(2) || '0.00'} %`, 280, 210);
  doc.text(`${summary?.collection_days || 0}`, 380, 210);
  doc.text(`INR ${summary?.total_payment?.toFixed(2) || '0.00'}`, 450, 210);

  // Table header
  let y = 252;
  doc.setFillColor(220, 232, 216);
  doc.rect(40, y, pageWidth - 80, 22, 'F');
  doc.setFontSize(9);
  doc.setTextColor(20, 40, 23);
  doc.text('Date', 48, y + 14);
  doc.text('Shift', 124, y + 14);
  doc.text('Litres', 184, y + 14);
  doc.text('FAT%', 242, y + 14);
  doc.text('SNF%', 296, y + 14);
  doc.text('Rate/L', 350, y + 14);
  doc.text('Incentive', 416, y + 14);
  doc.text('Final (INR)', 484, y + 14);

  y += 28;
  doc.setFontSize(9);
  for (const r of records) {
    if (y > 780) {
      doc.addPage();
      y = 48;
    }
    doc.text(r.date, 48, y);
    doc.text(r.shift === 'morning' ? 'Morning' : 'Evening', 124, y);
    doc.text(r.litres.toFixed(2), 184, y);
    doc.text(r.fat.toFixed(1), 242, y);
    doc.text(r.snf.toFixed(1), 296, y);
    doc.text(r.price_per_litre.toFixed(2), 350, y);
    doc.text(r.total_incentive.toFixed(2), 416, y);
    doc.text(r.final_payment.toFixed(2), 484, y);
    doc.setDrawColor(232, 240, 230);
    doc.line(40, y + 5, pageWidth - 40, y + 5);
    y += 18;
  }

  doc.save(`KsheeraSetu_${farmer.farmer_id}_${monthLabel}.pdf`);
}

export function downloadMonthlyStatementImage(
  farmer: FarmerProfile,
  monthLabel: string,
  summary: MonthlyMilkSummary | undefined
) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 680;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  ctx.fillStyle = '#F8FBF6';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header
  ctx.fillStyle = '#2E7D32';
  ctx.fillRect(0, 0, canvas.width, 136);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('KsheeraSetu — Monthly Milk Statement', 48, 62);
  ctx.font = '20px sans-serif';
  ctx.fillStyle = '#D7F5D4';
  ctx.fillText(`Statement Period: ${monthLabel}  |  Karnataka Dairy Network`, 48, 102);

  // Farmer block
  ctx.fillStyle = '#142817';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(farmer.full_name, 48, 196);
  ctx.font = '20px monospace';
  ctx.fillStyle = '#2E7D32';
  ctx.fillText(`Farmer ID: ${farmer.farmer_id}`, 48, 232);
  ctx.font = '20px sans-serif';
  ctx.fillStyle = '#4B634E';
  ctx.fillText(`${farmer.village}, ${farmer.district} — ${farmer.pin_code}`, 48, 266);

  // Metric Boxes
  const metrics = [
    { label: 'TOTAL MILK', value: `${summary?.total_litres.toFixed(1) || '0.0'} L` },
    { label: 'AVG FAT', value: `${summary?.avg_fat.toFixed(2) || '0.00'} %` },
    { label: 'AVG SNF', value: `${summary?.avg_snf.toFixed(2) || '0.00'} %` },
    { label: 'TOTAL PAYMENT', value: `₹${summary?.total_payment.toLocaleString('en-IN') || '0'}` },
  ];

  metrics.forEach((m, i) => {
    const x = 48 + i * 248;
    const y = 316;
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#DCE8D8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, 228, 160, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#567059';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(m.label, x + 22, y + 48);

    ctx.fillStyle = i === 3 ? '#2E7D32' : '#142817';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(m.value, x + 22, y + 108);
  });

  // Best day & footer
  ctx.fillStyle = '#EFF6EC';
  ctx.beginPath();
  ctx.roundRect(48, 512, 984, 96, 16);
  ctx.fill();
  ctx.fillStyle = '#142817';
  ctx.font = '20px sans-serif';
  ctx.fillText(
    `Active Collection Days: ${summary?.collection_days || 0}   |   Best Day: ${
      summary?.best_day_date || '-'
    } (${summary?.best_day_litres?.toFixed(1) || '0'} L)`,
    74,
    568
  );

  const link = document.createElement('a');
  link.download = `KsheeraSetu_${farmer.farmer_id}_${monthLabel}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function safeCsv(v: unknown): string {
  const s = String(v ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(neutralized) ? `"${neutralized.replace(/"/g, '""')}"` : neutralized;
}

export function downloadFarmerRecordsCSV(farmer: FarmerProfile, records: DailyMilkRecord[]) {
  const headers = [
    'Date',
    'Shift',
    'Litres',
    'FAT %',
    'SNF %',
    'Rate/L (INR)',
    'Incentive (INR)',
    'Final Payment (INR)',
    'Remarks',
  ];
  const rows = records.map((r) =>
    [
      r.date,
      r.shift,
      r.litres,
      r.fat,
      r.snf,
      r.price_per_litre,
      r.total_incentive,
      r.final_payment,
      r.remarks,
    ]
      .map(safeCsv)
      .join(',')
  );
  const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `KsheeraSetu_${farmer.farmer_id}_records.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
