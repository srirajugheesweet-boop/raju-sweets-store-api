/**
 * Meta WhatsApp Cloud API Controller
 * Sends template & text messages directly via https://graph.facebook.com
 */

/**
 * Sanitizes template parameter text for Meta WhatsApp Cloud API
 * (no newlines, tabs, or >4 consecutive spaces; non-empty).
 */
const sanitizeTemplateText = (val, fallback = '-') => {
  const cleaned = String(val ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || fallback;
};

/**
 * Formats a phone number to WhatsApp Cloud API standard (digits only with country code, no '+').
 * Example: "9876543210" or "+91 98765-43210" -> "919876543210"
 */
const formatPhoneForCloudApi = (to) => {
  let digits = String(to || '').replace(/^whatsapp:/i, '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) {
    digits = '91' + digits;
  }
  return digits;
};

/**
 * Shared helper to send a message via Meta WhatsApp Cloud API
 */
const sendWhatsAppCloudMessage = async ({ to, message, template }) => {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const apiVersion = process.env.WHATSAPP_API_VERSION || 'v21.0';

  if (
    !phoneNumberId ||
    !accessToken ||
    phoneNumberId.includes('your_') ||
    accessToken.includes('your_')
  ) {
    const configError = new Error(
      'WhatsApp Cloud API credentials (WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN) are not configured in .env.'
    );
    configError.statusCode = 500;
    throw configError;
  }

  const formattedTo = formatPhoneForCloudApi(to);
  if (!formattedTo) {
    const phoneError = new Error('Invalid recipient phone number.');
    phoneError.statusCode = 400;
    throw phoneError;
  }

  const endpoint = `https://graph.facebook.com/${apiVersion}/${phoneNumberId.trim()}/messages`;

  const payload = template
    ? {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: formattedTo,
        type: 'template',
        template
      }
    : {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: formattedTo,
        type: 'text',
        text: {
          preview_url: true,
          body: message
        }
      };

  console.log('WhatsApp Cloud API request:', {
    endpoint,
    to: formattedTo,
    type: payload.type,
    templateName: template?.name,
    components: template?.components
  });

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken.trim()}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok || data.error) {
    console.error('WhatsApp Cloud API error response:', JSON.stringify(data?.error || data));
    const apiMsg =
      data?.error?.error_user_msg ||
      data?.error?.message ||
      `WhatsApp Cloud API request failed with status ${response.status}`;
    const apiErr = new Error(apiMsg);
    apiErr.statusCode = response.status >= 400 && response.status < 600 ? response.status : 502;
    apiErr.details = data?.error;
    throw apiErr;
  }

  return {
    messageId: data?.messages?.[0]?.id || '',
    status: data?.messages?.[0]?.message_status || 'accepted',
    to: data?.contacts?.[0]?.wa_id || formattedTo,
    raw: data
  };
};

/**
 * Controller to send a freeform WhatsApp text message using Meta WhatsApp Cloud API
 * POST /api/whatsapp/send
 */
export const sendWhatsAppMessage = async (req, res, next) => {
  try {
    const { to, message } = req.body || {};

    if (!to || !String(to).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Recipient number "to" is required.'
      });
    }

    if (!message || !String(message).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Message body "message" is required.'
      });
    }

    const cloudRes = await sendWhatsAppCloudMessage({ to, message });

    return res.status(200).json({
      success: true,
      message: 'WhatsApp message sent successfully.',
      data: {
        messageId: cloudRes.messageId,
        status: cloudRes.status,
        to: cloudRes.to
      }
    });
  } catch (error) {
    console.error('WhatsApp Message Error:', error);
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
    }
    next(error);
  }
};

/**
 * Controller to send the "Order Ready" WhatsApp notification via Cloud API
 * POST /api/whatsapp/send-order-ready
 */
