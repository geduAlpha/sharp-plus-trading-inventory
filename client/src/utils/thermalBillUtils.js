import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';

/**
 * Standard Export Formats with file extensions and metadata
 */
export const EXPORT_FORMATS = [
  {
    id: 'pdf',
    ext: '.PDF',
    name: 'PDF Document',
    desc: 'Official printable vector invoice document',
    mime: 'application/pdf',
    badgeClass: 'bg-red-500/20 text-red-400 border border-red-500/30',
  },
  {
    id: 'xlsx',
    ext: '.XLSX',
    name: 'Excel Spreadsheet',
    desc: 'Structured accounting worksheet with formulas',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    badgeClass: 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30',
  },
  {
    id: 'doc',
    ext: '.DOC',
    name: 'Word Document',
    desc: 'Editable Microsoft Word corporate document',
    mime: 'application/msword',
    badgeClass: 'bg-blue-500/20 text-blue-400 border border-blue-500/30',
  },
  {
    id: 'csv',
    ext: '.CSV',
    name: 'CSV Tabular Data',
    desc: 'Comma-separated values for database import',
    mime: 'text/csv',
    badgeClass: 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30',
  },
  {
    id: 'txt',
    ext: '.TXT',
    name: 'Plain Text Slip',
    desc: 'Thermal 80mm plain-text receipt layout',
    mime: 'text/plain',
    badgeClass: 'bg-amber-500/20 text-amber-400 border border-amber-500/30',
  },
  {
    id: 'json',
    ext: '.JSON',
    name: 'Structured JSON',
    desc: 'Standardized ERP interchange data schema',
    mime: 'application/json',
    badgeClass: 'bg-purple-500/20 text-purple-400 border border-purple-500/30',
  },
];

/**
 * Format a number to standard 2 decimal currency string: 1,739.16
 */
export const formatNumber = (num, decimals = 2) => {
  const n = Number(num || 0);
  return n.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};

/**
 * Format string cleanly without carets
 */
export const toCaretSpaced = (str = '') => {
  if (!str) return '';
  return String(str).trim().replace(/\^/g, '');
};

/**
 * Format amount with asterisk prefix: 1739.16 -> "*1,739.16"
 */
export const toAsteriskAmount = (num, decimals = 2) => {
  return `*${formatNumber(num, decimals)}`;
};

/**
 * Format total amount without carets
 */
export const toCaretTotal = (num) => {
  return toAsteriskAmount(num, 2);
};

/**
 * Format date for fiscal receipt: "29/09/2026 15:15"
 */
export const formatFiscalDate = (dateVal) => {
  const d = dateVal ? new Date(dateVal) : new Date();
  if (isNaN(d.getTime())) return new Date().toLocaleDateString('en-GB');

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');

  return `${day}/${month}/${year} ${hours}:${mins}`;
};

/**
 * Generate formatted plain-text fiscal thermal bill (approx 42-45 chars width)
 */
export const generateThermalReceiptText = (sale, config = {}) => {
  const isCredit =
    sale?.paymentType === 'credit' ||
    sale?.voucherType === 'credit_sale';

  const tin = config.tinNumber || sale?.customer?.tinNumber || '0089234125';
  const companyLines = config.companyLines || [
    'SHARP PLUS',
    'TRADING PLC',
  ];
  const addressLine1 = config.addressLine1 || 'ADDIS ABABA, BOLE MEDHANIALEM';
  const addressLine2 = config.addressLine2 || 'COMMERCIAL CENTER 4TH FLOOR';
  const phone = config.phone || 'TEL-+251 91 100 0111';
  const rawFs =
    config.fsNo ||
    sale?.fsNo ||
    (sale?.fsNumber ? String(sale.fsNumber).padStart(8, '0') : '') ||
    String(sale?.voucherNo || '00000001').replace(/\D/g, '').padStart(8, '0').slice(-8);
  const cleanFsDigits = String(rawFs).replace(/^FS\s*No\.?:?\s*/i, '').trim() || '00000001';
  const fsNo = `FS No: ${cleanFsDigits}`;
  const dateStr = formatFiscalDate(sale?.date);

  const customerName =
    sale?.customerName ||
    (typeof sale?.customer === 'object' ? sale?.customer?.name : sale?.customer) ||
    'Walk-in Customer';
  const invoiceNo =
    sale?.voucherNo ||
    (isCredit ? 'CRSALE-00001' : 'CSALE-00001');
  const operator =
    resolveVoucherOperators(sale, config, dateStr).preparedByName ||
    'Sharp Plus Admin';

  const taxRate = typeof config.taxRate === 'number'
    ? config.taxRate
    : (sale?.taxRate !== undefined ? Number(sale.taxRate) : 15); // Default 15% Standard VAT

  const rawItems = sale?.items || [];
  const items = rawItems.length > 0 ? rawItems : [
    {
      description: 'Queen Exculuder',
      name: 'Queen Exculuder',
      quantity: 4,
      sellingPrice: 434.79,
      total: 1739.16,
    },
  ];

  let totalRevenue = 0;
  const processedItems = items.map((it) => {
    const desc = it.description || it.material?.name || it.material || it.name || 'Item';
    const qty = Number(it.quantity || 1);
    const price = Number(it.sellingPrice || it.unitCost || 0);
    const amount = it.totalRevenue || it.total || qty * price;
    totalRevenue += amount;
    return { desc, qty, price, amount };
  });

  if (sale?.totalRevenue && Number(sale.totalRevenue) > 0) {
    totalRevenue = Number(sale.totalRevenue);
  }

  // Tax calculation in parallel with sales
  let taxable = totalRevenue;
  let taxAmount = 0;
  if (taxRate > 0) {
    if (sale?.taxableAmount && sale?.vatAmount && Number(sale.taxRate) === taxRate) {
      taxable = Number(sale.taxableAmount);
      taxAmount = Number(sale.vatAmount);
    } else {
      taxable = totalRevenue / (1 + taxRate / 100);
      taxAmount = totalRevenue - taxable;
    }
  }

  const invoiceHeader = isCredit
    ? '============= CREDIT INVOICE ============='
    : '============== CASH INVOICE =============';

  const divider = '-----------------------------------------';
  const doubleDivider = '=========================================';

  let txt = '';
  txt += `TIN: ${tin}\n`;
  txt += `${divider}\n`;

  companyLines.map((l) => String(l || "").replace(/\^/g, "")).forEach((l) => {
    txt += `${l}\n`;
  });

  txt += `${addressLine1}\n`;
  if (addressLine2) txt += `${addressLine2}\n`;
  txt += `${phone}\n`;
  txt += `DATE: ${dateStr}\n\n`;

  txt += `${invoiceHeader}\n`;
  txt += `Customer: ${customerName}\n`;
  txt += `${fsNo}\n`;
  txt += `Invoice: ${invoiceNo}\n`;
  txt += `Operator: ${operator}\n`;
  txt += `${divider}\n`;
  txt += `Description          Qty       Price        AMOUNT\n`;
  txt += `${divider}\n`;

  processedItems.forEach((it) => {
    const qtyStr = String(it.qty).padStart(4, ' ');
    const priceStr = formatNumber(it.price, 2).padStart(12, ' ');
    const amtStr = toAsteriskAmount(it.amount, 2).padStart(14, ' ');

    if (it.desc.length <= 18) {
      txt += `${it.desc.padEnd(18, ' ')}${qtyStr}${priceStr}${amtStr}\n`;
    } else {
      txt += `${it.desc}\n${''.padEnd(18, ' ')}${qtyStr}${priceStr}${amtStr}\n`;
    }
  });

  txt += `${divider}\n`;
  txt += `TXBL1                       ${toAsteriskAmount(taxable, 2).padStart(18, ' ')}\n`;
  txt += `TAX1 ${taxRate}%                     ${toAsteriskAmount(taxAmount, 2).padStart(18, ' ')}\n`;
  txt += `${divider}\n`;
  txt += `TOTAL                       ${toAsteriskAmount(totalRevenue, 2).padStart(18, ' ')}\n`;
  txt += `${divider}\n`;

  if (isCredit) {
    const paid = Number(sale?.amountPaid || 0);
    const balance = Math.max(0, totalRevenue - paid);
    txt += `CREDIT                      ${toAsteriskAmount(totalRevenue, 2).padStart(18, ' ')}\n`;
    txt += `PAID                        ${toAsteriskAmount(paid, 2).padStart(18, ' ')}\n`;
    txt += `BALANCE DUE                 ${toAsteriskAmount(balance, 2).padStart(18, ' ')}\n`;
    if (sale?.dueDate) {
      txt += `DUE DATE:                   ${new Date(sale.dueDate).toLocaleDateString('en-GB')}\n`;
    }
  } else {
    txt += `CASH                        ${toAsteriskAmount(totalRevenue, 2).padStart(18, ' ')}\n`;
  }

  txt += `ITEM#                               ${String(processedItems.length).padStart(4, ' ')}\n`;
  txt += `${divider}\n`;
  txt += `            [ET]  ERCA\n`;
  txt += `         ${sale?.mrc || config.machineNo || 'FG10044280'}\n`;
  txt += `${divider}\n`;
  txt += `Powered By ${config.poweredBy || 'Sharp Plus System'}\n`;

  return txt;
};

