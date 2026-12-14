import { jsPDF } from 'jspdf';
import { format, parseISO } from 'date-fns';

export function formatConfirmationDate(dateStr) {
  if (!dateStr) return '-';
  try {
    return format(parseISO(dateStr), 'EEE, dd MMM yyyy');
  } catch {
    return dateStr;
  }
}

export function formatPaymentMethodLabel(primary = {}, totalPaid = 0, onlinePaid = 0, venuePaid = 0) {
  const provider = (primary.payment_provider || '').toUpperCase();
  const method = (primary.payment_method || '').toUpperCase();
  const venueMethod = (primary.last_collection_method || '').toUpperCase();
  const source = (primary.booking_source || '').toUpperCase();
  const isManual =
    provider === 'MANUAL' ||
    ['ADMIN_MANUAL', 'WALK_IN', 'PHONE'].includes(source);

  const normalizeOnlineMethod = (m) => {
    if (!m || m === 'RAZORPAY') return 'Razorpay Online';
    if (m === 'UPI') return 'Razorpay (UPI)';
    if (m === 'CARD') return 'Razorpay (Card)';
    if (m === 'NETBANKING') return 'Razorpay (Netbanking)';
    if (m === 'WALLET') return 'Razorpay (Wallet)';
    return `Razorpay (${m})`;
  };

  const normalizeVenueMethod = (m) => {
    if (m === 'CASH') return 'Cash (At Venue)';
    if (m === 'UPI') return 'UPI (At Venue)';
    if (m === 'CARD') return 'Card (At Venue)';
    if (m) return `${m} (At Venue)`;
    return 'At Venue';
  };

  if (onlinePaid > 0 && venuePaid > 0) {
    return `${normalizeOnlineMethod(method)} + ${normalizeVenueMethod(venueMethod)}`;
  }

  if (isManual) {
    if (totalPaid <= 0) {
      return 'Pay at Venue (Cash / UPI)';
    }
    return normalizeVenueMethod(method || venueMethod);
  }

  if (venuePaid > 0 && onlinePaid <= 0) {
    return normalizeVenueMethod(venueMethod || method);
  }

  return normalizeOnlineMethod(method);
}

