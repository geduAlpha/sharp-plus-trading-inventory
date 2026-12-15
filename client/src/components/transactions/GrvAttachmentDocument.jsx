import React from 'react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

function formatDdMmYyyy(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function formatDateTime(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function formatMoney2(val) {
  return Number(val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function isGrvVoucher(txn) {
  if (!txn) return false;
  const vt = String(txn.voucherType || '').toLowerCase();
  const vn = String(txn.voucherNo || '').toUpperCase();
  return (
    vt === 'cash_grv' ||
    vt === 'credit_grv' ||
    vt === 'positive_adj' ||
    vt === 'negative_adj' ||
    vn.startsWith('CGRV') ||
    vn.startsWith('CRGRV') ||
    vn.startsWith('PSAV') ||
    vn.startsWith('NSAV')
  );
}

export function buildGrvTitle(txn) {
  const vt = String(txn?.voucherType || '').toLowerCase();
  const vn = String(txn?.voucherNo || '').toUpperCase();
  if (vt === 'credit_grv' || vn.startsWith('CRGRV')) {
    return 'Credit Goods Receiving Voucher';
  }
  if (vt === 'positive_adj' || vn.startsWith('PSAV')) {
    return 'Positive Stock Adjustment Voucher';
  }
  if (vt === 'negative_adj' || vn.startsWith('NSAV')) {
    return 'Negative Stock Adjustment Voucher';
  }
  return 'Cash Goods Receiving Voucher';
}

export async function exportGrvElementToPdf(element, fileName = 'GRV_Voucher.pdf') {
  if (!element) return;
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff',
    logging: false,
  });
  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const pdfWidth = pdf.internal.pageSize.getWidth();
  const pdfHeight = pdf.internal.pageSize.getHeight();
  const imgProps = pdf.getImageProperties(imgData);
  const renderHeight = Math.min(pdfHeight, (imgProps.height * pdfWidth) / imgProps.width);
  pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, renderHeight);
  pdf.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}

export function printGrvElement(element, title = 'GRV Attachment') {
  if (!element) {
    window.print();
    return;
  }
  const printWin = window.open('', '_blank', 'width=900,height=1100');
  if (!printWin) {
    window.print();
    return;
  }
  printWin.document.open();
  printWin.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${title}</title>
        <style>
          @page { size: A4 portrait; margin: 10mm; }
          * { box-sizing: border-box; }
          body { margin: 0; padding: 0; background: #fff; font-family: Arial, Helvetica, sans-serif; color: #111827; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        </style>
      </head>
      <body>
        ${element.outerHTML}
        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); window.close(); }, 180);
          };
        </script>
      </body>
    </html>
  `);
  printWin.document.close();
}

const GrvAttachmentDocument = React.forwardRef(function GrvAttachmentDocument(
  { txn, companyInfo, suppliers = [] },
  ref
) {
  if (!txn) return null;

  const companyName = companyInfo?.companyName || companyInfo?.name || 'Sharp Plus Trading';
  const companyTel = companyInfo?.phone || companyInfo?.tel || '';
  const companyFax = companyInfo?.fax || '';
  const companyWeb = companyInfo?.website || companyInfo?.web || '';
  const companyEmail = companyInfo?.systemEmail || companyInfo?.email || '';
  const companyTin = companyInfo?.tinNumber || companyInfo?.tin || '';
  const companyVat = companyInfo?.vatNumber || companyInfo?.vat || '';

  const supplierObj =
    (txn.supplier && typeof txn.supplier === 'object' ? txn.supplier : null) ||
    (Array.isArray(suppliers) ? suppliers : []).find((s) => s._id === txn.supplier) ||
    null;

  const isAdjustment =
    String(txn.voucherType || '').toLowerCase().includes('adj') ||
    String(txn.voucherNo || '').toUpperCase().startsWith('PSAV') ||
    String(txn.voucherNo || '').toUpperCase().startsWith('NSAV');

  const partyLabel = isAdjustment ? 'Employee' : 'Supplier';
  const supplierName = isAdjustment
    ? (txn.employee?.name || txn.employeeName || supplierObj?.name || '—')
    : (supplierObj?.name || txn.supplierName || txn.customerName || '—');
  const supplierTin = isAdjustment
    ? (txn.employeeCode || txn.employeePhone || '')
    : (supplierObj?.tin || txn.tin || '');
  const supplierAddress = supplierObj?.address || txn.supplierAddress || '';
  const remark = txn.remark || txn.reason || txn.notes || '';

  const voucherNo = txn.voucherNo || '—';
  const dateLabel = formatDateTime(txn.date || txn.createdAt);
  const storeName = txn.consigneeUnit || txn.storeLocation || 'Main store';
  const voucherTitle = buildGrvTitle(txn);

  const rawItems =
    Array.isArray(txn.items) && txn.items.length > 0
      ? txn.items
      : txn.material
        ? [
            {
              material: txn.material,
              quantity: txn.quantity || 0,
              uom: txn.uom || txn.material?.unit || 'Pcs',
              unitCost: txn.unitCost || txn.material?.unitCost || 0,
              subTotal: txn.totalAmount || 0,
            },
          ]
        : [];

  const rows = rawItems.map((it, idx) => {
    const baseName = it.articleName || it.materialName || it.material?.name || `Item #${idx + 1}`;
    const parts = [baseName];
    const batch = it.batchNumber || it.serialNumber;
    if (batch) parts.push(`[Batch No = ${batch}]`);
    if (it.prodDate) parts.push(`[Prod.Date = ${String(it.prodDate).slice(0, 10)}]`);
    if (it.expiryDate) parts.push(`[Expiry Date = ${String(it.expiryDate).slice(0, 10)}]`);
    if (it.description && !baseName.includes(it.description)) {
      parts.push(`- ${it.description}`);
    }

    const qty = Number(it.quantity || 0);
    const unitAmt = Number(it.unitCost ?? it.unitPrice ?? it.material?.unitCost ?? 0);
    const lineTotal = Number(it.subTotal ?? it.totalCost ?? qty * unitAmt);

    return {
      sn: idx + 1,
      description: parts.join(''),
      qty: qty.toFixed(3),
      uom: it.uom || it.material?.unit || 'Pcs',
      unitAmount: unitAmt.toFixed(3),
      total: lineTotal.toFixed(3),
      numericTotal: lineTotal,
    };
  });

  const computedSub = rows.reduce((s, r) => s + r.numericTotal, 0);
  const subTotal = Number(txn.subTotal || computedSub || 0);
  const vatAmount = Number(txn.vatAmount || 0);
  const grandTotal = Number(txn.totalAmount || subTotal + vatAmount);

  const isVoided = Boolean(txn.isVoided || txn.deletedAt || txn.status === 'voided');
  const watermarkText = isVoided ? 'VOIDED' : 'Attachment';

  const preparedBy =
    txn.performedBy?.name ||
    txn.preparedBy?.name ||
    txn.operatorName ||
    'System';
  const preparedDate = formatDdMmYyyy(txn.date || txn.createdAt);
  const approvedBy = txn.approvedBy?.name || '';
  const approvedDate = txn.approvedAt ? formatDdMmYyyy(txn.approvedAt) : '';

  return (
    <div
      ref={ref}
      style={{
        position: 'relative',
        backgroundColor: '#ffffff',
        color: '#111827',
        fontFamily: 'Arial, Helvetica, sans-serif',
        fontSize: '11px',
        lineHeight: 1.35,
        padding: '28px 30px 22px 30px',
        minHeight: '760px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        border: '1px solid #cbd5e1',
        overflow: 'hidden',
      }}
    >
      {/* Diagonal Watermark */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'none',
          zIndex: 20,
        }}
      >
        <div
          style={{
            transform: 'rotate(-32deg)',
            fontSize: '124px',
            fontWeight: 900,
            letterSpacing: '0.04em',
            color: isVoided ? 'rgba(220, 38, 38, 0.16)' : 'rgba(148, 163, 184, 0.24)',
            userSelect: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          {watermarkText}
        </div>
      </div>

      {/* Main Content */}
      <div style={{ position: 'relative', zIndex: 1 }}>
        {/* Top Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '16px',
            marginBottom: '8px',
          }}
        >
          <div style={{ paddingTop: '10px', flex: 1 }}>
            <div
              style={{
                fontSize: '14px',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.02em',
                color: '#0f172a',
              }}
            >
              {companyName}
            </div>
          </div>

          <div
            style={{
              width: '260px',
              border: '1px solid #475569',
              padding: '5px 8px',
              fontSize: '10.5px',
              backgroundColor: 'rgba(255,255,255,0.9)',
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: '2px', textTransform: 'uppercase' }}>
              {companyName}
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10px' }}>
              <tbody>
                <tr>
                  <td style={{ width: '48px', padding: '0.5px 0' }}>Tel:</td>
                  <td style={{ padding: '0.5px 0' }}>{companyTel}</td>
                </tr>
                <tr>
                  <td style={{ padding: '0.5px 0' }}>Fax:</td>
                  <td style={{ padding: '0.5px 0' }}>{companyFax}</td>
                </tr>
                <tr>
                  <td style={{ padding: '0.5px 0' }}>Web:</td>
                  <td style={{ padding: '0.5px 0' }}>{companyWeb}</td>
                </tr>
                <tr>
                  <td style={{ padding: '0.5px 0' }}>Email:</td>
                  <td style={{ padding: '0.5px 0' }}>{companyEmail}</td>
                </tr>
                <tr>
                  <td style={{ padding: '0.5px 0', fontWeight: 700 }}>TIN:</td>
                  <td style={{ padding: '0.5px 0', fontWeight: 700 }}>{companyTin}</td>
                </tr>
                <tr>
                  <td style={{ padding: '0.5px 0' }}>VAT:</td>
                  <td style={{ padding: '0.5px 0' }}>{companyVat}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Horizontal Rule + Voucher Title */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            marginBottom: '10px',
          }}
        >
          <div style={{ flex: 1, borderTop: '1.5px solid #475569' }} />
          <div
            style={{
              fontSize: '15px',
              fontWeight: 700,
              color: '#0f172a',
              whiteSpace: 'nowrap',
            }}
          >
            {voucherTitle}
          </div>
        </div>

        {/* Supplier & Voucher Metadata Boxes */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1.35fr 1fr',
            gap: '20px',
            marginBottom: '12px',
          }}
        >
          {/* Left Box: Supplier */}
          <div
            style={{
              border: '1px solid #94a3b8',
              padding: '6px 10px',
              backgroundColor: 'rgba(255,255,255,0.82)',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5px' }}>
              <tbody>
                <tr>
                  <td style={{ width: '68px', padding: '1.5px 0', color: '#334155' }}>{partyLabel}</td>
                  <td style={{ padding: '1.5px 0', fontWeight: 500 }}>{supplierName}</td>
                </tr>
                <tr>
                  <td style={{ padding: '1.5px 0', color: '#334155' }}>{isAdjustment ? 'Code / Tel' : 'Tin No.'}</td>
                  <td style={{ padding: '1.5px 0' }}>{supplierTin}</td>
                </tr>
                <tr>
                  <td style={{ padding: '1.5px 0', color: '#334155' }}>Address</td>
                  <td style={{ padding: '1.5px 0' }}>{supplierAddress}</td>
                </tr>
                <tr>
                  <td style={{ padding: '1.5px 0', color: '#334155' }}>Remark</td>
                  <td style={{ padding: '1.5px 0' }}>{remark}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Right Box: Voucher Info */}
          <div
            style={{
              border: '1px solid #94a3b8',
              padding: '6px 10px',
              backgroundColor: 'rgba(255,255,255,0.82)',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5px' }}>
              <tbody>
                <tr>
                  <td style={{ width: '74px', padding: '1.5px 0', color: '#334155' }}>Voucher No</td>
                  <td style={{ padding: '1.5px 0', fontWeight: 600 }}>{voucherNo}</td>
                </tr>
                <tr>
                  <td style={{ padding: '1.5px 0', color: '#334155' }}>Date</td>
                  <td style={{ padding: '1.5px 0' }}>{dateLabel}</td>
                </tr>
                <tr>
                  <td style={{ padding: '1.5px 0', color: '#334155' }}>Store</td>
                  <td style={{ padding: '1.5px 0' }}>=&gt;{storeName}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Items Table */}
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: '10.5px',
            marginBottom: '12px',
            backgroundColor: 'rgba(255,255,255,0.85)',
          }}
        >
          <thead>
            <tr>
              <th
                style={{
                  border: '1px solid #94a3b8',
                  padding: '4px 6px',
                  textAlign: 'left',
                  width: '34px',
                  fontWeight: 700,
                }}
              >
                SN
              </th>
              <th
                style={{
                  border: '1px solid #94a3b8',
                  padding: '4px 6px',
                  textAlign: 'left',
                  fontWeight: 700,
                }}
              >
                Description
              </th>
              <th
                style={{
                  border: '1px solid #94a3b8',
                  padding: '4px 6px',
                  textAlign: 'right',
                  width: '70px',
                  fontWeight: 700,
                }}
              >
                Qty
              </th>
              <th
                style={{
                  border: '1px solid #94a3b8',
                  padding: '4px 6px',
                  textAlign: 'left',
                  width: '62px',
                  fontWeight: 700,
                }}
              >
                UOM
              </th>
              <th
                style={{
                  border: '1px solid #94a3b8',
                  padding: '4px 6px',
                  textAlign: 'right',
                  width: '88px',
                  fontWeight: 700,
                }}
              >
                Unit Amount
              </th>
              <th
                style={{
                  border: '1px solid #94a3b8',
                  padding: '4px 6px',
                  textAlign: 'right',
                  width: '94px',
                  fontWeight: 700,
                }}
              >
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.sn}>
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '4px 6px',
                    verticalAlign: 'top',
                  }}
                >
                  {r.sn}
                </td>
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '4px 6px',
                    verticalAlign: 'top',
                  }}
                >
                  {r.description}
                </td>
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '4px 6px',
                    textAlign: 'right',
                    verticalAlign: 'top',
                  }}
                >
                  {r.qty}
                </td>
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '4px 6px',
                    verticalAlign: 'top',
                  }}
                >
                  {r.uom}
                </td>
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '4px 6px',
                    textAlign: 'right',
                    verticalAlign: 'top',
                  }}
                >
                  {r.unitAmount}
                </td>
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '4px 6px',
                    textAlign: 'right',
                    verticalAlign: 'top',
                  }}
                >
                  {r.total}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Totals Box (Right-Aligned) */}
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <table
            style={{
              width: '320px',
              borderCollapse: 'collapse',
              fontSize: '10.5px',
              backgroundColor: 'rgba(255,255,255,0.88)',
            }}
          >
            <tbody>
              <tr>
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '3px 6px',
                    fontWeight: 700,
                    width: '120px',
                  }}
                >
                  Sub Total
                </td>
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '3px 6px',
                    textAlign: 'right',
                    width: '90px',
                  }}
                />
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '3px 6px',
                    textAlign: 'right',
                    fontWeight: 700,
                    width: '110px',
                  }}
                >
                  {formatMoney2(subTotal)}
                </td>
              </tr>
              <tr>
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '3px 6px',
                    fontWeight: 700,
                  }}
                >
                  {vatAmount > 0 ? 'VAT (15%)' : 'Not Taxable'}
                </td>
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '3px 6px',
                    textAlign: 'right',
                    fontWeight: 700,
                  }}
                >
                  {formatMoney2(subTotal)}
                </td>
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '3px 6px',
                    textAlign: 'right',
                    fontWeight: 700,
                  }}
                >
                  {formatMoney2(vatAmount)}
                </td>
              </tr>
              <tr>
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '3px 6px',
                    fontWeight: 700,
                  }}
                >
                  Grand Total
                </td>
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '3px 6px',
                    textAlign: 'right',
                  }}
                />
                <td
                  style={{
                    border: '1px solid #94a3b8',
                    padding: '3px 6px',
                    textAlign: 'right',
                    fontWeight: 700,
                  }}
                >
                  {formatMoney2(grandTotal)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Footer: Voucher Operators + ERP Footer (matches Sales Attachment style) */}
      <div style={{ position: 'relative', zIndex: 1, marginTop: '36px' }}>
        <div
          style={{
            fontWeight: 700,
            fontSize: '10px',
            marginBottom: '4px',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            color: '#0f172a',
          }}
        >
          Voucher Operators
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: '8px',
            padding: '6px 10px',
            backgroundColor: '#f8fafc',
            border: '1px solid #cbd5e1',
            borderRadius: '4px',
            fontSize: '9.5px',
            marginBottom: '8px',
          }}
        >
          <div style={{ minWidth: 0, paddingRight: '6px', borderRight: '1px solid #cbd5e1' }}>
            <span style={{ color: '#64748b', fontWeight: 700, textTransform: 'uppercase', fontSize: '8.5px', display: 'block' }}>
              Prepared by
            </span>
            <span style={{ fontWeight: 700, color: '#020617', display: 'block', fontSize: '10px' }}>
              {preparedBy}
            </span>
            <span style={{ color: '#64748b', fontFamily: 'monospace', fontSize: '8.5px', display: 'block' }}>
              {preparedDate ? `on ${preparedDate}` : '—'}
            </span>
          </div>

          <div style={{ minWidth: 0, padding: '0 6px', borderRight: '1px solid #cbd5e1' }}>
            <span style={{ color: '#64748b', fontWeight: 700, textTransform: 'uppercase', fontSize: '8.5px', display: 'block' }}>
              Approved by
            </span>
            <span style={{ fontWeight: 700, color: '#020617', display: 'block', fontSize: '10px' }}>
              {approvedBy || 'System / Manager'}
            </span>
            <span style={{ color: '#64748b', fontFamily: 'monospace', fontSize: '8.5px', display: 'block' }}>
              {approvedDate ? `on ${approvedDate}` : (txn.status === 'approved' || txn.status === 'posted' ? 'Approved' : 'Pending')}
            </span>
          </div>

          <div style={{ minWidth: 0, paddingLeft: '6px' }}>
            <span style={{ color: '#64748b', fontWeight: 700, textTransform: 'uppercase', fontSize: '8.5px', display: 'block' }}>
              Supplier / Received From
            </span>
            <span style={{ fontWeight: 700, color: '#020617', display: 'block', fontSize: '10px' }}>
              {supplierName}
            </span>
            <span style={{ color: '#64748b', fontSize: '8.5px', display: 'block' }}>
              ({storeName})
            </span>
          </div>
        </div>
        <div
          style={{
            borderTop: '1px solid #0f172a',
            paddingTop: '4px',
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '10px',
            color: '#1e293b',
          }}
        >
          <span>ERP System Made By Godoliyas General IT Solution System</span>
          <span>1/1</span>
        </div>
      </div>
    </div>
  );
});

export default GrvAttachmentDocument;
