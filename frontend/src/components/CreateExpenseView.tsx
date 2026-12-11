import React, { useState } from 'react';
import { useApp, todayLocal } from '../AppContext';
import { apiRequest } from '../api/client';
import { ExpenseCategory, PaymentMethod } from '../types';
import {
  UploadCloud,
  FileCheck,
  Zap,
  Plus,
  Trash2,
  AlertTriangle,
  Camera,
  Video,
  RefreshCw,
  Check,
  Eye,
  FileText,
  ZoomIn
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  FormField,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Textarea,
  cn,
  formatINR,
  useToast,
} from './ui';
import confetti from 'canvas-confetti';

interface ExtractedOcrState {
  merchant: string;
  amount: number;
  currency: string;
  date: string;
  category: string;
  taxAmount: number;
  gstNumber: string;
  referenceNumber: string;
  businessPurpose: string;
  confidence: {
    merchant: number;
    amount: number;
    date: number;
    taxAmount: number;
    overall: number;
  };
  fileName: string;
}

export const CreateExpenseView: React.FC = () => {
  const { createExpense, setCurrentTab } = useApp();
  const toast = useToast();

  // Form states
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Meals');
  const [amount, setAmount] = useState<number>(0);
  const [currency, setCurrency] = useState<string>('INR');
  const [date, setDate] = useState(todayLocal);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [merchant, setMerchant] = useState('');
  const [businessPurpose, setBusinessPurpose] = useState('');
  const [billable, setBillable] = useState(false);
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | undefined>(undefined);
  // Type of the selected file, so a local PDF preview (blob: link) is recognised as a PDF
  const [receiptMime, setReceiptMime] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<false | 'draft' | 'submit'>(false);

  // Free the memory of local preview links when they're replaced or the form closes
  const localPreviewRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    const prev = localPreviewRef.current;
    if (prev && prev !== receiptUrl) {
      URL.revokeObjectURL(prev);
      localPreviewRef.current = null;
    }
  }, [receiptUrl]);
  React.useEffect(() => () => {
    if (localPreviewRef.current) URL.revokeObjectURL(localPreviewRef.current);
  }, []);
  const [taxAmount, setTaxAmount] = useState<number>(0);
  const [gstNumber, setGstNumber] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [lineItems, setLineItems] = useState<{ id: string; description: string; amount: number; taxAmount: number }[]>([]);

  // OCR scanning state
  const [isScanning, setIsScanning] = useState(false);
  const [scanStep, setScanStep] = useState<string>('');
  const [scanProgress, setScanProgress] = useState(0);
  const [ocrMetadata, setOcrMetadata] = useState<ExtractedOcrState | null>(null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);

  // Camera & WebCam Scanner States
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [isCameraLoading, setIsCameraLoading] = useState(false);
  const [availableCameras, setAvailableCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  // Bumped when the camera is closed, so a stream that arrives afterwards is stopped instead of kept
  const cameraSessionRef = React.useRef(0);

  const initCameraStream = async (targetDeviceId?: string) => {
    const session = ++cameraSessionRef.current;
    setCameraError('');
    setIsCameraLoading(true);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setIsCameraLoading(false);
      setCameraError(
        'Live WebCam camera stream is unavailable. Your browser may require an HTTPS connection or secure context. Please use "Take Photo" or "Browse File" instead.'
      );
      return;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }

    let stream: MediaStream | null = null;
    const constraintsToTry: MediaStreamConstraints[] = [];

    const desiredDeviceId = targetDeviceId || selectedCameraId;
    if (desiredDeviceId) {
      constraintsToTry.push({ video: { deviceId: { exact: desiredDeviceId } }, audio: false });
    }

    constraintsToTry.push(
      { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false },
      { video: { facingMode: 'environment' }, audio: false },
      { video: { facingMode: 'user' }, audio: false },
      { video: true, audio: false }
    );

    let lastError: any = null;
    for (const constraints of constraintsToTry) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (stream) break;
      } catch (err: any) {
        lastError = err;
      }
    }

    if (!stream) {
      console.error('Camera permissions / device error:', lastError);
      setIsCameraLoading(false);
      const isMobileDevice = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
      if (lastError?.name === 'NotAllowedError' || lastError?.name === 'PermissionDeniedError') {
        setCameraError(
          isMobileDevice
            ? 'Camera permission is blocked or denied. Tap "Open Native Camera App" below to take a photo directly, or check app permissions in phone Settings.'
            : 'Camera permission blocked by browser. Please click the camera/lock icon in your browser address bar and select "Allow".'
        );
      } else if (lastError?.name === 'NotFoundError' || lastError?.name === 'DevicesNotFoundError') {
        setCameraError('No camera hardware detected on this device. Use "Browse File" to upload an image.');
      } else if (lastError?.name === 'NotReadableError' || lastError?.name === 'TrackStartError') {
        setCameraError('Camera hardware is currently in use by another application. Please close other camera apps and retry.');
      } else {
        setCameraError('Unable to open live stream. Tap "Open Native Camera App" below to capture a receipt photo.');
      }
      return;
    }

    // The camera dialog was closed while permission was pending: release the camera right away
    if (session !== cameraSessionRef.current) {
      stream?.getTracks().forEach(track => track.stop());
      return;
    }

    streamRef.current = stream;

    try {
      if (navigator.mediaDevices.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter(d => d.kind === 'videoinput');
        setAvailableCameras(videoDevices);
        if (!desiredDeviceId && videoDevices.length > 0) {
          setSelectedCameraId(videoDevices[0].deviceId);
        }
      }
    } catch (e) {
      console.warn('Unable to enumerate devices:', e);
    }

    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      videoRef.current.muted = true;
      videoRef.current.playsInline = true;
      try {
        await videoRef.current.play();
      } catch (playErr) {
        console.warn('Video play error:', playErr);
      }
    }

    setIsCameraLoading(false);
  };

  const startCamera = () => {
    setIsCameraOpen(true);
    initCameraStream();
  };

  const cycleCamera = () => {
    if (availableCameras.length < 2) return;
    const currentIndex = availableCameras.findIndex(c => c.deviceId === selectedCameraId);
    const nextIndex = (currentIndex + 1) % availableCameras.length;
    const nextDevice = availableCameras[nextIndex];
    setSelectedCameraId(nextDevice.deviceId);
    initCameraStream(nextDevice.deviceId);
  };

  React.useEffect(() => {
    if (!isCameraOpen) {
      stopCamera();
    }
  }, [isCameraOpen]);

  const stopCamera = () => {
    cameraSessionRef.current++;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraOpen(false);
    setIsCameraLoading(false);
    setCameraError('');
  };

  const capturePhotoFromCamera = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;

    if (width === 0 || height === 0) {
      setCameraError('Camera stream is not ready yet. Please wait a moment and try again.');
      return;
    }

    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, width, height);
      canvas.toBlob((blob) => {
        if (blob) {
          const capturedImageFile = new File([blob], `receipt_camera_${Date.now()}.jpg`, { type: 'image/jpeg' });
          stopCamera();
          handleFileUpload(capturedImageFile);
        }
      }, 'image/jpeg', 0.92);
    }
  };

  /**
   * Real Production OCR Document Upload & Extraction
   */
  const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
  const ALLOWED_RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

  const handleFileUpload = async (file: File) => {
    if (isScanning) return;
    if (file.size > MAX_RECEIPT_BYTES) {
      toast.error('File is too large', 'Receipts can be up to 10 MB.');
      return;
    }
    if (file.type && !ALLOWED_RECEIPT_TYPES.includes(file.type)) {
      toast.error('Unsupported file type', 'Upload a JPG, PNG, WEBP image or a PDF.');
      return;
    }

    // 1. Show immediate local preview (replaced by the stored link once uploaded)
    const localPreviewUrl = URL.createObjectURL(file);
    localPreviewRef.current = localPreviewUrl;
    setReceiptUrl(localPreviewUrl);
    setReceiptMime(file.type);

    setIsScanning(true);
    setScanProgress(15);
    setScanStep('1. Validating document & uploading to secure storage...');

    const progressTimer = window.setInterval(() => {
      setScanProgress(prev => (prev < 80 ? prev + 10 : prev));
    }, 300);

    try {
      const formData = new FormData();
      formData.append('file', file);
      setScanStep('2. Running OCR & neural text extraction...');

      let res = await apiRequest('/receipts/process-ocr', { method: 'POST', formData });

      // Scanner unavailable or failed outright: still store the receipt so it isn't lost
      if (!res.ok && res.status !== 400 && res.status !== 401) {
        const plain = new FormData();
        plain.append('file', file);
        const up = await apiRequest('/receipts/upload', { method: 'POST', formData: plain });
        if (up.ok && up.data?.fileUrl) {
          res = { ...up, data: { receiptUrl: up.data.fileUrl, extractedData: null, ocrError: res.message } };
        }
      }

      window.clearInterval(progressTimer);
      setScanProgress(90);
      setScanStep('3. Parsing merchant, amounts, tax & itemization...');

      if (!res.ok) {
        throw new Error(res.message || 'The receipt could not be uploaded.');
      }

      const result = res.data || {};
      const extracted = result.extractedData;

      if (result.receiptUrl) {
        setReceiptUrl(result.receiptUrl);
      }

      // Auto-fill form fields from OCR extraction results
      if (extracted) {
        if (extracted.title) setTitle(extracted.title);
        if (extracted.merchant) setMerchant(extracted.merchant);
        if (extracted.amount !== undefined && extracted.amount > 0) setAmount(extracted.amount);
        if (extracted.currency) setCurrency(extracted.currency);
        if (extracted.date) setDate(extracted.date);
        if (extracted.category) setCategory(extracted.category as ExpenseCategory);
        if (extracted.taxAmount !== undefined) setTaxAmount(extracted.taxAmount);
        if (extracted.gstNumber) setGstNumber(extracted.gstNumber);
        if (extracted.referenceNumber) setReferenceNumber(extracted.referenceNumber);
        if (extracted.businessPurpose) setBusinessPurpose(extracted.businessPurpose);

        if (extracted.vendorAddress || (extracted as any).location) setLocation(extracted.vendorAddress || (extracted as any).location);
        if (extracted.detectedPaymentMethod) setPaymentMethod(extracted.detectedPaymentMethod);

        if (extracted.lineItems && extracted.lineItems.length > 0) {
          setLineItems(
            extracted.lineItems.map((item: any, idx: number) => ({
              id: item.id || `li_${idx + 1}`,
              description: item.description,
              amount: item.lineTotal !== undefined ? item.lineTotal : (item.amount || 0),
              taxAmount: item.tax !== undefined ? item.tax : (item.taxAmount || 0),
            }))
          );
        } else if (extracted.amount > 0) {
          setLineItems([
            {
              id: 'li_1',
              description: extracted.businessPurpose || `${extracted.merchant} item`,
              amount: extracted.amount,
              taxAmount: extracted.taxAmount || 0
            }
          ]);
        }

        setOcrMetadata({
          merchant: extracted.merchant,
          amount: extracted.amount,
          currency: extracted.currency,
          date: extracted.date,
          category: extracted.category,
          taxAmount: extracted.taxAmount,
          gstNumber: extracted.gstNumber,
          referenceNumber: extracted.referenceNumber,
          businessPurpose: extracted.businessPurpose,
          confidence: extracted.confidence || { merchant: 0.9, amount: 0.9, date: 0.9, taxAmount: 0.8, overall: 0.88 },
          fileName: file.name
        });

        setScanProgress(100);
        setScanStep('4. Form pre-filled! Please review and verify all fields below.');
        setTimeout(() => {
          setIsScanning(false);
          confetti({ particleCount: 75, spread: 60, origin: { y: 0.6 } });
        }, 500);
      } else {
        // Stored, but not readable: keep the receipt and let the user type the details
        setScanProgress(100);
        setIsScanning(false);
        toast.warning('Receipt attached, but it could not be read automatically', result.ocrError || 'Please enter the details manually.');
      }
    } catch (err: any) {
      console.error('Receipt upload error:', err);
      setIsScanning(false);
      // Nothing was stored: don't keep a preview link that would be saved with the claim
      setReceiptUrl(undefined);
      setReceiptMime('');
      toast.error('Could not upload the receipt', err?.message || 'Please try again.');
    } finally {
      window.clearInterval(progressTimer);
    }
  };

  const handleAddLineItem = () => {
    const newItem = {
      id: `li_${Date.now()}`,
      description: '',
      amount: 0,
      taxAmount: 0
    };
    setLineItems([...lineItems, newItem]);
  };

  const handleRemoveLineItem = (id: string) => {
    setLineItems(lineItems.filter(item => item.id !== id));
  };

  const handleLineItemChange = (id: string, field: string, value: string | number) => {
    setLineItems(
      lineItems.map(item => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const handleSubmit = async (e: React.FormEvent, isDraft = false) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (isScanning) {
      toast.info('Receipt is still uploading', 'Please wait a moment and try again.');
      return;
    }

    if (!merchant || amount <= 0) {
      setSubmitAttempted(true);
      toast.error('Some details are missing', 'Please provide a valid merchant and amount.');
      return;
    }

    setIsSubmitting(isDraft ? 'draft' : 'submit');
    const result = await createExpense({
      title: title || `${category} - ${merchant}`,
      category,
      amount,
      currency: currency || 'INR',
      date,
      paymentMethod,
      merchant,
      businessPurpose,
      billable,
      location,
      description,
      // A local preview link only exists in this browser; never save it with the claim
      receiptUrl: receiptUrl && !receiptUrl.startsWith('blob:') ? receiptUrl : undefined,
      taxAmount,
      referenceNumber,
      tags: tagsInput ? tagsInput.split(',').map(t => t.trim()) : [],
      items: lineItems.map(item => ({
        id: item.id,
        description: item.description,
        amount: item.amount,
        taxAmount: item.taxAmount,
        category: category
      })),
      isDraft
    });
    setIsSubmitting(false);

    if (!result.success) {
      // Keep everything the user typed so they can fix it and try again
      toast.error(isDraft ? 'Could not save the draft' : 'Could not submit the expense', result.message);
      return;
    }

    if (!isDraft) {
      confetti({
        particleCount: 150,
        spread: 80,
        origin: { y: 0.5 }
      });
    }
    toast.success(isDraft ? 'Draft saved' : 'Expense submitted for approval');
    setCurrentTab('expenses');
  };

  const isPdfReceipt =
    !!receiptUrl &&
    (receiptMime === 'application/pdf' || receiptUrl.startsWith('data:application/pdf') || /\.pdf($|\?)/i.test(receiptUrl));
  const merchantError = submitAttempted && !merchant ? 'Merchant is required.' : undefined;
  const amountError = submitAttempted && amount <= 0 ? 'Enter an amount greater than 0.' : undefined;
  const lineItemsTotal = lineItems.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const lineItemsTax = lineItems.reduce((s, i) => s + (Number(i.taxAmount) || 0), 0);
  const formatMoney = (value: number, cur: string = currency) =>
    !cur || cur === 'INR' ? formatINR(value) : `${cur} ${(Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  /** Small "from receipt" marker shown next to OCR-filled labels */
  const ocrHint = (text: string) =>
    ocrMetadata ? (
      <span className="ml-1.5 inline-flex items-center gap-1 rounded bg-teal-50 px-1.5 py-px text-2xs font-medium text-teal-800">
        <Zap className="w-3 h-3" />
        {text}
      </span>
    ) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="New expense"
        description="Upload a receipt to pre-fill the form automatically, then review the details and submit for approval."
        actions={
          ocrMetadata && (
            <Badge tone="success" dot>
              Auto-filled from receipt · {(ocrMetadata.confidence.overall * 100).toFixed(0)}% confidence
            </Badge>
          )
        }
      />

      {ocrMetadata && (
        <Alert tone="info" icon={<FileCheck />} title="Review the extracted details">
          Fields were read from <strong>{ocrMetadata.fileName}</strong>. Check the amounts, date and merchant before you submit.
        </Alert>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Form */}
        <form id="expense-form" onSubmit={e => handleSubmit(e, false)} className="xl:col-span-2 space-y-6" noValidate={false}>
          <Card>
            <CardHeader title="Expense details" description="What was purchased and from whom." />
            <CardBody className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label={<>Title {ocrHint('From receipt')}</>} required className="sm:col-span-2" hint="A short name you'll recognise later.">
                {id => (
                  <Input id={id} type="text" placeholder="e.g. AWS Cloud Hosting - July 2026" value={title} onChange={e => setTitle(e.target.value)} required />
                )}
              </FormField>

              <FormField
                label={<>Merchant / vendor {ocrMetadata && ocrHint(`${Math.round(ocrMetadata.confidence.merchant * 100)}%`)}</>}
                required
                error={merchantError}
              >
                {id => (
                  <Input
                    id={id}
                    type="text"
                    placeholder="e.g. Amazon Web Services Inc."
                    value={merchant}
                    onChange={e => setMerchant(e.target.value)}
                    invalid={!!merchantError}
                    required
                  />
                )}
              </FormField>

              <FormField label="Category" required>
                {id => (
                  <Select id={id} value={category} onChange={e => setCategory(e.target.value as ExpenseCategory)}>
                    <option value="Meals">Meals & Dining</option>
                    <option value="Travel">Travel & Flights</option>
                    <option value="Taxi">Taxi & Local Transit</option>
                    <option value="Hotel & Lodging">Hotel & Lodging</option>
                    <option value="Cloud Services">Cloud Services & Hosting</option>
                    <option value="Software Subscriptions">Software & SaaS Subscriptions</option>
                    <option value="Office Supplies">Office Supplies & Stationery</option>
                    <option value="Fuel & Mileage">Fuel & Mileage</option>
                    <option value="Client Entertainment">Client Entertainment</option>
                    <option value="Other">Other Miscellaneous</option>
                  </Select>
                )}
              </FormField>

              <FormField label={<>Transaction date {ocrHint('Normalized')}</>} required>
                {id => <Input id={id} type="date" value={date} onChange={e => setDate(e.target.value)} required />}
              </FormField>

              <FormField label="City / location">
                {id => <Input id={id} type="text" placeholder="e.g. Bengaluru, India" value={location} onChange={e => setLocation(e.target.value)} />}
              </FormField>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Amount & payment" description="Totals as shown on the receipt, including tax." />
            <CardBody className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                label={<>Total amount {ocrMetadata && ocrHint(`${Math.round(ocrMetadata.confidence.amount * 100)}%`)}</>}
                required
                error={amountError}
                className="sm:col-span-2"
              >
                {id => (
                  <div className="flex gap-2">
                    <div className="w-32 shrink-0">
                      <Select value={currency} onChange={e => setCurrency(e.target.value)} aria-label="Currency">
                        <option value="INR">INR (₹)</option>
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                        <option value="GBP">GBP (£)</option>
                        <option value="CAD">CAD (C$)</option>
                        <option value="AUD">AUD (A$)</option>
                        <option value="JPY">JPY (¥)</option>
                      </Select>
                    </div>
                    <div className="flex-1">
                      <Input
                        id={id}
                        type="number"
                        step="0.01"
                        min="0.01"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={amount || ''}
                        onChange={e => setAmount(parseFloat(e.target.value) || 0)}
                        invalid={!!amountError}
                        className="tabular font-medium"
                        required
                      />
                    </div>
                  </div>
                )}
              </FormField>

              <FormField label="Tax / GST amount" hint="Leave blank if the receipt shows no tax.">
                {id => (
                  <Input
                    id={id}
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={taxAmount || ''}
                    onChange={e => setTaxAmount(parseFloat(e.target.value) || 0)}
                    className="tabular"
                  />
                )}
              </FormField>

              <FormField label="Payment method">
                {id => (
                  <Select id={id} value={paymentMethod} onChange={e => setPaymentMethod(e.target.value as PaymentMethod)}>
                    <option value="UPI">UPI / Instant Transfer</option>
                    <option value="CORPORATE_CARD">Corporate Credit Card</option>
                    <option value="BANK_TRANSFER">Bank Wire Transfer</option>
                    <option value="CASH">Cash</option>
                    <option value="CHEQUE">Cheque</option>
                  </Select>
                )}
              </FormField>

              <FormField label="GSTIN / vendor tax ID" hint="15-character GSTIN, if shown on the invoice.">
                {id => (
                  <Input id={id} type="text" placeholder="e.g. 29ABCDE1234F1Z5" value={gstNumber} onChange={e => setGstNumber(e.target.value)} className="uppercase" />
                )}
              </FormField>

              <FormField label="Invoice / reference #">
                {id => <Input id={id} type="text" placeholder="e.g. INV-2026-9812" value={referenceNumber} onChange={e => setReferenceNumber(e.target.value)} />}
              </FormField>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Business context" description="Why this expense was necessary." />
            <CardBody className="space-y-5">
              <FormField label="Business purpose & justification" required>
                {id => (
                  <Textarea
                    id={id}
                    rows={3}
                    placeholder="Briefly explain the business necessity for this expenditure…"
                    value={businessPurpose}
                    onChange={e => setBusinessPurpose(e.target.value)}
                    required
                  />
                )}
              </FormField>

              {/* Line items */}
              <div>
                <div className="flex items-center justify-between gap-3 mb-2">
                  <div>
                    <Label>Itemized breakdown</Label>
                    <p className="text-xs text-muted mt-0.5">Optional. Add one row per item on the receipt.</p>
                  </div>
                  <Button variant="secondary" size="sm" icon={<Plus />} onClick={handleAddLineItem}>
                    Add line item
                  </Button>
                </div>

                {lineItems.length === 0 ? (
                  <div className="rounded-md border border-dashed border-line px-4 py-6 text-center text-sm text-muted">No line items added.</div>
                ) : (
                  <div className="rounded-md border border-line overflow-hidden">
                    <div className="hidden sm:grid grid-cols-12 gap-2 bg-slate-50 px-3 py-2 text-2xs font-semibold uppercase tracking-wide text-muted border-b border-line">
                      <span className="col-span-6">Description</span>
                      <span className="col-span-3 text-right">Amount</span>
                      <span className="col-span-2 text-right">Tax</span>
                      <span className="col-span-1" />
                    </div>
                    <ul className="divide-y divide-line">
                      {lineItems.map((item, idx) => (
                        <li key={item.id} className="grid grid-cols-12 gap-2 items-center px-3 py-2">
                          <div className="col-span-12 sm:col-span-6">
                            <Input
                              type="text"
                              placeholder="Item description"
                              aria-label={`Line ${idx + 1} description`}
                              value={item.description}
                              onChange={e => handleLineItemChange(item.id, 'description', e.target.value)}
                              className="h-8"
                            />
                          </div>
                          <div className="col-span-6 sm:col-span-3">
                            <Input
                              type="number"
                              step="0.01"
                              placeholder="Amount"
                              aria-label={`Line ${idx + 1} amount`}
                              value={item.amount || ''}
                              onChange={e => handleLineItemChange(item.id, 'amount', parseFloat(e.target.value) || 0)}
                              className="h-8 text-right tabular"
                            />
                          </div>
                          <div className="col-span-4 sm:col-span-2">
                            <Input
                              type="number"
                              step="0.01"
                              placeholder="Tax"
                              aria-label={`Line ${idx + 1} tax`}
                              value={item.taxAmount || ''}
                              onChange={e => handleLineItemChange(item.id, 'taxAmount', parseFloat(e.target.value) || 0)}
                              className="h-8 text-right tabular"
                            />
                          </div>
                          <div className="col-span-2 sm:col-span-1 text-right">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => handleRemoveLineItem(item.id)}
                              aria-label={`Remove line ${idx + 1}`}
                              className="hover:text-danger hover:bg-danger-soft"
                            >
                              <Trash2 />
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="grid grid-cols-12 gap-2 bg-slate-50 px-3 py-2 text-xs border-t border-line">
                      <span className="col-span-6 font-medium text-ink">Items total</span>
                      <span className="col-span-3 text-right font-medium text-ink tabular">{formatMoney(lineItemsTotal)}</span>
                      <span className="col-span-2 text-right text-muted tabular">{formatMoney(lineItemsTax)}</span>
                    </div>
                  </div>
                )}
              </div>
            </CardBody>
          </Card>

          {/* Submit bar */}
          <div className="sticky bottom-0 z-10 -mx-4 sm:mx-0 border-t sm:border border-line bg-white/95 backdrop-blur-sm px-4 py-3 sm:rounded-card sm:shadow-raised flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-xs text-muted hidden md:block whitespace-nowrap">
              Fields marked <span className="text-danger">*</span> are required.
            </p>
            <div className="flex flex-col-reverse sm:flex-row gap-2">
              <Button variant="ghost" onClick={() => setCurrentTab('expenses')}>
                Cancel
              </Button>
              <Button
                variant="secondary"
                onClick={e => handleSubmit(e, true)}
                loading={isSubmitting === 'draft'}
                disabled={!!isSubmitting || isScanning}
              >
                Save as draft
              </Button>
              <Button
                type="submit"
                icon={<Check />}
                onClick={() => setSubmitAttempted(true)}
                loading={isSubmitting === 'submit'}
                disabled={!!isSubmitting || isScanning}
              >
                Submit for approval
              </Button>
            </div>
          </div>
        </form>

        {/* Receipt column */}
        <div className="order-first xl:order-none space-y-4 xl:sticky xl:top-20">
          <input
            type="file"
            id="receipt-file-uploader"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={e => {
              if (e.target.files && e.target.files[0]) {
                handleFileUpload(e.target.files[0]);
              }
            }}
          />
          <input
            type="file"
            id="camera-file-uploader"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={e => {
              if (e.target.files && e.target.files[0]) {
                handleFileUpload(e.target.files[0]);
              }
            }}
          />

          <Card>
            <CardHeader title="Receipt" description="JPG, PNG, WEBP or PDF up to 10 MB." icon={<FileText />} />
            <CardBody>
              <div
                className={cn(
                  'rounded-md border-2 border-dashed px-4 py-6 text-center transition-colors',
                  isDragging ? 'border-teal-600 bg-teal-50' : 'border-line bg-slate-50/60',
                )}
                onDragOver={e => {
                  e.preventDefault();
                  if (!isDragging) setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={e => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                    handleFileUpload(e.dataTransfer.files[0]);
                  }
                }}
              >
                {isScanning ? (
                  <div className="flex flex-col items-center gap-3 py-2" role="status" aria-live="polite">
                    <Spinner />
                    <div className="w-full max-w-[220px] h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div className="h-full bg-teal-600 transition-all duration-300" style={{ width: `${scanProgress}%` }} />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-ink">Reading receipt… {scanProgress}%</p>
                      <p className="text-xs text-muted mt-0.5 max-w-xs">{scanStep}</p>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center">
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-white border border-line text-teal-700">
                      <UploadCloud className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-medium text-ink">Drop a receipt here</p>
                    <p className="text-xs text-muted mt-0.5">We'll scan it and fill in the form for you.</p>
                    <div className="mt-4 grid w-full grid-cols-1 sm:grid-cols-2 gap-2">
                      <Button variant="secondary" size="sm" icon={<UploadCloud />} onClick={() => document.getElementById('receipt-file-uploader')?.click()}>
                        Browse file
                      </Button>
                      <Button variant="secondary" size="sm" icon={<Camera />} onClick={() => document.getElementById('camera-file-uploader')?.click()}>
                        Take photo
                      </Button>
                    </div>
                    <Button variant="ghost" size="sm" icon={<Video />} onClick={startCamera} className="mt-2 w-full">
                      Scan with webcam
                    </Button>
                  </div>
                )}
              </div>
            </CardBody>

            {receiptUrl && (
              <CardBody className="pt-0 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-ink">Attached document</span>
                  <Button variant="link" size="sm" icon={<ZoomIn />} onClick={() => setPreviewModalOpen(true)}>
                    View full size
                  </Button>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewModalOpen(true)}
                  className="group relative flex w-full items-center justify-center overflow-hidden rounded-md border border-line bg-slate-50 max-h-56 cursor-zoom-in"
                  aria-label="View receipt full size"
                >
                  {isPdfReceipt ? (
                    <div className="p-6 text-center">
                      <FileText className="w-10 h-10 text-muted mx-auto" />
                      <span className="mt-2 block text-sm font-medium text-ink">PDF invoice attached</span>
                      <span className="block text-xs text-muted truncate max-w-[220px]">{receiptUrl.split('/').pop()}</span>
                    </div>
                  ) : (
                    <img src={receiptUrl} alt="Uploaded receipt" className="w-full h-auto max-h-56 object-contain" />
                  )}
                  <span className="absolute right-2 top-2 rounded-md bg-white/90 p-1.5 text-ink shadow-sm opacity-0 group-hover:opacity-100 transition-opacity">
                    <Eye className="w-4 h-4" />
                  </span>
                </button>
              </CardBody>
            )}
          </Card>

          {/* Summary */}
          <Card className="hidden xl:block">
            <CardHeader title="Summary" />
            <CardBody>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Amount</dt>
                  <dd className="font-medium text-ink tabular">{formatMoney(amount)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Tax / GST</dt>
                  <dd className="text-ink tabular">{formatMoney(taxAmount)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Line items</dt>
                  <dd className="text-ink tabular">{lineItems.length}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Receipt</dt>
                  <dd>{receiptUrl ? <Badge tone="success">Attached</Badge> : <Badge tone="neutral">Not attached</Badge>}</dd>
                </div>
              </dl>
              {ocrMetadata && (
                <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4 text-xs">
                  <div className="rounded-md bg-slate-50 p-2.5">
                    <span className="block text-muted">Extracted merchant</span>
                    <span className="block font-medium text-ink truncate">{ocrMetadata.merchant || '—'}</span>
                  </div>
                  <div className="rounded-md bg-slate-50 p-2.5">
                    <span className="block text-muted">Parsed amount</span>
                    <span className="block font-medium text-ink tabular">{formatMoney(ocrMetadata.amount, ocrMetadata.currency)}</span>
                  </div>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      {/* Live webcam scanner */}
      <Modal
        open={isCameraOpen}
        onClose={stopCamera}
        size="md"
        title="Scan receipt with camera"
        description="Hold the receipt flat inside the frame, then capture."
        footer={
          <>
            {availableCameras.length > 1 && !cameraError && (
              <Button variant="ghost" icon={<RefreshCw />} onClick={cycleCamera} className="mr-auto">
                Switch camera ({availableCameras.length})
              </Button>
            )}
            <Button variant="secondary" onClick={stopCamera}>
              Cancel
            </Button>
            <Button icon={<Camera />} onClick={capturePhotoFromCamera} disabled={!!cameraError || isCameraLoading}>
              Capture & scan
            </Button>
          </>
        }
      >
        <div className="relative rounded-md overflow-hidden bg-navy-900 aspect-[4/3] flex items-center justify-center">
          <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />

          {!isCameraLoading && !cameraError && (
            <div className="absolute inset-5 border-2 border-dashed border-white/70 rounded-md pointer-events-none flex items-end justify-center pb-3">
              <span className="text-xs text-white bg-navy-900/70 px-2.5 py-1 rounded">Align receipt inside the frame</span>
            </div>
          )}

          {isCameraLoading && (
            <div className="absolute inset-0 bg-navy-900/90 flex flex-col items-center justify-center gap-3 p-4 text-center">
              <Spinner className="text-white" />
              <span className="text-sm text-white">Requesting camera access…</span>
            </div>
          )}

          {cameraError && (
            <div className="absolute inset-0 bg-white p-5 flex flex-col items-center justify-center text-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-danger-soft text-danger">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <p className="max-w-xs text-sm text-ink leading-relaxed">{cameraError}</p>
            </div>
          )}
        </div>
        <canvas ref={canvasRef} className="hidden" />
      </Modal>

      {/* Receipt preview */}
      <Modal open={previewModalOpen && !!receiptUrl} onClose={() => setPreviewModalOpen(false)} size="lg" title="Receipt preview">
        {receiptUrl &&
          (isPdfReceipt ? (
            <iframe src={receiptUrl} title="PDF preview" className="w-full h-[65vh] rounded-md border border-line" />
          ) : (
            <div className="flex items-center justify-center rounded-md bg-slate-50 p-2">
              <img src={receiptUrl} alt="Receipt full size" className="max-w-full max-h-[65vh] object-contain" />
            </div>
          ))}
      </Modal>
    </div>
  );
};
