import { BadRequestException } from '@nestjs/common';

const PAYMENT_METHODS = ['BANK_TRANSFER', 'UPI', 'CASH', 'CHEQUE', 'CORPORATE_CARD'];
const MAX_AMOUNT = 100_000_000; // sanity cap per claim
const MAX_TEXT = 500;

/** Only links the app itself produces: https (Cloudinary etc.) or inline image/PDF data. */
export function isSafeReceiptUrl(url: string): boolean {
  if (!url) return true;
  if (/^https:\/\//i.test(url)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(url)) return true;
  return /^data:(image\/(png|jpe?g|webp|gif|heic|heif)|application\/pdf);base64,/i.test(url);
}

function toNumber(value: any, field: string): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value));
  if (!Number.isFinite(n)) throw new BadRequestException(`${field} must be a number.`);
  return n;
}

function text(value: any, field: string, max = MAX_TEXT): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new BadRequestException(`${field} must be text.`);
  const t = value.trim();
  if (t.length > max) throw new BadRequestException(`${field} must be at most ${max} characters.`);
  return t;
}

export interface CleanExpenseInput {
  title?: string;
  category?: string;
  amount?: number;
  taxAmount?: number;
  currency?: string;
  date?: Date;
  paymentMethod?: string;
  merchant?: string;
  businessPurpose?: string;
  location?: string;
  receiptUrl?: string;
  referenceNumber?: string;
  billable?: boolean;
  items?: { description: string; amount: number; taxAmount: number; category: string }[];
}

/**
 * Validates and normalises an expense body.
 * `partial` (for edits) only checks the fields that are present.
 */
export function validateExpenseInput(body: any, partial: boolean): CleanExpenseInput {
  if (!body || typeof body !== 'object') throw new BadRequestException('Invalid request body.');
  const out: CleanExpenseInput = {};
  const has = (k: string) => body[k] !== undefined && body[k] !== null && body[k] !== '';

  if (has('title') || !partial) {
    out.title = text(body.title, 'Title', 200);
    if (!out.title) throw new BadRequestException('Title is required.');
  }
  if (has('category') || !partial) {
    out.category = text(body.category, 'Category', 100);
    if (!out.category) throw new BadRequestException('Category is required.');
  }
  if (has('amount') || !partial) {
    const amount = toNumber(body.amount, 'Amount');
    if (amount <= 0) throw new BadRequestException('Amount must be greater than zero.');
    if (amount > MAX_AMOUNT) throw new BadRequestException('Amount is too large.');
    out.amount = Math.round(amount * 100) / 100;
  }
  if (has('taxAmount')) {
    const tax = toNumber(body.taxAmount, 'Tax amount');
    if (tax < 0) throw new BadRequestException('Tax amount cannot be negative.');
    out.taxAmount = Math.round(tax * 100) / 100;
  }
  if (out.amount !== undefined && out.taxAmount !== undefined && out.taxAmount > out.amount) {
    throw new BadRequestException('Tax amount cannot exceed the claim amount.');
  }
  if (has('currency')) {
    const c = String(body.currency).trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(c)) throw new BadRequestException('Currency must be a 3-letter code such as INR.');
    out.currency = c;
  }
  if (has('date')) {
    const d = new Date(body.date);
    if (isNaN(d.getTime())) throw new BadRequestException('Expense date is invalid.');
    const tomorrow = Date.now() + 36 * 60 * 60 * 1000; // allow for time zones
    if (d.getTime() > tomorrow) throw new BadRequestException('Expense date cannot be in the future.');
    if (d.getUTCFullYear() < 2000) throw new BadRequestException('Expense date is too far in the past.');
    out.date = d;
  }
  if (has('paymentMethod')) {
    const pm = String(body.paymentMethod).trim().toUpperCase();
    if (!PAYMENT_METHODS.includes(pm)) throw new BadRequestException('Unsupported payment method.');
    out.paymentMethod = pm;
  }
  if (body.merchant !== undefined) out.merchant = text(body.merchant, 'Merchant', 200);
  if (body.businessPurpose !== undefined) out.businessPurpose = text(body.businessPurpose, 'Business purpose', 2000);
  if (body.location !== undefined) out.location = text(body.location, 'Location', 200);
  if (body.referenceNumber !== undefined) out.referenceNumber = text(body.referenceNumber, 'Reference number', 100);
  if (body.billable !== undefined) out.billable = body.billable === true || body.billable === 'true';

  if (body.receiptUrl !== undefined && body.receiptUrl !== null) {
    if (typeof body.receiptUrl !== 'string') throw new BadRequestException('Receipt link is invalid.');
    const url = body.receiptUrl.trim();
    if (!isSafeReceiptUrl(url)) {
      throw new BadRequestException('Receipt must be an uploaded file (https link or image/PDF data).');
    }
    out.receiptUrl = url;
  }

  if (Array.isArray(body.items)) {
    if (body.items.length > 100) throw new BadRequestException('Too many line items (max 100).');
    out.items = body.items.map((item: any, i: number) => {
      const amount = item?.amount === undefined || item?.amount === '' ? 0 : toNumber(item.amount, `Item ${i + 1} amount`);
      const tax = item?.taxAmount === undefined || item?.taxAmount === '' ? 0 : toNumber(item.taxAmount, `Item ${i + 1} tax`);
      if (amount < 0 || tax < 0) throw new BadRequestException(`Item ${i + 1} amounts cannot be negative.`);
      return {
        description: text(item?.description, `Item ${i + 1} description`, 300),
        amount,
        taxAmount: tax,
        category: text(item?.category, `Item ${i + 1} category`, 100),
      };
    });
  }

  return out;
}