export const sendOrderReadyNotification = async (req, res, next) => {
  try {
    const { to, customerName, boxes, pendingAmount, paymentStatus } = req.body || {};

    if (!to || !String(to).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Recipient number "to" is required.'
      });
    }

    if (!customerName || !String(customerName).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Customer name "customerName" is required.'
      });
    }

    if (boxes === undefined || boxes === null || String(boxes).trim() === '') {
      return res.status(400).json({
        success: false,
        message: 'Number of boxes "boxes" is required.'
      });
    }

    if (!pendingAmount || !String(pendingAmount).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Pending amount "pendingAmount" is required.'
      });
    }

    if (!paymentStatus || !String(paymentStatus).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Payment status "paymentStatus" is required.'
      });
    }

    const templateName = (process.env.WHATSAPP_ORDER_READY_TEMPLATE_NAME || '').trim();
    const templateLang = (process.env.WHATSAPP_ORDER_READY_TEMPLATE_LANG || 'en').trim();

    let cloudRes;

    if (templateName) {
      cloudRes = await sendWhatsAppCloudMessage({
        to,
        template: {
          name: templateName,
          language: { code: templateLang },
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: sanitizeTemplateText(customerName) },
                { type: 'text', text: sanitizeTemplateText(boxes) },
                { type: 'text', text: sanitizeTemplateText(pendingAmount) },
                { type: 'text', text: sanitizeTemplateText(paymentStatus) }
              ]
            }
          ]
        }
      });
    } else {
      const message = `Hello ${String(customerName).trim()} 👋,

Greetings from RAJU GHEE SWEETS!

Your order is ready for delivery. 🚚

📦 Boxes: ${String(boxes).trim()}
💰 Pending Amount: ${String(pendingAmount).trim()}
💳 Payment Status: ${String(paymentStatus).trim()}

Please be ready to receive the delivery.

Thank you for your business! 😊`.replace(/\r\n/g, '\n');

      cloudRes = await sendWhatsAppCloudMessage({ to, message });
    }

    return res.status(200).json({
      success: true,
      message: 'WhatsApp "Order Ready" notification sent successfully.',
      data: {
        messageId: cloudRes.messageId,
        status: cloudRes.status,
        to: cloudRes.to
      }
    });
  } catch (error) {
    console.error('Order Ready Notification Error:', error);
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
    }
    next(error);
  }
};

/**
 * Helper to format an invoice date cleanly for the WhatsApp invoice template.
 */
const formatInvoiceDateForWhatsApp = (record = {}) => {
  try {
    if (record.createdAt?.seconds) {
      return new Date(record.createdAt.seconds * 1000).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
    }
    if (record.billDate && typeof record.billDate === 'string') {
      const parts = record.billDate.split('-').map(Number);
      if (parts.length === 3) {
        return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric'
        });
      }
    }
    if (record.date && typeof record.date === 'string') {
      return record.date;
    }
    if (record.deliveryDate && typeof record.deliveryDate === 'string') {
      const parts = record.deliveryDate.split('-').map(Number);
      if (parts.length === 3 && parts[0] > 1900) {
        return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric'
        });
      }
      return record.deliveryDate;
    }
  } catch {
    // ignore formatting fallback
  }
  return new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

/**
 * Controller to send the Invoice Ready WhatsApp template (clinet_invoice_template)
 * via Meta WhatsApp Cloud API with dynamic URL button (/appinvoices/:invoiceId).
 * No Cloudinary upload is performed.
 * POST /api/whatsapp/send-invoice
 * POST /api/whatsapp/send-order-confirmation
 */
