import express from 'express';
import {
  getPublicInvoiceMeta,
  verifyAndGetPublicInvoice
} from '../controllers/invoice.controller.js';

const router = express.Router();

// Get public invoice metadata + masked customer mobile number
router.get('/:invoiceId', getPublicInvoiceMeta);

// Verify customer mobile number and return full invoice payload
router.post('/:invoiceId/verify', verifyAndGetPublicInvoice);

export default router;
