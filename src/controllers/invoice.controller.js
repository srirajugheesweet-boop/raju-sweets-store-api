import { getAdminFirestore } from '../utils/firebaseAdmin.js';

/**
 * Serializes Firestore Timestamp / Date fields cleanly to ISO/epoch-compatible objects.
 */
const serializeRecord = (docSnap) => {
  const data = docSnap.data() || {};
  const serialized = { id: docSnap.id, ...data };

  if (data.createdAt && typeof data.createdAt.toDate === 'function') {
    serialized.createdAt = {
      seconds: data.createdAt.seconds,
      nanoseconds: data.createdAt.nanoseconds,
      iso: data.createdAt.toDate().toISOString()
    };
  }
  if (data.updatedAt && typeof data.updatedAt.toDate === 'function') {
    serialized.updatedAt = {
      seconds: data.updatedAt.seconds,
      nanoseconds: data.updatedAt.nanoseconds,
      iso: data.updatedAt.toDate().toISOString()
    };
  }
  return serialized;
};

/**
 * Finds an invoice record by orderId, billId, or Firestore document ID across orders & bills.
 */
async function findInvoiceRecord(rawInvoiceId) {
  const invoiceId = decodeURIComponent(String(rawInvoiceId || '')).trim();
  if (!invoiceId) return null;

  const db = getAdminFirestore();

  // 1. Search root 'bills' by billId field
  const billByIdSnap = await db.collection('bills').where('billId', '==', invoiceId).limit(1).get();
  if (!billByIdSnap.empty) {
    return { recordType: 'bill', record: serializeRecord(billByIdSnap.docs[0]) };
  }

  // 2. Search root 'orders' by orderId field
  const orderByIdSnap = await db.collection('orders').where('orderId', '==', invoiceId).limit(1).get();
  if (!orderByIdSnap.empty) {
    return { recordType: 'order', record: serializeRecord(orderByIdSnap.docs[0]) };
  }

  // 3. Direct document ID lookup in 'bills'
  const billDocSnap = await db.collection('bills').doc(invoiceId).get();
  if (billDocSnap.exists) {
    return { recordType: 'bill', record: serializeRecord(billDocSnap) };
  }

  // 4. Direct document ID lookup in 'orders'
  const orderDocSnap = await db.collection('orders').doc(invoiceId).get();
  if (orderDocSnap.exists) {
    return { recordType: 'order', record: serializeRecord(orderDocSnap) };
  }

  // 5. Fallback: collectionGroup search in stores/*/bills
  try {
    const subBillSnap = await db.collectionGroup('bills').where('billId', '==', invoiceId).limit(1).get();
    if (!subBillSnap.empty) {
      return { recordType: 'bill', record: serializeRecord(subBillSnap.docs[0]) };
    }
  } catch (err) {
    console.warn('CollectionGroup bills lookup skipped:', err.message);
  }

  return null;
}

/**
 * Fetches invoice branding settings (logoUrl, signatureUrl) from settings/invoice.
 */
async function getInvoiceSettingsDoc() {
  try {
    const db = getAdminFirestore();
    const snap = await db.collection('settings').doc('invoice').get();
    if (snap.exists) {
      const data = snap.data() || {};
      return {
        logoUrl: data.logoUrl || '',
        signatureUrl: data.signatureUrl || ''
      };
    }
  } catch (err) {
    console.warn('Could not load settings/invoice:', err.message);
  }
  return { logoUrl: '', signatureUrl: '' };
}

/**
 * GET /api/invoices/:invoiceId
 * Public endpoint strictly for invoice details page (/appinvoices/:invoiceId).
 * Returns the full invoice and branding settings directly with no login or phone gate.
 */
export const getPublicInvoiceMeta = async (req, res, next) => {
  try {
    const { invoiceId } = req.params;
    const found = await findInvoiceRecord(invoiceId);

    if (!found) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found.'
      });
    }

    const { recordType, record } = found;
    const invoiceSettings = await getInvoiceSettingsDoc();
    const displayId = record.billId || record.orderId || record.id;

    return res.status(200).json({
      success: true,
      data: {
        invoiceId: displayId,
        recordType,
        invoice: record,
        invoiceSettings
      }
    });
  } catch (error) {
    console.error('Public invoice fetch error:', error);
    next(error);
  }
};

// Keep POST /verify route working identically if invoked
export const verifyAndGetPublicInvoice = getPublicInvoiceMeta;