export const sendInvoiceNotification = async (req, res, next) => {
  try {
    const { order, bill, invoice, phone } = req.body || {};
    const record = invoice || order || bill;

    if (!record) {
      return res.status(400).json({
        success: false,
        message: 'Invoice/order/bill details are required.'
      });
    }

    const to = phone || record.customerPhone || record.phone || '';
    if (!to || !String(to).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Customer phone is required.'
      });
    }

    const invoiceId = record.billId || record.orderId || record.id;
    if (!invoiceId) {
      return res.status(400).json({
        success: false,
        message: 'Invoice ID is required.'
      });
    }

    const customerName = sanitizeTemplateText(record.customerName, 'Valued Customer');
    const formattedAmount = Number(record.totalAmount || 0).toFixed(2);
    const formattedDate = sanitizeTemplateText(formatInvoiceDateForWhatsApp(record), new Date().toLocaleDateString('en-IN'));
    const encodedInvoiceId = encodeURIComponent(String(invoiceId));
    const baseUrl = (process.env.PUBLIC_APP_URL || 'https://software.srirajugheesweets.in').replace(/\/+$/, '');
    const invoiceUrl = `${baseUrl}/appinvoices/${encodedInvoiceId}`;

    const templateName = (process.env.WHATSAPP_INVOICE_TEMPLATE_NAME || 'clinet_invoice_template').trim();
    const templateLang = (process.env.WHATSAPP_INVOICE_TEMPLATE_LANG || 'en').trim();

    // Send Meta WhatsApp Cloud API template with:
    // Body params: {{1}} Customer Name, {{2}} Invoice ID, {{3}} Amount, {{4}} Date
    // CTA URL button param (index 0): include leading '/' because Meta template URL has /appinvoices{{1}}
    const buttonUrlParam = `/${encodedInvoiceId}`;
    const cloudRes = await sendWhatsAppCloudMessage({
      to,
      template: {
        name: templateName,
        language: {
          code: templateLang
        },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: customerName },
              { type: 'text', text: sanitizeTemplateText(invoiceId) },
              { type: 'text', text: formattedAmount },
              { type: 'text', text: formattedDate }
            ]
          },
          {
            type: 'button',
            sub_type: 'url',
            index: '0',
            parameters: [
              { type: 'text', text: buttonUrlParam }
            ]
          }
        ]
      }
    });

    return res.status(200).json({
      success: true,
      message: 'WhatsApp invoice template message sent successfully.',
      data: {
        messageId: cloudRes.messageId,
        status: cloudRes.status,
        to: cloudRes.to,
        templateName,
        invoiceUrl
      }
    });
  } catch (error) {
    console.error('Invoice WhatsApp Notification Error:', error);
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
    }
    next(error);
  }
};

// Backwards-compatible alias for /send-order-confirmation route
export const sendOrderConfirmationNotification = sendInvoiceNotification;

/**
 * Controller to upload Quotation to Cloudinary and optionally send via WhatsApp
 * POST /api/whatsapp/send-quotation
 */
export const sendQuotationNotification = async (req, res, next) => {
  try {
    const { quotation, quotationImage, previousPublicId } = req.body;
    if (!quotation) {
      return res.status(400).json({ success: false, message: 'Quotation data is required.' });
    }

    let quotationUrl = quotation.cloudinaryUrl || '';
    let publicId = quotation.cloudinaryPublicId || '';

    // Delete previous upload if updating an edited quotation
    if (previousPublicId) {
      try {
        const { v2: cloudinary } = await import('cloudinary');
        await cloudinary.uploader.destroy(previousPublicId);
        console.log('Deleted previous Cloudinary quotation asset:', previousPublicId);
      } catch (delErr) {
        console.warn('Could not delete previous asset:', delErr.message);
      }
    }

    // Upload new image if sent
    if (quotationImage && quotationImage.trim().startsWith('data:image')) {
      const { v2: cloudinary } = await import('cloudinary');
      const sanitizedNo = (quotation.quotationNo || `QT_${Date.now()}`).toString().replace(/[^a-zA-Z0-9_-]/g, '_');
      const uploadRes = await cloudinary.uploader.upload(quotationImage, {
        folder: 'quotations',
        public_id: `${sanitizedNo}_${Date.now()}`,
        resource_type: 'image'
      });
      quotationUrl = uploadRes.secure_url;
      publicId = uploadRes.public_id;
    }

    return res.status(200).json({
      success: true,
      message: 'Quotation processed successfully.',
      data: {
        quotationUrl,
        publicId
      }
    });
  } catch (error) {
    console.error('Quotation API Error:', error);
    next(error);
  }
};
