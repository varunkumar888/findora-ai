import { useState } from 'react';
import { Link } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, FilePlus2, ShieldCheck } from 'lucide-react';
import {
  ITEM_CATEGORY_OPTIONS,
  reportFoundSchema,
  type PublicReportSummary,
  type ReportFoundInput,
} from '@findora/shared';
import { AppShell } from '../components/layout/AppShell';
import { FormField, INPUT_CLASSES } from '../components/forms/FormField';
import {
  ImageUploadDropzone,
  type StagedImagePreview,
} from '../components/forms/ImageUploadDropzone';
import { ErrorNotice, PrivacyShieldBadge } from '../components/ui/StateViews';
import { useAuth } from '../context/AuthContext';
import { CAMPUS_ZONES } from '../data/demoInvestigations';
import { ApiClientError, apiRequest } from '../lib/apiClient';

export function ReportFoundPage() {
  const [images, setImages] = useState<StagedImagePreview[]>([]);
  const [rawFiles, setRawFiles] = useState<Map<string, File>>(new Map());
  const [submitted, setSubmitted] = useState<PublicReportSummary | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { user } = useAuth();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ReportFoundInput>({
    resolver: zodResolver(reportFoundSchema),
    mode: 'onChange',
    reValidateMode: 'onChange',
    defaultValues: {
      title: '',
      category: 'electronics',
      color: '',
      brand: '',
      description: '',
      campusZoneId: 'main-lib',
      eventAt: '2026-12-08T15:00',
      custodyStatus: 'library_security_desk',
      handoverPreference: 'Main Library Ground Floor Security Counter',
      noSensitiveContentsAck: false,
    },
  });

  const handleImagesChange = (
    next: StagedImagePreview[],
    addedFiles?: Array<{ id: string; file: File }>,
  ) => {
    setImages(next);
    if (addedFiles && addedFiles.length > 0) {
      setRawFiles((prev) => {
        const copy = new Map(prev);
        for (const entry of addedFiles) {
          copy.set(entry.id, entry.file);
        }
        return copy;
      });
    }
  };

  const onSubmit = async (data: ReportFoundInput) => {
    setSubmitError(null);
    try {
      const created = await apiRequest<{ report: PublicReportSummary }>('/api/reports/found', {
        method: 'POST',
        body: JSON.stringify(data),
      });

      const uploadedImages: PublicReportSummary['images'] = [];
      for (const staged of images) {
        const file = rawFiles.get(staged.id);
        if (!file) continue;
        const formData = new FormData();
        formData.append('image', file);
        const upRes = await apiRequest<{ image: { id: string; url: string } }>(
          `/api/reports/${created.report.id}/images`,
          { method: 'POST', body: formData },
        );
        uploadedImages.push({
          id: upRes.image.id,
          url: upRes.image.url,
          alt: created.report.title,
          dominantColors: [],
          qualityScore: 1,
          phash: '',
        });
      }

      setSubmitted({ ...created.report, images: uploadedImages });
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to submit found report. Ensure backend server is running and you are signed in.',
      );
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="font-mono-tabular text-[11px] font-semibold tracking-wider uppercase text-cyan-300">
              Found Item Intake · Responsible Custody
            </span>
            <h1 className="font-display mt-1 text-2xl font-bold text-slate-100 sm:text-3xl">
              Report a Found Item
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Describe only outer visual characteristics so true owners can verify hidden details securely.
            </p>
          </div>
          <PrivacyShieldBadge label="Do Not Disclose Sensitive Contents" />
        </div>

        {!user && !submitted ? (
          <div className="mb-5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs text-amber-100">
            <p className="font-semibold">Sign in required to persist reports</p>
            <p className="mt-1 text-amber-100/85">
              Please{' '}
              <Link to="/auth" className="underline text-cyan-300">
                sign in at /auth
              </Link>{' '}
              so your found report and uploaded photos persist to SQLite.
            </p>
          </div>
        ) : null}

        {submitted ? (
          <section className="rounded-2xl border border-emerald-400/30 bg-[#0D1322] p-6">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" aria-hidden="true" />
              <div>
                <span className="font-mono-tabular text-[11px] uppercase text-emerald-300">
                  Persisted Found Report · {submitted.id}
                </span>
                <h2 className="font-display mt-1 text-xl font-bold text-slate-100">
                  {submitted.title}
                </h2>
                <p className="mt-1 text-xs text-slate-300">
                  Saved in SQLite ({submitted.custodyStatus}). Automated Vision/Semantic matching activates in Phases 4–5.
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                to="/dashboard"
                className="rounded-lg bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
              >
                View in Investigation Hub
              </Link>
              <button
                type="button"
                onClick={() => {
                  setSubmitted(null);
                  setImages([]);
                  setRawFiles(new Map());
                  reset();
                }}
                className="rounded-lg border border-slate-700 bg-[#131B2E] px-4 py-2 text-xs font-medium text-slate-200"
              >
                Submit Another Found Item
              </button>
            </div>
          </section>
        ) : (
          <div className="rounded-2xl border border-slate-800/90 bg-[#0D1322] p-6">
            {submitError ? (
              <div className="mb-5">
                <ErrorNotice title="Submission Failed" message={submitError} />
              </div>
            ) : null}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  label="Item Summary Title"
                  htmlFor="found-title"
                  required
                  error={errors.title?.message}
                >
                  <input
                    id="found-title"
                    type="text"
                    placeholder="e.g., Black Over-Ear Wireless Headphones"
                    className={INPUT_CLASSES}
                    {...register('title')}
                  />
                </FormField>

                <FormField
                  label="Category"
                  htmlFor="found-category"
                  required
                  error={errors.category?.message}
                >
                  <select id="found-category" className={INPUT_CLASSES} {...register('category')}>
                    {ITEM_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </FormField>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  label="Visible Color"
                  htmlFor="found-color"
                  required
                  error={errors.color?.message}
                >
                  <input
                    id="found-color"
                    type="text"
                    placeholder="e.g., Matte Black"
                    className={INPUT_CLASSES}
                    {...register('color')}
                  />
                </FormField>

                <FormField label="Visible Brand" htmlFor="found-brand" hint="Leave blank if unclear" error={errors.brand?.message}>
                  <input
                    id="found-brand"
                    type="text"
                    placeholder="e.g., Sony (optional)"
                    className={INPUT_CLASSES}
                    {...register('brand')}
                  />
                </FormField>
              </div>

              <FormField
                label="Outer Visual Description"
                htmlFor="found-description"
                required
                hint="Omit private wallet/ID/device contents"
                error={errors.description?.message}
              >
                <textarea
                  id="found-description"
                  rows={3}
                  placeholder="Describe where you found the item and visible exterior features only..."
                  className={INPUT_CLASSES}
                  {...register('description')}
                />
              </FormField>

              <ImageUploadDropzone
                images={images}
                onChange={handleImagesChange}
                label="Upload Finder Snapshot (Optional)"
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  label="Campus Zone Found"
                  htmlFor="found-zone"
                  required
                  error={errors.campusZoneId?.message}
                >
                  <select id="found-zone" className={INPUT_CLASSES} {...register('campusZoneId')}>
                    {CAMPUS_ZONES.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name} ({z.shortCode})
                      </option>
                    ))}
                  </select>
                </FormField>

                <FormField
                  label="Found Date & Time"
                  htmlFor="found-event-at"
                  required
                  error={errors.eventAt?.message}
                >
                  <input
                    id="found-event-at"
                    type="datetime-local"
                    className={INPUT_CLASSES}
                    {...register('eventAt')}
                  />
                </FormField>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  label="Current Custody Status"
                  htmlFor="found-custody"
                  required
                  error={errors.custodyStatus?.message}
                >
                  <select id="found-custody" className={INPUT_CLASSES} {...register('custodyStatus')}>
                    <option value="library_security_desk">Turned in at Main Library Security Desk</option>
                    <option value="student_union_lost_found">Student Union Lost &amp; Found Desk</option>
                    <option value="campus_safety_office">Campus Safety Office</option>
                    <option value="held_by_finder">Held safely by Finder</option>
                  </select>
                </FormField>

                <FormField
                  label="Safe Public Handover Spot"
                  htmlFor="found-handover"
                  required
                  error={errors.handoverPreference?.message}
                >
                  <input
                    id="found-handover"
                    type="text"
                    placeholder="e.g., Main Library Security Counter"
                    className={INPUT_CLASSES}
                    {...register('handoverPreference')}
                  />
                </FormField>
              </div>

              <div className="rounded-xl border border-cyan-400/20 bg-cyan-500/8 p-4">
                <label className="flex items-start gap-2.5 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-slate-700 bg-[#090E1A] accent-cyan-400"
                    {...register('noSensitiveContentsAck')}
                  />
                  <span>
                    I confirm I have not disclosed private wallet contents, ID numbers, passwords, or personal information in this public report.
                  </span>
                </label>
                {errors.noSensitiveContentsAck ? (
                  <p role="alert" className="mt-1.5 text-xs text-rose-400">
                    {errors.noSensitiveContentsAck.message}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  Your personal contact details stay hidden until verified handover
                </span>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-5 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-60"
                >
                  <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {isSubmitting ? 'Saving to Database...' : 'Submit Found Report'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}