/**
 * Resolve Voucher Operators (Prepared, Checked, Approved, Posted, Received).
 * Always prioritizes the logged-in user who prepared/issued the transaction
 * (performedBy / creator trail) over the current viewer's config.operator.
 */
export const resolveVoucherOperators = (sale, config = {}, fallbackDateStr = '') => {
  const findTrail = (actions = []) =>
    (Array.isArray(sale?.trail) ? [...sale.trail].reverse() : []).find((t) =>
      actions.includes(String(t?.action || '').toLowerCase())
    );

  const preparedTrail = findTrail(['pending', 'prepared', 'created']);
  const checkedTrail = findTrail(['checked', 'check']);
  const approvedTrail = findTrail(['approved', 'approve']);
  const postedTrail = findTrail(['posted', 'post']);

  const pickName = (obj, fallbackTrailName = null) => {
    if (obj && typeof obj === 'object' && obj.name) return obj.name;
    if (typeof obj === 'string' && obj.trim() && !/^[0-9a-f]{24}$/i.test(obj.trim())) {
      return obj.trim();
    }
    return fallbackTrailName || null;
  };

  const preparedByName =
    pickName(sale?.performedBy, preparedTrail?.byName) ||
    pickName(sale?.recordedBy, preparedTrail?.byName) ||
    pickName(sale?.createdBy, preparedTrail?.byName) ||
    sale?.performedByName ||
    sale?.createdByName ||
    sale?.employeeName ||
    config.operator ||
    'Authorized Cashier';

  const operator = preparedByName;

  const preparedDate = sale?.createdAt
    ? new Date(sale.createdAt).toLocaleDateString('en-GB')
    : (sale?.date ? new Date(sale.date).toLocaleDateString('en-GB') : fallbackDateStr);

  const checkedByName =
    pickName(sale?.checkedBy, checkedTrail?.byName) ||
    '—';
  const checkedDate = sale?.checkedAt
    ? new Date(sale.checkedAt).toLocaleDateString('en-GB')
    : (checkedTrail?.at ? new Date(checkedTrail.at).toLocaleDateString('en-GB') : '');

  const approvedByName =
    pickName(sale?.approvedBy, approvedTrail?.byName) ||
    pickName(sale?.postedBy, postedTrail?.byName) ||
    '—';
  const approvedDate = sale?.approvedAt
    ? new Date(sale.approvedAt).toLocaleDateString('en-GB')
    : (sale?.postedAt
        ? new Date(sale.postedAt).toLocaleDateString('en-GB')
        : (approvedTrail?.at
            ? new Date(approvedTrail.at).toLocaleDateString('en-GB')
            : (postedTrail?.at ? new Date(postedTrail.at).toLocaleDateString('en-GB') : '')));

  const postedByName =
    pickName(sale?.postedBy, postedTrail?.byName) ||
    '—';
  const postedDate = sale?.postedAt
    ? new Date(sale.postedAt).toLocaleDateString('en-GB')
    : (postedTrail?.at ? new Date(postedTrail.at).toLocaleDateString('en-GB') : '');

  const customerName =
    sale?.customerName ||
    (typeof sale?.customer === 'object' ? sale?.customer?.name : sale?.customer) ||
    'Walk-in Customer';

  return {
    operator,
    preparedByName,
    preparedDate,
    checkedByName,
    checkedDate,
    approvedByName,
    approvedDate,
    postedByName,
    postedDate,
    customerName,
  };
};

/**
 * Export bill as official PDF Document (.pdf) using jsPDF
 */
