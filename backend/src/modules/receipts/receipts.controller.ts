import {
  Controller,
  Post,
  Get,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  ServiceUnavailableException,
  UseGuards,
  Logger,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { v2 as cloudinary } from 'cloudinary';
import * as streamifier from 'streamifier';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OcrService } from './services/ocr.service';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
// Without Cloudinary the file is stored inline in the database, so keep that small
const MAX_INLINE_BYTES = 2 * 1024 * 1024; // 2 MB

/** Multer rejects oversized files while streaming, before the whole file sits in memory. */
const UPLOAD_LIMITS = { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5 } };

@Controller('api/v1/receipts')
@UseGuards(JwtAuthGuard)
export class ReceiptsController {
  private readonly logger = new Logger(ReceiptsController.name);

  constructor(private readonly ocrService: OcrService) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }

  private get cloudinaryConfigured(): boolean {
    return !!(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
  }

  /**
   * Stores the file and returns its URL.
   * - With Cloudinary: upload there; if that fails, report the failure (never silently inline 10 MB).
   * - Without Cloudinary (local development): inline data URL, size-capped, typed from the file's bytes.
   */
  private async storeFile(file: Express.Multer.File, prefix: string): Promise<string> {
    const mime = this.ocrService.detectMimeType(file.buffer);
    const safeFilename = (file.originalname || 'receipt').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);

    if (this.cloudinaryConfigured) {
      try {
        const result: any = await new Promise((resolve, reject) => {
          const uploadStream = cloudinary.uploader.upload_stream(
            {
              folder: 'kenzo_kore_receipts',
              public_id: `${prefix}_${Date.now()}_${safeFilename.split('.')[0]}`,
              resource_type: 'auto',
            },
            (error, res) => (error ? reject(error) : resolve(res)),
          );
          streamifier.createReadStream(file.buffer).pipe(uploadStream);
        });
        return result.secure_url;
      } catch (err: any) {
        this.logger.error(`Cloudinary upload failed: ${err?.message || err}`);
        throw new ServiceUnavailableException('File storage is temporarily unavailable. Please try again in a minute.');
      }
    }

    if (file.size > MAX_INLINE_BYTES) {
      throw new BadRequestException('File storage is not configured, so files above 2 MB cannot be uploaded.');
    }
    return `data:${mime};base64,${file.buffer.toString('base64')}`;
  }

  /**
   * Health Check for Document OCR Subsystem
   */
  @Get('ocr-health')
  async getOcrHealth() {
    return this.ocrService.checkHealth();
  }

  /**
   * Standard receipt / avatar image or PDF upload
   */
  @Post('upload')
  @UseInterceptors(FileInterceptor('file', UPLOAD_LIMITS))
  async uploadReceipt(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No file provided for upload');
    }
    this.ocrService.validateFile(file);
    const fileUrl = await this.storeFile(file, 'rec');
    return {
      message: 'File uploaded successfully',
      fileUrl,
    };
  }

  /**
   * Upload a receipt and read it with OCR.
   * The file is stored first, so the receipt is kept even when it can't be read automatically.
   */
  @Post('process-ocr')
  @UseInterceptors(FileInterceptor('file', UPLOAD_LIMITS))
  async processOcr(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No document file provided for OCR extraction');
    }
    this.ocrService.validateFile(file);

    const receiptUrl = await this.storeFile(file, 'ocr');

    let extractedData: any = null;
    let ocrError: string | undefined;
    try {
      extractedData = await this.ocrService.processDocument(file);
    } catch (err: any) {
      // Only pass on messages we wrote ourselves (BadRequest etc.); hide internal errors
      ocrError =
        typeof err?.getStatus === 'function' && err.getStatus() < 500
          ? err.message
          : 'The receipt could not be read automatically.';
      this.logger.warn(`OCR failed for ${file.originalname}: ${err?.message || err}`);
    }

    return {
      success: true,
      message: extractedData
        ? 'Receipt document successfully scanned and parsed'
        : 'Receipt uploaded. Please enter the details manually.',
      receiptUrl,
      fileName: (file.originalname || 'receipt').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100),
      fileSize: file.size,
      mimeType: this.ocrService.detectMimeType(file.buffer),
      extractedData,
      ...(ocrError ? { ocrError } : {}),
    };
  }
}
