window.AcademyPDF = {
  escapePdfText(str) {
    return String(str || '')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
  },

  buildSimplePdf(lines) {
    let stream = '';
    stream += '0.043 0.098 0.173 rg 36 745 523 65 re f\n';
    stream += '0.831 0.686 0.216 rg 36 741 523 4 re f\n';
    stream += '0.043 0.098 0.173 RG 1.2 w 36 45 523 765 re S\n';

    lines.forEach((item) => {
      const font = item.bold ? '/F2' : '/F1';
      const size = item.size || 11;
      const rgb = item.colorRGB || '0.06 0.09 0.16';
      stream += `BT ${rgb} rg ${font} ${size} Tf ${item.x} ${item.y} Td (${this.escapePdfText(item.text)}) Tj ET\n`;
    });

    const objects = [];
    objects.push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj');
    objects.push('2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj');
    objects.push(
      '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj'
    );
    objects.push('4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj');
    objects.push('5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj');
    objects.push(`6 0 obj << /Length ${stream.length} >> stream\n${stream}endstream endobj`);

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objects.forEach((obj) => {
      offsets.push(pdf.length);
      pdf += obj + '\n';
    });

    const xrefStart = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i < offsets.length; i++) {
      pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    }
    pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

    return new Blob([pdf], { type: 'application/pdf' });
  },

  downloadReceiptPDF(payment, academyConfig) {
    const cur = academyConfig.currencyCode || 'INR ';
    const lines = [
      { text: 'VANIVIKAS ACADEMY', x: 52, y: 786, size: 18, bold: true, colorRGB: '1 1 1' },
      { text: 'Student & Tuition Fee Management System', x: 52, y: 769, size: 10, bold: false, colorRGB: '0.90 0.77 0.35' },
      { text: 'LEARN NOT JUST FOR MARKS BUT FOR LIFE.', x: 52, y: 754, size: 9, bold: true, colorRGB: '0.83 0.69 0.22' },

      { text: 'OFFICIAL TUITION FEE RECEIPT', x: 52, y: 714, size: 14, bold: true, colorRGB: '0.043 0.098 0.173' },
      { text: `Receipt No: ${payment.receiptNo}`, x: 52, y: 692, size: 11, bold: true },
      { text: `Date: ${payment.paymentDate}`, x: 390, y: 692, size: 11, bold: true },

      { text: `Student ID          :  ${payment.studentId}`, x: 52, y: 656, size: 11, bold: false },
      { text: `Student Name        :  ${payment.studentName}`, x: 52, y: 634, size: 11, bold: true },
      { text: `Father's Name       :  ${payment.fatherName}`, x: 52, y: 612, size: 11, bold: false },
      { text: `Class               :  ${payment.studentClass}`, x: 52, y: 590, size: 11, bold: false },
      { text: `Fee Month & Year    :  ${payment.monthName} ${payment.year}`, x: 52, y: 568, size: 11, bold: true },
      { text: `Monthly Tuition Fee :  ${cur}${Number(payment.monthlyFee).toFixed(2)}`, x: 52, y: 546, size: 11, bold: false },
      { text: `Amount Received     :  ${cur}${Number(payment.amountReceived).toFixed(2)}`, x: 52, y: 524, size: 12, bold: true, colorRGB: '0.08 0.50 0.24' },
      { text: `Total Paid (Month)  :  ${cur}${Number(payment.cumulativePaidForMonth).toFixed(2)}`, x: 52, y: 502, size: 11, bold: false },
      { text: `Remaining Balance   :  ${cur}${Number(payment.remainingBalance).toFixed(2)}`, x: 52, y: 480, size: 11, bold: true },
      { text: `Payment Method      :  ${payment.paymentMethod}`, x: 52, y: 458, size: 11, bold: false },
      { text: `Payment Status      :  ${payment.statusAfterPayment}`, x: 52, y: 436, size: 11, bold: true },
      { text: `Remarks             :  ${payment.remarks || 'N/A'}`, x: 52, y: 414, size: 10, bold: false },

      { text: 'Thank you for your timely fee payment.', x: 52, y: 340, size: 10, bold: false, colorRGB: '0.35 0.42 0.52' },
      { text: '_____________________________', x: 365, y: 310, size: 11, bold: true },
      { text: "Administrator's Signature", x: 382, y: 294, size: 10, bold: true },
      { text: 'VANIVIKAS ACADEMY', x: 392, y: 280, size: 9, bold: false, colorRGB: '0.71 0.57 0.14' }
    ];

    const blob = this.buildSimplePdf(lines);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Receipt_${payment.receiptNo}_${payment.studentName.replace(/\s+/g, '_')}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  },

  downloadReportPDF(title, headers, rows, filename) {
    const lines = [
      { text: 'VANIVIKAS ACADEMY', x: 52, y: 786, size: 18, bold: true, colorRGB: '1 1 1' },
      { text: 'LEARN NOT JUST FOR MARKS BUT FOR LIFE.', x: 52, y: 766, size: 9, bold: true, colorRGB: '0.83 0.69 0.22' },
      { text: title.toUpperCase(), x: 52, y: 716, size: 13, bold: true, colorRGB: '0.043 0.098 0.173' },
      { text: `Generated on: ${new Date().toLocaleDateString()}`, x: 52, y: 698, size: 9, bold: false, colorRGB: '0.4 0.45 0.55' },
      { text: headers.join('  |  '), x: 52, y: 672, size: 9, bold: true }
    ];

    let y = 652;
    rows.slice(0, 34).forEach((r) => {
      lines.push({ text: r.join('  |  ').slice(0, 92), x: 52, y, size: 8.5, bold: false });
      y -= 17;
    });

    const blob = this.buildSimplePdf(lines);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
};