export const exportBillToPDF = (sale, config = {}) => {
  const isCredit =
    sale?.paymentType === 'credit' ||
    sale?.voucherType === 'credit_sale';

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const invoiceNo = sale?.voucherNo || (isCredit ? 'CRSALE-00001' : 'CSALE-00001');
  const companyName = (config.companyLines || [])[0] || 'SHARP PLUS TRADING PLC';
  const tin = config.tinNumber || '0089234125';
  const line1 = config.addressLine1 || 'Addis Ababa, Bole Medhanialem';
  const line2 = config.addressLine2 || '';
  const address = line2 && !line1.toLowerCase().includes(line2.toLowerCase()) ? `${line1}, ${line2}` : line1;
  const phone = config.phone || 'Tel: +251 91 100 0111';
  const customerTin = sale?.tin || sale?.customerTin || 'N/A';
  const dateStr = formatFiscalDate(sale?.date);
  const ops = resolveVoucherOperators(sale, config, dateStr);
  const {
    operator,
    preparedByName,
    preparedDate,
    checkedByName,
    checkedDate,
    approvedByName,
    approvedDate,
    postedByName,
    postedDate,
    customerName,
  } = ops;
  const rawFsPdf = config.fsNo || sale?.fsNo || (sale?.fsNumber ? String(sale.fsNumber).padStart(8, '0') : '') || String(sale?.voucherNo || '00000001').replace(/\D/g, '').padStart(8, '0').slice(-8);
  const cleanFsDigits = String(rawFsPdf).replace(/^FS\s*No\.?:?\s*/i, '').trim() || '00000001';
  const cleanMrc = String(sale?.mrc || config.machineNo || 'SPM00000189').replace(/^MRC\s*No\.?:?\s*/i, '').trim() || 'SPM00000189';
  const fsNo = `FS No: ${cleanFsDigits}`;

  const isVoidedPdf = Boolean(sale?.status === 'voided' || sale?.isVoided || sale?.deletedAt);

  // Header Banner
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, 210, 30, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(companyName, 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225); // slate-300
  doc.text(`${address} | ${phone}`, 14, 19);
  doc.text(`TIN: ${tin} | MRC No: ${cleanMrc} | FS No: ${cleanFsDigits}`, 14, 25);

  // Document Title
  doc.setTextColor(15, 23, 42); // slate-900
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(isCredit ? 'CREDIT SALES INVOICE (ACCOUNTS RECEIVABLE)' : 'OFFICIAL FISCAL CASH SALES INVOICE', 14, 40);

  // Metadata Grid
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 44, 182, 22, 2, 2, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, 44, 182, 22, 2, 2, 'D');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('Invoice #:', 18, 51);
  doc.text('FS No:', 18, 57);
  doc.text('Date & Time:', 18, 63);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(invoiceNo, 40, 51);
  doc.text(cleanFsDigits, 40, 57);
  doc.text(dateStr, 40, 63);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('Customer:', 105, 51);
  doc.text('Customer TIN:', 105, 57);
  doc.text('Operator / Cashier:', 105, 63);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(customerName.slice(0, 36), 136, 51);
  doc.text(customerTin || 'N/A', 136, 57);
  doc.text(operator, 136, 63);

  // Line Items Table Header
  let y = 73;
  doc.setFillColor(241, 245, 249); // slate-100
  doc.rect(14, y, 182, 8, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.line(14, y + 8, 196, y + 8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('#', 17, y + 5.5);
  doc.text('Item Description / Material', 28, y + 5.5);
  doc.text('Qty', 118, y + 5.5, { align: 'right' });
  doc.text('Unit Price (ETB)', 152, y + 5.5, { align: 'right' });
  doc.text('Amount (ETB)', 192, y + 5.5, { align: 'right' });

  // Line Items Table Rows
  y += 11;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);

  const rawItems = sale?.items || [];
  const items = rawItems.length > 0
    ? rawItems
    : [{ description: 'Sales Item', quantity: 1, sellingPrice: Number(sale?.totalRevenue || 0) }];

  let subtotal = 0;
  items.forEach((it, idx) => {
    const desc = it.description || it.material?.name || it.material || it.name || `Item ${idx + 1}`;
    const qty = Number(it.quantity || 1);
    const price = Number(it.sellingPrice || it.unitCost || 0);
    const amount = Number(it.totalRevenue || it.total || it.totalCost || qty * price);
    subtotal += amount;

    if (y > 255) {
      doc.addPage();
      y = 20;
    }

    doc.text(String(idx + 1), 17, y);
    doc.text(desc.slice(0, 48), 28, y);
    doc.text(formatNumber(qty, 2), 118, y, { align: 'right' });
    doc.text(formatNumber(price, 2), 152, y, { align: 'right' });
    doc.text(formatNumber(amount, 2), 192, y, { align: 'right' });

    doc.setDrawColor(241, 245, 249);
    doc.line(14, y + 2, 196, y + 2);
    y += 7.5;
  });

  // Summary Card
  const taxRate = typeof config.taxRate === 'number'
    ? config.taxRate
    : (sale?.taxRate !== undefined ? Number(sale.taxRate) : 15);

  let taxable = subtotal;
  let taxAmount = 0;
  if (taxRate > 0) {
    if (sale?.taxableAmount && sale?.vatAmount && Number(sale.taxRate) === taxRate) {
      taxable = Number(sale.taxableAmount);
      taxAmount = Number(sale.vatAmount);
    } else {
      taxable = subtotal / (1 + taxRate / 100);
      taxAmount = subtotal - taxable;
    }
  }

  y += 5;
  if (y > 235) {
    doc.addPage();
    y = 20;
  }

  const summaryHeight = isCredit ? 44 : 32;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(110, y, 86, summaryHeight, 2, 2, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(110, y, 86, summaryHeight, 2, 2, 'D');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Taxable Base (TXBL1):', 114, y + 7);
  doc.text(`ETB ${formatNumber(taxable, 2)}`, 192, y + 7, { align: 'right' });

  doc.text(`Fiscal VAT (${taxRate}%):`, 114, y + 14);
  doc.text(`ETB ${formatNumber(taxAmount, 2)}`, 192, y + 14, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Grand Total:', 114, y + 23);
  doc.setTextColor(37, 99, 235); // blue-600
  doc.text(`ETB ${formatNumber(subtotal, 2)}`, 192, y + 23, { align: 'right' });

  if (isCredit) {
    const paid = Number(sale?.amountPaid || 0);
    const balance = Math.max(0, subtotal - paid);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(5, 150, 105); // emerald-600
    doc.text('Advance Paid:', 114, y + 30);
    doc.text(`ETB ${formatNumber(paid, 2)}`, 192, y + 30, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(225, 29, 72); // rose-600
    doc.text('Credit Balance Due:', 114, y + 37);
    doc.text(`ETB ${formatNumber(balance, 2)}`, 192, y + 37, { align: 'right' });
  }

  // Voucher Operators Section — always aligned at the bottom/footer of the A4 page
  const opsBoxH = checkedByName !== '—' || (postedByName !== '—' && postedByName !== approvedByName) ? 33 : 27;
  const footerLineY = 282;
  const noticeY = 278;
  const opsBoxY = noticeY - 6 - opsBoxH;
  const opsTitleY = opsBoxY - 3;

  if (y + summaryHeight + 8 > opsTitleY) {
    doc.addPage();
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('VOUCHER OPERATORS', 14, opsTitleY);

  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, opsBoxY, 182, opsBoxH, 2, 2, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, opsBoxY, 182, opsBoxH, 2, 2, 'D');

  // Column dividers
  doc.setDrawColor(226, 232, 240);
  doc.line(75, opsBoxY + 2, 75, opsBoxY + opsBoxH - 2);
  doc.line(136, opsBoxY + 2, 136, opsBoxY + opsBoxH - 2);

  // Col 1: Prepared by
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('PREPARED BY', 18, opsBoxY + 6.5);
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(String(preparedByName).slice(0, 28), 18, opsBoxY + 12.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`on ${preparedDate}`, 18, opsBoxY + 17.5);
  if (checkedByName !== '—') {
    doc.text(`Checked: ${String(checkedByName).slice(0, 24)}${checkedDate ? ` (${checkedDate})` : ''}`, 18, opsBoxY + 23);
  }
  doc.text('Sign: ___________________', 18, opsBoxY + opsBoxH - 3.5);

  // Col 2: Approved / Posted by
  const approverDisplay = approvedByName !== '—' ? approvedByName : 'System / Manager';
  const approverStatusText = approvedDate
    ? `on ${approvedDate}`
    : (sale?.status === 'approved' || sale?.status === 'posted' ? String(sale.status).toUpperCase() : 'Pending');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('APPROVED / POSTED BY', 79, opsBoxY + 6.5);
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(String(approverDisplay).slice(0, 28), 79, opsBoxY + 12.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(approverStatusText, 79, opsBoxY + 17.5);
  if (postedByName !== '—' && postedByName !== approverDisplay) {
    doc.text(`Posted: ${String(postedByName).slice(0, 22)}${postedDate ? ` (${postedDate})` : ''}`, 79, opsBoxY + 23);
  }
  doc.text('Sign: ___________________', 79, opsBoxY + opsBoxH - 3.5);

  // Col 3: Received by (Customer)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('RECEIVED BY', 140, opsBoxY + 6.5);
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(String(customerName).slice(0, 28), 140, opsBoxY + 12.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('(Customer Acceptance)', 140, opsBoxY + 17.5);
  doc.text('Sign: ___________________', 140, opsBoxY + opsBoxH - 3.5);

  // Notice & Footer aligned at page bottom
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('INVALID WITHOUT FISCAL OR REFUND ATTACHED', 105, noticeY, { align: 'center' });

  doc.setDrawColor(203, 213, 225);
  doc.line(14, footerLineY, 196, footerLineY);

  // Footer & Machine Stamp
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`Official Fiscal Document | ERCA Machine: ${cleanMrc} | Generated by ${companyName} (1/1)`, 14, 287);

  // Full-page diagonal watermark overlay from bottom-right to top-left header corner
  const watermarkLabel = isVoidedPdf ? 'Voided' : 'Attachment';
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    try {
      doc.saveGraphicsState();
      if (doc.GState) {
        doc.setGState(new doc.GState({ opacity: 0.22 }));
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(96);
      if (isVoidedPdf) {
        doc.setTextColor(220, 38, 38);
      } else {
        doc.setTextColor(148, 163, 184);
      }
      doc.text(watermarkLabel, 105, 152, { align: 'center', baseline: 'middle', angle: -42 });
      doc.restoreGraphicsState();
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(96);
      doc.setTextColor(isVoidedPdf ? 254 : 226, isVoidedPdf ? 202 : 232, isVoidedPdf ? 202 : 240);
      doc.text(watermarkLabel, 105, 152, { align: 'center', baseline: 'middle', angle: -42 });
    }
  }

  doc.save(`${invoiceNo}.pdf`);
};

/**
 * Export bill as editable Microsoft Word Document (.doc)
 */
export const exportBillToWord = (sale, config = {}) => {
  const isCredit =
    sale?.paymentType === 'credit' ||
    sale?.voucherType === 'credit_sale';

  const invoiceNo = sale?.voucherNo || (isCredit ? 'CRSALE-00001' : 'CSALE-00001');
  const companyName = (config.companyLines || [])[0] || 'SHARP PLUS TRADING PLC';
  const address = `${config.addressLine1 || 'Addis Ababa, Bole Medhanialem'}, ${config.addressLine2 || 'Commercial Center'}`;
  const phone = config.phone || '+251 91 100 0111';
  const customerName = sale?.customerName || 'Walk-in Customer';
  const dateStr = formatFiscalDate(sale?.date);
  const rawFsA4 = config.fsNo || sale?.fsNo || (sale?.fsNumber ? String(sale.fsNumber).padStart(8, '0') : '') || String(sale?.voucherNo || '00000001').replace(/\D/g, '').padStart(8, '0').slice(-8);
  const cleanFsDigits = String(rawFsA4).replace(/^FS\s*No\.?:?\s*/i, '').trim() || '00000001';
  const cleanMrc = String(sale?.mrc || config.machineNo || 'SPM00000189').replace(/^MRC\s*No\.?:?\s*/i, '').trim() || 'SPM00000189';
  const fsNo = `FS No: ${cleanFsDigits}`;

  const rawItems = sale?.items || [];
  const items = rawItems.length > 0
    ? rawItems
    : [{ description: 'Sales Item', quantity: 1, sellingPrice: Number(sale?.totalRevenue || 0), total: Number(sale?.totalRevenue || 0) }];

  let subtotal = 0;
  const itemsRows = items.map((it, idx) => {
    const desc = it.description || it.material?.name || it.material || it.name || `Item ${idx + 1}`;
    const qty = Number(it.quantity || 1);
    const price = Number(it.sellingPrice || it.unitCost || 0);
    const amount = Number(it.totalRevenue || it.total || it.totalCost || qty * price);
    subtotal += amount;
    return `
      <tr>
        <td style="border: 1px solid #cbd5e1; padding: 7px; text-align: center;">${idx + 1}</td>
        <td style="border: 1px solid #cbd5e1; padding: 7px;">${desc}</td>
        <td style="border: 1px solid #cbd5e1; padding: 7px; text-align: right;">${formatNumber(qty, 2)}</td>
        <td style="border: 1px solid #cbd5e1; padding: 7px; text-align: right;">${formatNumber(price, 2)}</td>
        <td style="border: 1px solid #cbd5e1; padding: 7px; text-align: right; font-weight: bold;">${formatNumber(amount, 2)}</td>
      </tr>
    `;
  }).join('');

  const taxRate = typeof config.taxRate === 'number' ? config.taxRate : 15;
  const taxable = subtotal / (1 + taxRate / 100);
  const vat = subtotal - taxable;

  const html = `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head>
      <meta charset='utf-8'>
      <title>${invoiceNo}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11pt; color: #0f172a; margin: 30px; }
        .header { border-bottom: 3px solid #2563eb; padding-bottom: 12px; margin-bottom: 20px; }
        h1 { color: #1e3a8a; font-size: 20pt; margin: 0 0 4px 0; }
        .meta-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 10pt; }
        .meta-table td { padding: 4px; vertical-align: top; }
        table.items { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 10pt; }
        table.items th { background-color: #f1f5f9; border: 1px solid #cbd5e1; padding: 9px; text-align: left; }
        .summary-box { float: right; width: 300px; margin-top: 20px; border: 1px solid #cbd5e1; padding: 14px; background-color: #f8fafc; font-size: 10pt; }
      </style>
    </head>
    <body>
      <div class="header">
        <h1>${companyName}</h1>
        <p style="margin: 0; color: #64748b; font-size: 9.5pt;">${address} | ${phone} | TIN: ${config.tinNumber || '0089234125'}</p>
      </div>

      <h2 style="font-size: 14pt; color: #1e293b; margin-top: 0;">${isCredit ? 'CREDIT SALES INVOICE' : 'CASH SALES INVOICE'}</h2>

      <table class="meta-table">
        <tr>
          <td style="width: 50%;"><strong>Invoice No:</strong> ${invoiceNo}<br><strong>FS No:</strong> ${cleanFsDigits}<br><strong>MRC No:</strong> ${cleanMrc}<br><strong>Date:</strong> ${dateStr}</td>
          <td style="width: 50%;"><strong>Customer:</strong> ${customerName}<br><strong>Operator / Prepared by:</strong> ${resolveVoucherOperators(sale, config, dateStr).preparedByName}<br><strong>Payment:</strong> ${isCredit ? 'Credit Settlement' : 'Cash Counter'}</td>
        </tr>
      </table>

      <table class="items">
        <thead>
          <tr>
            <th style="width: 40px; text-align: center;">#</th>
            <th>Item Description</th>
            <th style="width: 70px; text-align: right;">Qty</th>
            <th style="width: 110px; text-align: right;">Unit Price (ETB)</th>
            <th style="width: 120px; text-align: right;">Total (ETB)</th>
          </tr>
        </thead>
        <tbody>
          ${itemsRows}
        </tbody>
      </table>

      <div class="summary-box">
        <p style="margin: 3px 0;">Taxable Base: <span style="float: right;">ETB ${formatNumber(taxable, 2)}</span></p>
        <p style="margin: 3px 0;">Fiscal VAT (${taxRate}%): <span style="float: right;">ETB ${formatNumber(vat, 2)}</span></p>
        <p style="margin: 8px 0 0 0; font-size: 12pt; color: #1d4ed8; font-weight: bold; border-top: 1px solid #cbd5e1; padding-top: 6px;">Grand Total: <span style="float: right;">ETB ${formatNumber(subtotal, 2)}</span></p>
        ${isCredit ? `<p style="margin: 4px 0 0 0; color: #dc2626;">Balance Due: <span style="float: right;">ETB ${formatNumber(Math.max(0, subtotal - (sale?.amountPaid || 0)), 2)}</span></p>` : ''}
      </div>

      ${(() => {
        const wOps = resolveVoucherOperators(sale, config, dateStr);
        const wApprover = wOps.approvedByName !== '—' ? wOps.approvedByName : 'System / Manager';
        const wAppDate = wOps.approvedDate
          ? `on ${wOps.approvedDate}`
          : (sale?.status === 'approved' || sale?.status === 'posted' ? String(sale.status).toUpperCase() : 'Pending');
        return `
        <div style="clear: both; margin-top: 24px;">
          <div style="font-weight: bold; font-size: 9pt; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 6px; color: #0f172a;">Voucher Operators</div>
          <table style="width: 100%; border-collapse: collapse; background: #f8fafc; border: 1px solid #cbd5e1; font-size: 9pt;">
            <tr>
              <td style="width: 33.3%; padding: 8px 10px; border-right: 1px solid #e2e8f0; vertical-align: top;">
                <div style="font-size: 7.5pt; font-weight: bold; color: #64748b; text-transform: uppercase;">Prepared by</div>
                <div style="font-weight: bold; color: #0f172a; margin-top: 3px;">${wOps.preparedByName}</div>
                <div style="font-size: 8pt; color: #64748b;">on ${wOps.preparedDate}</div>
                ${wOps.checkedByName !== '—' ? `<div style="font-size: 8pt; color: #475569; margin-top: 2px;">Checked: ${wOps.checkedByName}${wOps.checkedDate ? ` (${wOps.checkedDate})` : ''}</div>` : ''}
              </td>
              <td style="width: 33.3%; padding: 8px 10px; border-right: 1px solid #e2e8f0; vertical-align: top;">
                <div style="font-size: 7.5pt; font-weight: bold; color: #64748b; text-transform: uppercase;">Approved / Posted by</div>
                <div style="font-weight: bold; color: #0f172a; margin-top: 3px;">${wApprover}</div>
                <div style="font-size: 8pt; color: #64748b;">${wAppDate}</div>
              </td>
              <td style="width: 33.4%; padding: 8px 10px; vertical-align: top;">
                <div style="font-size: 7.5pt; font-weight: bold; color: #64748b; text-transform: uppercase;">Received by</div>
                <div style="font-weight: bold; color: #0f172a; margin-top: 3px;">${wOps.customerName}</div>
                <div style="font-size: 8pt; color: #64748b;">(Customer Acceptance)</div>
              </td>
            </tr>
          </table>
          <div style="text-align: center; font-weight: bold; font-size: 8.5pt; color: #0f172a; margin-top: 8px; text-transform: uppercase;">INVALID WITHOUT FISCAL OR REFUND ATTACHED</div>
        </div>`;
      })()}

      <div style="clear: both; margin-top: 24px; padding-top: 12px; border-top: 1px dashed #cbd5e1; font-size: 8.5pt; color: #94a3b8; text-align: center;">
        ${fsNo} · ERCA Machine: ${sale?.mrc || config.machineNo || 'FG10044280'} · Generated via Sharp Plus ERP System
      </div>
    </body>
    </html>
  `;

  const blob = new Blob(['\uFEFF' + html], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${invoiceNo}.doc`;
  a.click();
  URL.revokeObjectURL(url);
};

/**
 * Universal export dispatcher by format id or extension
 */
export const exportBillByFormat = (formatId, sale, config = {}) => {
  const fmt = String(formatId || '').toLowerCase().replace(/^\./, '');
  switch (fmt) {
    case 'pdf':
      return exportBillToPDF(sale, config);
    case 'xlsx':
    case 'excel':
      return exportBillToExcel(sale, config);
    case 'doc':
    case 'docx':
    case 'word':
      return exportBillToWord(sale, config);
    case 'csv':
      return exportBillToCSV(sale, config);
    case 'txt':
    case 'text':
      return exportBillToTXT(sale, config);
    case 'json':
      return exportBillToJSON(sale, config);
    default:
      return exportBillToPDF(sale, config);
  }
};

/**
 * Export bill as plain-text file (.txt)
 */
export const exportBillToTXT = (sale, config = {}) => {
  const text = generateThermalReceiptText(sale, config);
  const invoiceNo = sale?.voucherNo || 'invoice';
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${invoiceNo}_receipt.txt`;
  a.click();
  URL.revokeObjectURL(url);
};

/**
 * Export bill as CSV (.csv)
 */
export const exportBillToCSV = (sale, config = {}) => {
  const isCredit =
    sale?.paymentType === 'credit' ||
    sale?.voucherType === 'credit_sale';

  const invoiceNo = sale?.voucherNo || (isCredit ? 'CR-SALE' : 'CS-SALE');
  const dateStr = formatFiscalDate(sale?.date);
  const customerName =
    sale?.customerName ||
    (typeof sale?.customer === 'object' ? sale?.customer?.name : sale?.customer) ||
    'Walk-in Customer';

  const rows = [];
  rows.push(['TIN', config.tinNumber || '0000000001']);
  rows.push(['Company', (config.companyLines || []).join(' ') || 'Dire Multipurpose Farmers Cooperative Union']);
  rows.push(['Invoice No', invoiceNo]);
  rows.push(['Invoice Type', isCredit ? 'Credit Invoice' : 'Cash Invoice']);
  rows.push(['Date', dateStr]);
  rows.push(['Customer', customerName]);
  rows.push(['Operator', resolveVoucherOperators(sale, config, dateStr).preparedByName || 'Operator']);
  rows.push([]);
  rows.push(['#', 'Description', 'Quantity', 'Unit Price', 'Amount (ETB)']);

  const items = (sale?.items && sale.items.length > 0)
    ? sale.items
    : [
      {
        description: 'Item',
        quantity: 1,
        sellingPrice: sale?.totalRevenue || 0,
        total: sale?.totalRevenue || 0,
      },
    ];

  let subtotal = 0;
  items.forEach((it, idx) => {
    const desc = it.description || it.material?.name || it.name || `Item ${idx + 1}`;
    const qty = Number(it.quantity || 1);
    const price = Number(it.sellingPrice || it.unitCost || 0);
    const amount = Number(it.totalRevenue || it.total || qty * price);
    subtotal += amount;
    rows.push([idx + 1, desc, qty, price, amount]);
  });

  const taxRate = typeof config.taxRate === 'number'
    ? config.taxRate
    : (sale?.taxRate !== undefined ? Number(sale.taxRate) : 15);
  let taxable = subtotal;
  let taxAmount = 0;
  if (taxRate > 0) {
    if (sale?.taxableAmount && sale?.vatAmount && Number(sale.taxRate) === taxRate) {
      taxable = Number(sale.taxableAmount);
      taxAmount = Number(sale.vatAmount);
    } else {
      taxable = subtotal / (1 + taxRate / 100);
      taxAmount = subtotal - taxable;
    }
  }

  rows.push([]);
  rows.push(['', '', '', 'Taxable Amount (TXBL1)', taxable]);
  rows.push(['', '', '', `VAT (TAX1 ${taxRate}%)`, taxAmount]);
  rows.push(['', '', '', 'Total Amount (ETB)', subtotal]);

  if (isCredit) {
    const paid = Number(sale?.amountPaid || 0);
    const balance = Math.max(0, subtotal - paid);
    rows.push(['', '', '', 'Amount Paid', paid]);
    rows.push(['', '', '', 'Balance Due', balance]);
    if (sale?.dueDate) {
      rows.push(['', '', '', 'Due Date', new Date(sale.dueDate).toLocaleDateString('en-GB')]);
    }
  }

  const csvContent = rows
    .map((row) =>
      row.map((val) => `"${String(val ?? '').replace(/"/g, '""')}"`).join(',')
    )
    .join('\n');

  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${invoiceNo}.csv`;
  a.click();
  URL.revokeObjectURL(url);
};

/**
 * Export bill as Excel (.xlsx) file
 */
export const exportBillToExcel = (sale, config = {}) => {
  const isCredit =
    sale?.paymentType === 'credit' ||
    sale?.voucherType === 'credit_sale';

  const invoiceNo = sale?.voucherNo || (isCredit ? 'CR-SALE' : 'CS-SALE');
  const dateStr = formatFiscalDate(sale?.date);
  const customerName =
    sale?.customerName ||
    (typeof sale?.customer === 'object' ? sale?.customer?.name : sale?.customer) ||
    'Customer';

  const rows = [
    { A: 'TIN', B: config.tinNumber || '0000000001' },
    { A: 'Organization', B: (config.companyLines || []).join(' ') || 'Dire Multipurpose Farmers Cooperative Union' },
    { A: 'Address', B: `${config.addressLine1 || 'DIRE DAWA, K-03'}, ${config.addressLine2 || 'KAZIRA'}` },
    { A: 'Telephone', B: config.phone || 'TEL-0251 11 11 76' },
    { A: 'FS Number', B: config.fsNo || sale?.voucherNo || 'FS No.00000272' },
    { A: 'Invoice Type', B: isCredit ? 'CASH/CREDIT INVOICE (CREDIT)' : 'CASH INVOICE' },
    { A: 'Invoice No', B: invoiceNo },
    { A: 'Date & Time', B: dateStr },
    { A: 'Customer Name', B: customerName },
    { A: 'Cashier / Operator', B: resolveVoucherOperators(sale, config, dateStr).preparedByName || 'Operator' },
    {},
    { A: '#', B: 'Item Description', C: 'Quantity', D: 'Unit Price (ETB)', E: 'Amount (ETB)' },
  ];

  const items = (sale?.items && sale.items.length > 0)
    ? sale.items
    : [
      {
        description: 'Item',
        quantity: 1,
        sellingPrice: sale?.totalRevenue || 0,
        total: sale?.totalRevenue || 0,
      },
    ];

  let subtotal = 0;
  items.forEach((it, idx) => {
    const desc = it.description || it.material?.name || it.name || `Item ${idx + 1}`;
    const qty = Number(it.quantity || 1);
    const price = Number(it.sellingPrice || it.unitCost || 0);
    const amount = Number(it.totalRevenue || it.total || qty * price);
    subtotal += amount;

    rows.push({
      A: idx + 1,
      B: desc,
      C: qty,
      D: price,
      E: amount,
    });
  });

  const taxRate = typeof config.taxRate === 'number'
    ? config.taxRate
    : (sale?.taxRate !== undefined ? Number(sale.taxRate) : 15);
  let taxable = subtotal;
  let taxAmount = 0;
  if (taxRate > 0) {
    if (sale?.taxableAmount && sale?.vatAmount && Number(sale.taxRate) === taxRate) {
      taxable = Number(sale.taxableAmount);
      taxAmount = Number(sale.vatAmount);
    } else {
      taxable = subtotal / (1 + taxRate / 100);
      taxAmount = subtotal - taxable;
    }
  }

  rows.push({});
  rows.push({ C: 'Taxable Base Amount (TXBL1)', E: taxable });
  rows.push({ C: `VAT Rate (TAX1 ${taxRate}%)`, E: taxAmount });
  rows.push({ C: 'TOTAL AMOUNT (ETB)', E: subtotal });

  if (isCredit) {
    const paid = Number(sale?.amountPaid || 0);
    const balance = Math.max(0, subtotal - paid);
    rows.push({ C: 'Amount Paid', E: paid });
    rows.push({ C: 'Balance Due', E: balance });
    if (sale?.dueDate) {
      rows.push({ C: 'Due Date', E: new Date(sale.dueDate).toLocaleDateString('en-GB') });
    }
  }

  const ws = XLSX.utils.json_to_sheet(rows, { skipHeader: true });
  ws['!cols'] = [{ wch: 6 }, { wch: 32 }, { wch: 14 }, { wch: 18 }, { wch: 20 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Receipt');
  XLSX.writeFile(wb, `${invoiceNo}.xlsx`);
};

/**
 * Export bill as JSON (.json)
 */
export const exportBillToJSON = (sale, config = {}) => {
  const isCredit =
    sale?.paymentType === 'credit' ||
    sale?.voucherType === 'credit_sale';

  const taxRate = typeof config.taxRate === 'number'
    ? config.taxRate
    : (sale?.taxRate !== undefined ? Number(sale.taxRate) : 15);
  const totalRev = Number(sale?.totalRevenue || 0);
  let taxable = totalRev;
  let taxAmount = 0;
  if (taxRate > 0) {
    if (sale?.taxableAmount && sale?.vatAmount && Number(sale.taxRate) === taxRate) {
      taxable = Number(sale.taxableAmount);
      taxAmount = Number(sale.vatAmount);
    } else {
      taxable = totalRev / (1 + taxRate / 100);
      taxAmount = totalRev - taxable;
    }
  }

  const invoiceData = {
    fiscalData: {
      tin: config.tinNumber || '0089234125',
      organization: (config.companyLines || []).join(' ') || 'Sharp Plus Trading PLC',
      address: `${config.addressLine1 || 'ADDIS ABABA, BOLE MEDHANIALEM'}, ${config.addressLine2 || 'COMMERCIAL CENTER 4TH FLOOR'}`,
      telephone: config.phone || 'TEL-+251 91 100 0111',
      fsNo: config.fsNo || sale?.fsNo || (sale?.fsNumber ? `FS No.${String(sale.fsNumber).padStart(8, '0')}` : '') || 'FS No.00000001',
      date: formatFiscalDate(sale?.date),
      machineNo: sale?.mrc || config.machineNo || 'FG10044280',
    },
    invoice: {
      invoiceNo: sale?.voucherNo || (isCredit ? 'CRSALE-00001' : 'CSALE-00001'),
      type: isCredit ? 'credit_invoice' : 'cash_invoice',
      customer: sale?.customerName || 'Walk-in Customer',
      operator: resolveVoucherOperators(sale, config).preparedByName || 'Sharp Plus Admin',
      items: (sale?.items || []).map((it) => ({
        description: it.description || it.material?.name || it.name,
        quantity: Number(it.quantity || 1),
        unitPrice: Number(it.sellingPrice || it.unitCost || 0),
        amount: Number(it.totalRevenue || it.total || 0),
      })),
      taxable: taxable,
      taxRate: taxRate,
      taxAmount: taxAmount,
      vatAmount: taxAmount,
      totalAmount: totalRev,
      paymentMethod: isCredit ? 'CREDIT' : 'CASH',
      amountPaid: isCredit ? Number(sale?.amountPaid || 0) : totalRev,
      balanceDue: isCredit ? Math.max(0, totalRev - (sale?.amountPaid || 0)) : 0,
      dueDate: sale?.dueDate || null,
    },
    meta: {
      generatedAt: new Date().toISOString(),
      system: 'Sharp Plus System / Fiscal POS',
    },
  };

  const jsonStr = JSON.stringify(invoiceData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sale?.voucherNo || 'invoice'}.json`;
  a.click();
  URL.revokeObjectURL(url);
};

/**
 * Open high-resolution thermal receipt print dialog
 */
export const openThermalPrintWindow = (sale, config = {}) => {
  const receiptText = generateThermalReceiptText(sale, config);
  const printWindow = window.open('', '_blank', 'width=420,height=680');
  if (!printWindow) {
    alert('Please allow popups to print the thermal bill.');
    return;
  }

  const isCredit =
    sale?.paymentType === 'credit' ||
    sale?.voucherType === 'credit_sale';

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${sale?.voucherNo || 'Bill'} - Thermal Receipt</title>
        <style>
          @page {
            size: 80mm auto;
            margin: 0;
          }
          body {
            margin: 0;
            padding: 12px;
            font-family: 'Courier New', Courier, monospace;
            background: #ffffff;
            color: #000000;
            font-size: 13px;
            line-height: 1.25;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .receipt {
            max-width: 360px;
            margin: 0 auto;
            white-space: pre;
            overflow-x: visible;
          }
          @media print {
            body { padding: 4px; }
            .no-print { display: none !important; }
          }
          .print-btn {
            display: block;
            margin: 10px auto;
            padding: 8px 16px;
            background: #2563eb;
            color: #fff;
            border: none;
            border-radius: 6px;
            font-size: 13px;
            font-weight: bold;
            cursor: pointer;
            font-family: sans-serif;
          }
        </style>
      </head>
      <body>
        <div class="no-print" style="text-align: center; margin-bottom: 12px;">
          <button class="print-btn" onclick="window.print()">🖨️ Click to Print Receipt</button>
        </div>
        <div class="receipt">${receiptText.replace(
    /\n\s*\[ET\]\s*ERCA\n\s*([^\n]+)/,
    `<div style="text-align: center; margin: 12px 0; font-family: monospace;">
            <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;">
              <div style="display: inline-flex; align-items: center; justify-content: center; gap: 8px;">
                <svg viewBox="0 0 38 18" style="width: 40px; height: 19px; display: inline-block;" fill="none" stroke="#000">
                  <polygon points="6,2 36,2 30,16 0,16" stroke-width="3.2" stroke-linejoin="round" />
                  <line x1="3" y1="9" x2="20" y2="9" stroke-width="3.2" stroke-linecap="round" />
                </svg>
                <span style="font-weight: 900; font-size: 14px; letter-spacing: 2px; line-height: 1;">ERCA</span>
              </div>
              <div style="font-weight: bold; font-size: 12px; letter-spacing: 1px; margin-top: 2px;">$1</div>
            </div>
          </div>`
  )}</div>
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
};

/**
 * Open high-resolution A4 standard invoice print dialog
 */
export const openA4PrintWindow = (sale, config = {}) => {
  const isCredit =
    sale?.paymentType === 'credit' ||
    sale?.voucherType === 'credit_sale';

  const invoiceNo = sale?.voucherNo || (isCredit ? 'CRSALE-00001' : 'CSALE-00001');
  const rawFsA4 = config.fsNo || sale?.fsNo || (sale?.fsNumber ? String(sale.fsNumber).padStart(8, '0') : '') || String(sale?.voucherNo || '00000001').replace(/\D/g, '').padStart(8, '0').slice(-8);
  const cleanFsDigits = String(rawFsA4).replace(/^FS\s*No\.?:?\s*/i, '').trim() || '00000001';
  const cleanMrc = String(sale?.mrc || config.machineNo || 'SPM00000189').replace(/^MRC\s*No\.?:?\s*/i, '').trim() || 'SPM00000189';
  const fsNo = `FS No: ${cleanFsDigits}`;
  const dateStr = formatFiscalDate(sale?.date);
  const tin = config.tinNumber || '—';
  const vatNo = config.vatNumber || '—';
  const orgName = (config.companyLines || []).join(' ') || 'Sharp Plus Trading PLC';
  const address = `${config.addressLine1 || 'Addis Ababa, Bole'}, ${config.addressLine2 || 'Commercial Center'}`;
  const phone = config.phone || '+251 91 100 0111';
  const customerName = sale?.customerName || (typeof sale?.customer === 'object' ? sale?.customer?.name : sale?.customer) || 'Walk-in Customer';
  const customerTin = sale?.tin || sale?.customerTin || '';
  const customerPhone = sale?.customerPhone || '';
  const a4Ops = resolveVoucherOperators(sale, config, dateStr);
  const {
    operator,
    preparedByName,
    preparedDate,
    approvedByName,
    approvedDate,
  } = a4Ops;

  const rawItems = sale?.items || [];
  const items = rawItems.length > 0 ? rawItems : [
    { description: 'Item', quantity: 1, sellingPrice: sale?.totalRevenue || 0, totalRevenue: sale?.totalRevenue || 0 },
  ];

  let subtotal = 0;
  const processed = items.map((it, idx) => {
    const desc = it.description || it.material?.name || it.name || `Item ${idx + 1}`;
    const qty = Number(it.quantity || 1);
    const uom = it.uom || it.material?.unit || 'Pcs';
    const price = Number(it.sellingPrice || it.unitCost || 0);
    const amount = Number(it.totalRevenue || it.total || qty * price);
    subtotal += amount;
    return { desc, qty, uom, price, amount };
  });

  const withholdingAmt =
    sale?.withholdingEnabled && Number(sale?.withholdingAmount) > 0
      ? Number(sale.withholdingAmount)
      : 0;
  if (sale?.grandTotal && Number(sale.grandTotal) > 0) {
    subtotal = Number(sale.grandTotal);
  } else if (sale?.totalRevenue && Number(sale.totalRevenue) > 0) {
    subtotal = Number(sale.totalRevenue);
  }

  const taxRate =
    sale?.taxRate !== undefined && sale?.taxRate !== null
      ? Number(sale.taxRate)
      : typeof config.taxRate === 'number'
      ? config.taxRate
      : 15;
  const grossBeforeWh = subtotal + withholdingAmt;
  let taxable = grossBeforeWh;
  let taxAmount = 0;
  if (taxRate > 0) {
    if (sale?.taxableAmount !== undefined && sale?.vatAmount !== undefined && Number(sale.taxRate) === taxRate) {
      taxable = Number(sale.taxableAmount);
      taxAmount = Number(sale.vatAmount);
    } else {
      taxable = grossBeforeWh / (1 + taxRate / 100);
      taxAmount = grossBeforeWh - taxable;
    }
  }

  const printWindow = window.open('', '_blank', 'width=850,height=900');
  if (!printWindow) {
    alert('Please allow popups to print the A4 invoice.');
    return;
  }

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${invoiceNo} - Standard Tax Invoice</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 12mm 14mm 14mm 14mm;
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            padding: 24px;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            color: #0f172a;
            background: #ffffff;
            font-size: 12px;
            line-height: 1.4;
            position: relative;
          }
          .watermark-container {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            pointer-events: none;
            overflow: hidden;
            z-index: 20;
          }
          .watermark {
            transform: rotate(38deg);
            font-size: 144px;
            font-weight: 800;
            color: ${(sale?.status === 'voided' || sale?.isVoided || sale?.deletedAt) ? 'rgba(220, 38, 38, 0.24)' : 'rgba(148, 163, 184, 0.28)'};
            pointer-events: none;
            user-select: none;
            white-space: nowrap;
            letter-spacing: 0.04em;
            font-family: Arial, sans-serif;
          }
          .invoice-box {
            max-width: 800px;
            min-height: 268mm;
            margin: 0 auto;
            position: relative;
            z-index: 1;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
          }
          .header-grid {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 20px;
            margin-bottom: 12px;
          }
          .company-title {
            font-size: 19px;
            font-weight: 900;
            color: #020617;
            text-transform: uppercase;
            letter-spacing: 0.02em;
            line-height: 1.2;
          }
          .company-underline {
            width: 100%;
            max-width: 280px;
            border-bottom: 2px solid #020617;
            margin-top: 6px;
          }
          .company-box {
            width: 270px;
            border: 1px solid #1e293b;
            border-radius: 4px;
            padding: 8px 10px;
            font-size: 11px;
            line-height: 1.35;
            background: #ffffff;
          }
          .voucher-title {
            text-align: right;
            font-weight: 800;
            font-size: 14px;
            color: #020617;
            margin-top: 6px;
          }
          .meta-grid {
            display: flex;
            justify-content: space-between;
            gap: 14px;
            margin: 14px 0;
          }
          .meta-box-left {
            flex: 7;
            border: 1px solid #1e293b;
            border-radius: 4px;
            padding: 8px 10px;
            font-size: 11.5px;
            line-height: 1.45;
            background: #ffffff;
          }
          .meta-box-right {
            flex: 5;
            border: 1px solid #1e293b;
            border-radius: 4px;
            padding: 8px 10px;
            font-size: 11.5px;
            line-height: 1.45;
            background: #ffffff;
          }
          .data-table {
            width: 100%;
            border-collapse: collapse;
            margin: 14px 0;
            border: 1px solid #1e293b;
            font-size: 11.5px;
          }
          .data-table th {
            background: #f1f5f9;
            color: #020617;
            font-weight: 700;
            text-align: left;
            padding: 7px 8px;
            border: 1px solid #94a3b8;
          }
          .data-table td {
            padding: 6px 8px;
            border: 1px solid #cbd5e1;
          }
          .text-right { text-align: right; }
          .text-center { text-align: center; }
          .font-mono { font-family: monospace; }
          .totals-layout {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 16px;
            margin-top: 10px;
          }
          .withholding-box {
            border: 1px solid #1e293b;
            border-radius: 4px;
            padding: 6px 10px;
            font-size: 11px;
            line-height: 1.4;
            background: #ffffff;
            min-width: 220px;
          }
          .summary-box {
            min-width: 255px;
            margin-left: auto;
            border: 1px solid #1e293b;
            border-radius: 4px;
            padding: 6px 10px;
            font-size: 11px;
            line-height: 1.45;
          }
          .summary-row {
            display: flex;
            justify-content: space-between;
            gap: 16px;
            white-space: nowrap;
          }
          .summary-total {
            display: flex;
            justify-content: space-between;
            gap: 16px;
            font-weight: 800;
            font-size: 12px;
            border-top: 1px solid #1e293b;
            padding-top: 4px;
            margin-top: 4px;
            white-space: nowrap;
          }
          .operators-section {
            margin-top: auto;
            padding-top: 18px;
            page-break-inside: avoid;
          }
          .operators-title {
            font-weight: 800;
            font-size: 10px;
            color: #020617;
            margin-bottom: 2px;
            text-transform: uppercase;
            letter-spacing: 0.04em;
          }
          .operators-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 8px;
            font-size: 9.5px;
            padding: 4px 8px;
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 4px;
            margin-bottom: 4px;
          }
          .operator-col {
            min-width: 0;
            border-right: 1px solid #e2e8f0;
            padding-right: 6px;
          }
          .operator-col:last-child {
            border-right: none;
            padding-right: 0;
          }
          .operator-label {
            color: #64748b;
            font-size: 8.5px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            display: block;
            margin-bottom: 1px;
          }
          .operator-name {
            font-weight: 700;
            color: #020617;
            font-size: 9.5px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            display: block;
          }
          .operator-date {
            font-size: 8.5px;
            color: #64748b;
            font-family: monospace;
            display: block;
          }
          .notice-text {
            text-align: center;
            font-weight: 800;
            font-size: 9.5px;
            color: #020617;
            text-transform: uppercase;
            margin: 4px 0 2px 0;
            letter-spacing: 0.04em;
          }
          .footer-divider {
            border-bottom: 1px solid #020617;
            margin-bottom: 3px;
          }
          .footer-bar {
            display: flex;
            justify-content: space-between;
            font-size: 9.5px;
            color: #64748b;
            font-family: monospace;
          }
          @media print {
            body { padding: 0; }
            .no-print { display: none !important; }
            .watermark-container {
              display: flex !important;
            }
            .watermark {
              display: block !important;
              color: rgba(148, 163, 184, 0.25) !important;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
          }
          .print-bar { text-align: center; margin-bottom: 16px; }
          .print-btn { padding: 8px 18px; background: #2563eb; color: #fff; border: none; border-radius: 6px; font-weight: bold; cursor: pointer; font-size: 13px; font-family: sans-serif; }
        </style>
      </head>
      <body>
        <div class="watermark-container">
          <div class="watermark">${(sale?.status === 'voided' || sale?.isVoided || sale?.deletedAt) ? 'Voided' : 'Attachment'}</div>
        </div>
        <div class="no-print print-bar">
          <button class="print-btn" onclick="window.print()">🖨️ Print A4 Invoice</button>
        </div>
        <div class="invoice-box">
          <!-- Header -->
          <div class="header-grid">
            <div style="flex: 1;">
              <div class="company-title">${orgName}</div>
              <div class="company-underline"></div>
            </div>
            <div>
              <div class="company-box">
                <div style="font-weight: 800; text-transform: uppercase;">${orgName}</div>
                <div>Tel: <span class="font-mono">${phone}</span></div>
                <div>Fax: <span class="font-mono">—</span></div>
                <div>Web: <span>—</span></div>
                <div>Email: <span>—</span></div>
                <div style="display: flex; justify-content: space-between; font-weight: 700; padding-top: 2px;">
                  <span>TIN:</span>
                  <span class="font-mono">${tin}</span>
                </div>
                <div style="display: flex; justify-content: space-between; font-weight: 700;">
                  <span>VAT:</span>
                  <span class="font-mono">${vatNo}</span>
                </div>
              </div>
              <div class="voucher-title">${isCredit ? 'Credit Sales Voucher' : 'Cash Sales Voucher'}</div>
            </div>
          </div>

          <!-- Metadata Boxes -->
          <div class="meta-grid">
            <div class="meta-box-left">
              <div><span style="color: #475569; font-weight: 600; display: inline-block; width: 75px;">Customer:</span> <b>${customerName}</b></div>
              <div><span style="color: #475569; font-weight: 600; display: inline-block; width: 75px;">Tin No.</span> <span class="font-mono">${customerTin || '—'}</span></div>
              <div><span style="color: #475569; font-weight: 600; display: inline-block; width: 75px;">Address:</span> ${customerAddress || '—'}</div>
              <div><span style="color: #475569; font-weight: 600; display: inline-block; width: 75px;">FS No:</span> <span class="font-mono">${cleanFsDigits}</span></div>
              <div><span style="color: #475569; font-weight: 600; display: inline-block; width: 75px;">MRC No:</span> <span class="font-mono">${cleanMrc}</span></div>
              <div><span style="color: #475569; font-weight: 600; display: inline-block; width: 75px;">Remark:</span> ${sale?.reference || sale?.notes || '—'}</div>
            </div>
            <div class="meta-box-right">
              <div style="display: flex; justify-content: space-between;"><span style="color: #475569; font-weight: 600;">Voucher No:</span> <b class="font-mono">${invoiceNo}</b></div>
              <div style="display: flex; justify-content: space-between;"><span style="color: #475569; font-weight: 600;">Date:</span> <span class="font-mono">${dateStr}</span></div>
              <div style="display: flex; justify-content: space-between;"><span style="color: #475569; font-weight: 600;">Store:</span> <span>${sale?.storeLocation || sale?.store || 'Main Store'}</span></div>
              ${sale?.purpose && sale.purpose !== 'Standard Sale' ? `<div style="display: flex; justify-content: space-between;"><span style="color: #475569; font-weight: 600;">Purpose:</span> <span>${sale.purpose}</span></div>` : ''}
              ${isCredit ? `<div style="display: flex; justify-content: space-between; color: #92400e; font-weight: 600; padding-top: 2px; border-top: 1px solid #e2e8f0;"><span>Term:</span> <span>Credit Sale</span></div>` : ''}
            </div>
          </div>

          <!-- Table -->
          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 35px;" class="text-center">SN</th>
                <th style="width: 105px;">Item Id</th>
                <th>Description</th>
                <th style="width: 55px;" class="text-center">Qty</th>
                <th style="width: 95px;" class="text-right">Price</th>
                <th style="width: 115px;" class="text-right">Amount (ETB)</th>
              </tr>
            </thead>
            <tbody>
              ${processed.map((it, idx) => {
                const rawItem = (sale?.items && sale.items[idx]) || {};
                const itemId = rawItem.code || rawItem.material?.code || it.code || `IT-${String(idx + 1).padStart(5, '0')}`;
                return `
                  <tr>
                    <td class="text-center font-mono" style="color: #475569;">${idx + 1}</td>
                    <td class="font-mono" style="color: #334155;">${itemId}</td>
                    <td style="font-weight: 600;">${it.desc} ${it.uom ? `[${it.uom}]` : ''}</td>
                    <td class="text-center font-mono" style="font-weight: 700;">${it.qty}</td>
                    <td class="text-right font-mono">${formatNumber(it.price, 2)}</td>
                    <td class="text-right font-mono" style="font-weight: 700;">${formatNumber(it.amount, 2)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>

          <!-- Totals & Left-Aligned Withholding -->
          <div class="totals-layout">
            <div>
              ${withholdingAmt > 0 ? `
              <div class="withholding-box">
                <div class="summary-row" style="color: #be123c; font-weight: 700;">
                  <span>Withholding (${sale?.withholdingRate || 2}%):</span>
                  <span class="font-mono">-ETB ${formatNumber(withholdingAmt, 2)}</span>
                </div>
                <div style="font-size: 10px; color: #475569; margin-top: 2px; white-space: nowrap;">
                  Deducted from Gross: <b class="font-mono" style="color: #0f172a;">ETB ${formatNumber(taxable + taxAmount, 2)}</b>
                </div>
              </div>` : ''}
            </div>

            <div class="summary-box">
              <div class="summary-row">
                <span style="color: #475569;">Taxable (TXBL1):</span>
                <span class="font-mono">ETB ${formatNumber(taxable, 2)}</span>
              </div>
              <div class="summary-row">
                <span style="color: #475569;">VAT (${taxRate}%):</span>
                <span class="font-mono">ETB ${formatNumber(taxAmount, 2)}</span>
              </div>
              <div class="summary-total">
                <span>Total (ETB):</span>
                <span class="font-mono">ETB ${formatNumber(subtotal, 2)}</span>
              </div>
              ${isCredit ? `
                <div style="border-top: 1px dashed #cbd5e1; margin-top: 4px; padding-top: 4px; font-size: 11px;">
                  <div class="summary-row" style="color: #047857;">
                    <span>Amount Paid:</span>
                    <span class="font-mono">ETB ${formatNumber(sale?.amountPaid || 0, 2)}</span>
                  </div>
                  <div class="summary-row" style="color: #b91c1c; font-weight: 700;">
                    <span>Balance Due:</span>
                    <span class="font-mono">ETB ${formatNumber(Math.max(0, subtotal - (Number(sale?.amountPaid) || 0)), 2)}</span>
                  </div>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- Voucher Operators (Workflow) - Compact & Space-Optimized -->
          <div class="operators-section">
            <div class="operators-title">Voucher Operators</div>
            <div class="operators-grid">
              <div class="operator-col">
                <span class="operator-label">Prepared by</span>
                <span class="operator-name">${preparedByName}</span>
                <span class="operator-date">on ${preparedDate}</span>
              </div>
              <div class="operator-col">
                <span class="operator-label">Approved by</span>
                <span class="operator-name">${approvedByName !== '—' ? approvedByName : 'System / Manager'}</span>
                <span class="operator-date">${approvedDate ? `on ${approvedDate}` : (sale?.status === 'approved' || sale?.approvedBy ? 'Approved' : 'Pending')}</span>
              </div>
              <div class="operator-col">
                <span class="operator-label">Received by</span>
                <span class="operator-name">${customerName}</span>
                <span class="operator-date">(Customer Acceptance)</span>
              </div>
            </div>

            <div class="notice-text">INVALID WITHOUT FISCAL OR REFUND ATTACHED</div>
            <div class="footer-divider"></div>
            <div class="footer-bar">
              <span>ERP System Made By ${orgName} System</span>
              <span>1/1</span>
            </div>
          </div>
        </div>
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
};
