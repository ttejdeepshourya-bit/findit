import { useState, type ChangeEvent, type FormEvent } from 'react';
import { CheckCircle2, ImagePlus, Lock, Trash2 } from 'lucide-react';
import { submitFoundReport, submitLostReport, uploadImageDataUrl } from '../lib/api';
import { validateReportInput } from '../lib/workflow';
import {
  ITEM_CATEGORIES,
  type AgentWorkflowRun,
  type UserProfile,
} from '../types/domain';
import type { AppRoute } from './Navbar';

interface ReportFormProps {
  mode: 'lost' | 'found';
  user: UserProfile | null;
  onOpenAuth: () => void;
  onNavigate: (route: AppRoute) => void;
}

export function ReportForm({ mode, user, onOpenAuth, onNavigate }: ReportFormProps) {
  const isLost = mode === 'lost';

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>('Electronics');
  const [description, setDescription] = useState('');
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [distinguishingFeatures, setDistinguishingFeatures] = useState('');
  const [privateDetails, setPrivateDetails] = useState('');
  const [location, setLocation] = useState('');
  const [occurredAt, setOccurredAt] = useState(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
  });
  const [storedSafely, setStoredSafely] = useState(true);
  const [storageLocationHint, setStorageLocationHint] = useState('Campus Safety Desk');
  const [uploadedUrls, setUploadedUrls] = useState<string[]>([]);

  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [resultSummary, setResultSummary] = useState<{
    itemId: string;
    matchesCreated: number;
    workflowRuns: AgentWorkflowRun[];
  } | null>(null);

  const handleImageSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    if (!user) {
      onOpenAuth();
      return;
    }

    setSubmitError(null);
    setUploading(true);
    try {
      const maxFiles = isLost ? 1 : 4;
      const toUpload = files.slice(0, Math.max(0, maxFiles - uploadedUrls.length));
      const newUrls: string[] = [];

      for (const file of toUpload) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          throw new Error('Only JPEG, PNG, and WebP images are allowed.');
        }
        if (file.size > 4 * 1024 * 1024) {
          throw new Error('Each image must be 4 MB or smaller.');
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Failed to read file.'));
          reader.readAsDataURL(file);
        });
        const uploaded = await uploadImageDataUrl(dataUrl);
        newUrls.push(uploaded.url);
      }

      setUploadedUrls((prev) => [...prev, ...newUrls].slice(0, maxFiles));
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const errors = validateReportInput({
      title,
      category,
      description,
      location,
      occurredAt,
      brand,
      color,
    });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});

    if (!user) {
      onOpenAuth();
      return;
    }

    setSubmitting(true);
    try {
      if (isLost) {
        const res = await submitLostReport({
          title: title.trim(),
          category,
          description: description.trim(),
          brand: brand.trim(),
          color: color.trim(),
          distinguishingFeatures: distinguishingFeatures.trim(),
          privateClues: privateDetails.trim(),
          lastSeenLocation: location.trim(),
          lastSeenAt: new Date(occurredAt).toISOString(),
          imageUrl: uploadedUrls[0] ?? null,
        });
        setResultSummary({
          itemId: res.item.id,
          matchesCreated: res.matchesCreated,
          workflowRuns: res.workflowRuns,
        });
      } else {
        const res = await submitFoundReport({
          title: title.trim(),
          category,
          description: description.trim(),
          brand: brand.trim(),
          color: color.trim(),
          distinguishingFeatures: distinguishingFeatures.trim(),
          privateNotes: privateDetails.trim(),
          foundLocation: location.trim(),
          foundAt: new Date(occurredAt).toISOString(),
          storedSafely,
          storageLocationHint: storageLocationHint.trim(),
          imageUrls: uploadedUrls,
        });
        setResultSummary({
          itemId: res.item.id,
          matchesCreated: res.matchesCreated,
          workflowRuns: res.workflowRuns,
        });
      }
    } catch (err) {
      const typed = err as Error & { fields?: Record<string, string> };
      if (typed.fields) setFieldErrors(typed.fields);
      setSubmitError(typed.message || 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  if (resultSummary) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                {isLost ? 'Lost Item Report Submitted' : 'Found Item Report Submitted'}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Report <span className="font-mono text-slate-800">{resultSummary.itemId}</span> is saved and processed by the FindIt AI agent pipeline.
              </p>
            </div>
          </div>

          <div className="bg-slate-50 rounded-xl border border-slate-200 p-4">
            <p className="text-sm font-semibold text-slate-900">
              AI Matching Summary:{' '}
              <span className="text-blue-700 tabular-nums">
                {resultSummary.matchesCreated} potential match(es) identified
              </span>
            </p>
            <div className="mt-3 space-y-2.5">
              {resultSummary.workflowRuns.map((run) => (
                <div
                  key={`${run.agentName}-${run.step}`}
                  className="text-xs bg-white border border-slate-200 rounded-lg p-3 flex items-start justify-between gap-4"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      Agent {run.step} — {run.agentName}
                    </p>
                    <p className="text-slate-600 mt-0.5">{run.summary}</p>
                  </div>
                  <span className="font-mono text-[11px] uppercase text-slate-500 shrink-0">
                    {run.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setResultSummary(null);
                setTitle('');
                setDescription('');
                setBrand('');
                setColor('');
                setDistinguishingFeatures('');
                setPrivateDetails('');
                setLocation('');
                setUploadedUrls([]);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Submit Another Report
            </button>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              View Matches in Dashboard
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
      <div className="mb-6">
        <p className="text-xs font-medium text-blue-700 mb-1">
          {isLost ? 'Owner Intake' : 'Finder Intake'}
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
          {isLost ? 'Report a Lost Item' : 'Report a Found Item'}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          {isLost
            ? 'Provide accurate attributes and private ownership clues. Our AI agents will scan found reports immediately.'
            : 'Thank you for turning this in. Sensitive details and storage locations remain strictly confidential.'}
        </p>
      </div>

      {!user && (
        <div className="mb-6 bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-blue-900">
            Sign in or activate Demo Mode to submit your report and receive real-time match notifications.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
          >
            Sign In / Demo Mode
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-5"
      >
        {submitError && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700" role="alert">
            {submitError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="report-title" className="block text-xs font-semibold text-slate-700 mb-1">
              Item Name <span className="text-red-600">*</span>
            </label>
            <input
              id="report-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isLost ? 'e.g. Matte White Wireless Earbuds' : 'e.g. Navy Blue Commuter Backpack'
              }
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {fieldErrors.title && (
              <p className="mt-1 text-xs text-red-600" role="alert">
                {fieldErrors.title}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="report-category" className="block text-xs font-semibold text-slate-700 mb-1">
              Category <span className="text-red-600">*</span>
            </label>
            <select
              id="report-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {ITEM_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            {fieldErrors.category && (
              <p className="mt-1 text-xs text-red-600" role="alert">
                {fieldErrors.category}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="report-occurred" className="block text-xs font-semibold text-slate-700 mb-1">
              {isLost ? 'Last Seen Date & Time' : 'Found Date & Time'}{' '}
              <span className="text-red-600">*</span>
            </label>
            <input
              id="report-occurred"
              type="datetime-local"
              value={occurredAt}
              onChange={(e) => setOccurredAt(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {fieldErrors.occurredAt && (
              <p className="mt-1 text-xs text-red-600" role="alert">
                {fieldErrors.occurredAt}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="report-brand" className="block text-xs font-semibold text-slate-700 mb-1">
              Brand
            </label>
            <input
              id="report-brand"
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g. Apple, AudioCore, Valor"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="report-color" className="block text-xs font-semibold text-slate-700 mb-1">
              Primary Color
            </label>
            <input
              id="report-color"
              type="text"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              placeholder="e.g. Matte White, Navy Blue, Black"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="report-location" className="block text-xs font-semibold text-slate-700 mb-1">
              {isLost ? 'Last Seen Location' : 'Found Location'} <span className="text-red-600">*</span>
            </label>
            <input
              id="report-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Main Science Library 2nd Floor Study Table"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {fieldErrors.location && (
              <p className="mt-1 text-xs text-red-600" role="alert">
                {fieldErrors.location}
              </p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="report-description" className="block text-xs font-semibold text-slate-700 mb-1">
              Detailed Public Description <span className="text-red-600">*</span>
            </label>
            <textarea
              id="report-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe general appearance, size, material, and visible condition without listing sensitive card numbers."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {fieldErrors.description && (
              <p className="mt-1 text-xs text-red-600" role="alert">
                {fieldErrors.description}
              </p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="report-features" className="block text-xs font-semibold text-slate-700 mb-1">
              Distinguishing Characteristics
            </label>
            <input
              id="report-features"
              type="text"
              value={distinguishingFeatures}
              onChange={(e) => setDistinguishingFeatures(e.target.value)}
              placeholder="e.g. Scuff next to USB-C port, small enamel pin, worn clasp"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="sm:col-span-2 bg-slate-50 rounded-xl border border-slate-200 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 mb-1.5">
              <Lock className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
              {isLost
                ? 'Additional Private Ownership Clues (Never Shown Publicly)'
                : 'Confidential Verification Notes (Hidden From Public & Claimants)'}
            </div>
            <label htmlFor="report-private" className="sr-only">
              Private ownership clues
            </label>
            <textarea
              id="report-private"
              rows={2}
              value={privateDetails}
              onChange={(e) => setPrivateDetails(e.target.value)}
              placeholder={
                isLost
                  ? 'e.g. Bluetooth device name, lock-screen wallpaper, inside pocket contents, serial suffix'
                  : 'e.g. Exact card names inside wallet, lock-screen image, hidden stickers or serial suffix'
              }
              className="w-full px-3.5 py-2 text-sm bg-white rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {!isLost && (
            <>
              <div className="flex items-center gap-2.5 sm:col-span-1">
                <input
                  id="stored-safely"
                  type="checkbox"
                  checked={storedSafely}
                  onChange={(e) => setStoredSafely(e.target.checked)}
                  className="w-4 h-4 text-blue-700 rounded border-slate-300 focus:ring-blue-600"
                />
                <label htmlFor="stored-safely" className="text-sm font-medium text-slate-700">
                  Item is safely stored
                </label>
              </div>
              <div className="sm:col-span-1">
                <label htmlFor="storage-hint" className="block text-xs font-semibold text-slate-700 mb-1">
                  Storage Desk / Locker (Admin Only)
                </label>
                <input
                  id="storage-hint"
                  type="text"
                  value={storageLocationHint}
                  onChange={(e) => setStorageLocationHint(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </>
          )}

          {/* Photo Upload */}
          <div className="sm:col-span-2">
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              {isLost ? 'Item Photograph (Optional, 1 image max)' : 'Item Photographs (Up to 4 images)'}
            </span>
            <label
              htmlFor="report-photo-upload"
              className="flex flex-col items-center justify-center border border-dashed border-slate-300 rounded-xl p-5 cursor-pointer hover:bg-slate-50 transition-colors"
            >
              <ImagePlus className="w-6 h-6 text-slate-400 mb-1.5" aria-hidden="true" />
              <span className="text-xs font-medium text-slate-700">
                {uploading ? 'Uploading image...' : 'Click to upload JPEG, PNG, or WebP (max 4 MB)'}
              </span>
              <input
                id="report-photo-upload"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple={!isLost}
                disabled={uploading}
                onChange={handleImageSelect}
                className="sr-only"
              />
            </label>

            {uploadedUrls.length > 0 && (
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
                {uploadedUrls.map((url) => (
                  <div key={url} className="relative rounded-lg overflow-hidden border border-slate-200 aspect-square bg-slate-100">
                    <img src={url} alt="Uploaded preview" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      aria-label="Remove uploaded photo"
                      onClick={() => setUploadedUrls((prev) => prev.filter((u) => u !== url))}
                      className="absolute top-1.5 right-1.5 p-1 bg-white/90 rounded-md text-slate-700 hover:text-red-600 shadow-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || uploading}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors"
          >
            {submitting ? 'Running AI Analysis & Matching...' : isLost ? 'Submit Lost Report' : 'Submit Found Report'}
          </button>
        </div>
      </form>
    </main>
  );
}