export function downloadBookingReceiptPdf({
  bookingId,
  customerName,
  customerPhone,
  bookingDatesText,
  timeSlotsText,
  totalAmount,
  amountPaid,
  remainingBalance,
  paymentMethod,
  paymentStatusLabel,
  paymentId,
  paymentOrderId,
  utrNumber,
}) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  // Header band
  doc.setFillColor(12, 12, 12);
  doc.roundedRect(margin, y, contentWidth, 34, 3, 3, 'F');

  // Neon lime top accent stripe
  doc.setFillColor(158, 255, 0);
  doc.rect(margin, y, contentWidth, 2.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('APEX SPORTS ARENA', margin + 7, y + 13);

  doc.setTextColor(158, 255, 0);
  doc.setFontSize(9.5);
  doc.text('OFFICIAL BOOKING RECEIPT', margin + 7, y + 20);

  doc.setTextColor(195, 195, 195);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Maragatham St, Guduvancheri, TN 603202 · Open 24/7 · +91 93619 32501', margin + 7, y + 27.5);

  // Confirmed badge on right side of header
  const badgeW = 34;
  const badgeX = margin + contentWidth - badgeW - 7;
  doc.setFillColor(158, 255, 0);
  doc.roundedRect(badgeX, y + 9, badgeW, 8.5, 2, 2, 'F');
  doc.setTextColor(12, 12, 12);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('CONFIRMED', badgeX + badgeW / 2, y + 14.7, { align: 'center' });

  doc.setTextColor(180, 180, 180);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const generatedStr = format(new Date(), 'dd MMM yyyy, hh:mm a');
  doc.text(`Issued: ${generatedStr}`, margin + contentWidth - 7, y + 27.5, {
    align: 'right',
  });

  y += 42;

  // Section 1: Booking Details
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('BOOKING DETAILS', margin, y);
  y += 4;

  const bookingRows = [
    ['Booking ID', String(bookingId || '-')],
    ['Customer Name', String(customerName || '-')],
    ['Mobile Number', String(customerPhone || '-')],
    ['Booking Date', String(bookingDatesText || '-')],
    ['Selected Time Slot', String(timeSlotsText || '-')],
    ['Booking Status', 'CONFIRMED'],
  ];

  const labelColW = 52;
  const valueColW = contentWidth - labelColW - 10;

  bookingRows.forEach(([label, val], idx) => {
    const wrappedVal = doc.splitTextToSize(val, valueColW);
    const rowHeight = Math.max(10, wrappedVal.length * 4.8 + 5);

    if (idx % 2 === 0) {
      doc.setFillColor(248, 250, 248);
    } else {
      doc.setFillColor(255, 255, 255);
    }
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentWidth, rowHeight, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(75, 85, 99);
    doc.text(label, margin + 5, y + 6.4);

    doc.setFont('helvetica', idx === 0 || idx === 5 ? 'bold' : 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 39);
    doc.text(wrappedVal, margin + labelColW + 5, y + 6.4);

    y += rowHeight;
  });

  y += 10;

  // Section 2: Payment Summary
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('PAYMENT SUMMARY', margin, y);
  y += 4;

  const paymentRows = [
    ['Payment Method', String(paymentMethod || '-')],
    ['Payment Status', String(paymentStatusLabel || 'PAID')],
    ['Total Amount', `Rs. ${Number(totalAmount || 0)}`],
    ['Amount Paid', `Rs. ${Number(amountPaid || 0)}`],
    ['Remaining Balance', `Rs. ${Number(remainingBalance || 0)}${Number(remainingBalance || 0) > 0 ? ' (Payable at Venue)' : ''}`],
  ];

  if (paymentId) paymentRows.push(['Razorpay Payment ID', String(paymentId)]);
  if (paymentOrderId) paymentRows.push(['Razorpay Order ID', String(paymentOrderId)]);
  if (utrNumber) paymentRows.push(['Transaction / UTR Ref', String(utrNumber)]);

  paymentRows.forEach(([label, val], idx) => {
    const wrappedVal = doc.splitTextToSize(val, valueColW);
    const rowHeight = Math.max(10, wrappedVal.length * 4.8 + 5);
    const isHighlightRow = label === 'Amount Paid';

    if (isHighlightRow) {
      doc.setFillColor(240, 253, 224);
    } else if (idx % 2 === 0) {
      doc.setFillColor(248, 250, 248);
    } else {
      doc.setFillColor(255, 255, 255);
    }
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentWidth, rowHeight, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(75, 85, 99);
    doc.text(label, margin + 5, y + 6.4);

    doc.setFont('helvetica', isHighlightRow || label === 'Remaining Balance' ? 'bold' : 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 39);
    doc.text(wrappedVal, margin + labelColW + 5, y + 6.4);

    y += rowHeight;
  });

  y += 12;

  // Footer note box
  doc.setFillColor(245, 247, 244);
  doc.setDrawColor(212, 222, 204);
  doc.roundedRect(margin, y, contentWidth, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(17, 24, 39);
  doc.text('Important Venue Instructions', margin + 5, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(75, 85, 99);
  doc.text(
    '• Please arrive 10 minutes before your scheduled slot and show this Booking ID at the reception desk.',
    margin + 5,
    y + 13.5
  );
  doc.text(
    '• Any remaining balance shown above is payable at the venue via Cash or UPI before play begins.',
    margin + 5,
    y + 19
  );

  const safeId = String(bookingId || 'BOOKING').replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `Apex-Sports-Arena-Receipt-${safeId}.pdf`;
  doc.save(filename);
  return filename;
}
