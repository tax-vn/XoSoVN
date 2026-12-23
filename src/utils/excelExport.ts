// ============================================================================
// TIỆN ÍCH XUẤT FILE EXCEL (.xls) & NÉN ẢNH TỜ VÉ LƯU CỤC BỘ (CLIENT-SIDE)
// ============================================================================

function escapeHtml(val: string | number | undefined | null): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Xuất bảng dữ liệu ra tệp Microsoft Excel (.xls) hỗ trợ đầy đủ tiếng Việt UTF-8,
 * căn cột rõ ràng và mở trực tiếp bằng Excel / Google Sheets / LibreOffice.
 */
export function exportToExcelXls(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number | undefined | null)[][],
  title?: string
): void {
  const safeSheet = escapeHtml(sheetName.slice(0, 31));
  const titleRow = title
    ? `<tr><td colspan="${headers.length}" style="font-size:14pt;font-weight:bold;color:#b91c1c;padding:8px 6px;border-bottom:2px solid #dc2626;">${escapeHtml(
        title
      )}</td></tr>`
    : '';

  const headerHtml = `<tr>${headers
    .map(
      (h) =>
        `<th style="background:#f1f5f9;color:#0f172a;font-weight:bold;border:1px solid #cbd5e1;padding:6px 10px;text-align:left;">${escapeHtml(
          h
        )}</th>`
    )
    .join('')}</tr>`;

  const bodyHtml = rows
    .map(
      (r) =>
        `<tr>${r
          .map(
            (cell) =>
              `<td style="border:1px solid #e2e8f0;padding:5px 10px;mso-number-format:'\\@';">${escapeHtml(
                cell
              )}</td>`
          )
          .join('')}</tr>`
    )
    .join('');

  const html = `\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:x="urn:schemas-microsoft-com:office:excel"
xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8" />
<!--[if gte mso 9]><xml>
<x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
<x:Name>${safeSheet}</x:Name>
<x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
</x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook>
</xml><![endif]-->
</head>
<body style="font-family:Arial,sans-serif;font-size:10pt;">
<table>
${titleRow}
${headerHtml}
${bodyHtml}
</table>
</body>
</html>`;

  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Nén ảnh chụp tờ vé giấy trên trình duyệt (tối đa 820px, JPEG 0.72 ~ 45-75KB)
 * để lưu an toàn trong localStorage mà không gửi base64 lên Firestore.
 */
export function compressTicketPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WEBP).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh vừa chọn.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Định dạng ảnh không được trình duyệt hỗ trợ.'));
      img.onload = () => {
        const maxWidth = 820;
        const maxHeight = 820;
        let { width, height } = img;

        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Trình duyệt không hỗ trợ nén ảnh Canvas.'));
          return;
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.72);
        resolve(compressed);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
