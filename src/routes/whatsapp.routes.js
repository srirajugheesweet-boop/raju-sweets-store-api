import express from 'express';
import { 
  sendWhatsAppMessage, 
  sendOrderReadyNotification, 
  sendOrderConfirmationNotification,
  sendInvoiceNotification,
  sendQuotationNotification
} from '../controllers/whatsapp.controller.js';

const router = express.Router();

// Route to send a WhatsApp message
router.post('/send', sendWhatsAppMessage);

// Route to send the "Order Ready" template
router.post('/send-order-ready', sendOrderReadyNotification);

// Route to send the invoice template (orders & bills) via /appinvoices/:invoiceId
router.post('/send-order-confirmation', sendOrderConfirmationNotification);
router.post('/send-invoice', sendInvoiceNotification);

// Route to upload quotation to Cloudinary and return URL
router.post('/send-quotation', sendQuotationNotification);

export default router;
