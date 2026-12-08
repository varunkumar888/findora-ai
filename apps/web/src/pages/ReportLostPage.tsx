import { useState } from 'react';
import { Link } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Lock,
  SearchCheck,
} from 'lucide-react';
import {
  ITEM_CATEGORY_OPTIONS,
  reportLostSchema,
  reportLostStep1Schema,
  reportLostStep2Schema,
  type PublicReportSummary,
  type ReportLostInput,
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

const STEP_TITLES = [
  '1. Item Identity',
  '2. Location, Time & Photos',
  '3. Private Verification Clues',
] as const;

export function ReportLostPage() {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [images, setImages] = useState<StagedImagePreview[]>([]);
  const [rawFiles, setRawFiles] = useState<Map<string, File>>(new Map());
  const [submittedReport, setSubmittedReport] = useState<PublicReportSummary | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { user } = useAuth();

  const {
    register,
    handleSubmit,
    getValues,
    setError,
    clearErrors,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ReportLostInput>({
    resolver: zodResolver(reportLostSchema),
    mode: 'onChange',
    reValidateMode: 'onChange',
    defaultValues: {
      title: '',
      category: 'electronics',
      color: '',
      brand: '',
      model: '',
      description: '',
      distinguishingFeatures: '',
      campusZoneId: 'eng-quad',
      locationDetail: '',
      eventAt: '2026-12-08T14:00',
      privateCluePrompt: '',
      privateClueAnswer: '',
      contactPreference: 'in_app_only',
      privacyAck: false,
    },
  });

  const handleImagesChange = (next: StagedImagePreview[], addedFiles?: Array<{ id: string; file: File }>) => {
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

  const goNext = () => {
    const values = getValues();
    const schema = step === 0 ? reportLostStep1Schema : reportLostStep2Schema;
    const fields =
      step === 0
        ? ([
            'title',
            'category',
            'color',
            'brand',
            'model',
            'description',
            'distinguishingFeatures',
          ] as const)
        : (['campusZoneId', 'locationDetail', 'eventAt'] as const);

    clearErrors([...fields]);
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof ReportLostInput | undefined;
        if (field) {
          setError(field, { type: 'manual', message: issue.message });
        }
      }
      return;
    }
    setStep((s) => (s < 2 ? ((s + 1) as 0 | 1 | 2) : s));
  };

  const onSubmit = async (data: ReportLostInput) => {
    setSubmitError(null);
    try {
      const created = await apiRequest<{ report: PublicReportSummary }>('/api/reports/lost', {
        method: 'POST',
        body: JSON.stringify(data),
      });

      const uploadedImages: PublicReportSummary['images'] = [];
      for (const staged of images) {
        const file = rawFiles.get(staged.id);
        if (!file) continue;
        const formData = new FormData();
        formData.append('image', file);
        const upRes = await apiRequest<{
          image: { id: string; url: string };
        }>(`/api/reports/${created.report.id}/images`, {
          method: 'POST',
          body: formData,
        });
        uploadedImages.push({
          id: upRes.image.id,
          url: upRes.image.url,
          alt: created.report.title,
          dominantColors: [],
          qualityScore: 1,
          phash: '',
        });
      }

      setSubmittedReport({
        ...created.report,
        images: uploadedImages,
      });
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to submit lost report. Ensure backend server is running and you are signed in.',
      );
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="font-mono-tabular text-[11px] font-semibold tracking-wider uppercase text-amber-300">
              Lost Item Intake · Multi-Step Dossier
            </span>
            <h1 className="font-display mt-1 text-2xl font-bold text-slate-100 sm:text-3xl">
              Report a Lost Belonging
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Persisted to SQLite with isolated hashed private ownership clues and server-side image validation.
            </p>
          </div>
          <PrivacyShieldBadge label="Private Clues Never Exposed Publicly" />
        </div>

        {!user && !submittedReport ? (
          <div className="mb-5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs text-amber-100">
            <p className="font-semibold">Sign in required to persist reports</p>
            <p className="mt-1 text-amber-100/85">
              You can complete the form steps below, or{' '}
              <Link to="/auth" className="underline text-cyan-300">
                sign in at /auth
              </Link>{' '}
              first so submission saves to your authenticated SQLite account.
            </p>
          </div>
        ) : null}

        {submittedReport ? (
          <section
            aria-label="Report Persisted Confirmation"
            className="rounded-2xl border border-emerald-400/30 bg-[#0D1322] p-6"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-400/30 bg-emerald-500/12 text-emerald-300">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <span className="font-mono-tabular text-[11px] uppercase text-emerald-300">
                  Persisted to Database · {submittedReport.id}
                </span>
                <h2 className="font-display mt-1 text-xl font-bold text-slate-100">
                  {submittedReport.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Saved in SQLite with isolated private clue hashes. Automated multi-agent investigation connects in Phases 4–5.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-3 rounded-xl border border-slate-800 bg-[#090E1A] p-4 text-xs sm:grid-cols-3">
              <div>
                <p className="font-mono-tabular text-[10px] uppercase text-slate-500">Campus Zone</p>
                <p className="mt-1 font-medium text-slate-200">{submittedReport.campusZoneName}</p>
              </div>
              <div>
                <p className="font-mono-tabular text-[10px] uppercase text-slate-500">Photos Uploaded</p>
                <p className="mt-1 font-medium text-slate-200">{submittedReport.images.length}</p>
              </div>
              <div>
                <p className="font-mono-tabular text-[10px] uppercase text-slate-500">Private Clues</p>
                <p className="mt-1 font-medium text-emerald-300">Hashed &amp; Isolated</p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300"
              >
                View in Investigation Hub
              </Link>
              <button
                type="button"
                onClick={() => {
                  setSubmittedReport(null);
                  setStep(0);
                  setImages([]);
                  setRawFiles(new Map());
                  reset();
                }}
                className="rounded-lg border border-slate-700 bg-[#131B2E] px-4 py-2 text-xs font-medium text-slate-200"
              >
                Report Another Lost Item
              </button>
            </div>
          </section>
        ) : (
          <div className="rounded-2xl border border-slate-800/90 bg-[#0D1322] p-6">
            <ol className="mb-6 grid gap-2 sm:grid-cols-3" aria-label="Form steps">
              {STEP_TITLES.map((title, idx) => {
                const active = step === idx;
                const done = idx < step;
                return (
                  <li
                    key={title}
                    className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium transition ${
                      active
                        ? 'border-cyan-400/50 bg-cyan-500/12 text-cyan-200'
                        : done
                          ? 'border-emerald-400/30 bg-emerald-500/8 text-emerald-300'
                          : 'border-slate-800 bg-[#090E1A] text-slate-500'
                    }`}
                  >
                    {title}
                  </li>
                );
              })}
            </ol>

            {submitError ? (
              <div className="mb-5">
                <ErrorNotice title="Submission Failed" message={submitError} />
              </div>
            ) : null}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
              {step === 0 ? (
                <div className="space-y-4">
                  <FormField
                    label="Item Name"
                    htmlFor="lost-title"
                    required
                    error={errors.title?.message}
                  >
                    <input
                      id="lost-title"
                      type="text"
                      placeholder="e.g., Sony WH-1000XM5 Matte Black Headphones"
                      className={INPUT_CLASSES}
                      {...register('title')}
                    />
                  </FormField>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      label="Category"
                      htmlFor="lost-category"
                      required
                      error={errors.category?.message}
                    >
                      <select id="lost-category" className={INPUT_CLASSES} {...register('category')}>
                        {ITEM_CATEGORY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </FormField>

                    <FormField
                      label="Primary Color"
                      htmlFor="lost-color"
                      required
                      error={errors.color?.message}
                    >
                      <input
                        id="lost-color"
                        type="text"
                        placeholder="e.g., Matte Black"
                        className={INPUT_CLASSES}
                        {...register('color')}
                      />
                    </FormField>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="Brand" htmlFor="lost-brand" hint="Optional" error={errors.brand?.message}>
                      <input
                        id="lost-brand"
                        type="text"
                        placeholder="e.g., Sony"
                        className={INPUT_CLASSES}
                        {...register('brand')}
                      />
                    </FormField>
                    <FormField label="Model" htmlFor="lost-model" hint="Optional" error={errors.model?.message}>
                      <input
                        id="lost-model"
                        type="text"
                        placeholder="e.g., WH-1000XM5"
                        className={INPUT_CLASSES}
                        {...register('model')}
                      />
                    </FormField>
                  </div>

                  <FormField
                    label="Public Visual Description"
                    htmlFor="lost-description"
                    required
                    hint="Min 20 characters"
                    error={errors.description?.message}
                  >
                    <textarea
                      id="lost-description"
                      rows={3}
                      placeholder="Describe outward appearance, stickers, case color, or wear marks (do not include secret serials or private proof here)..."
                      className={INPUT_CLASSES}
                      {...register('description')}
                    />
                  </FormField>

                  <FormField
                    label="Distinguishing Features"
                    htmlFor="lost-features"
                    hint="Comma-separated"
                    error={errors.distinguishingFeatures?.message}
                  >
                    <input
                      id="lost-features"
                      type="text"
                      placeholder="e.g., Cyan compass sticker on left earcup, braided cable"
                      className={INPUT_CLASSES}
                      {...register('distinguishingFeatures')}
                    />
                  </FormField>
                </div>
              ) : null}

              {step === 1 ? (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      label="Campus Zone"
                      htmlFor="lost-zone"
                      required
                      error={errors.campusZoneId?.message}
                    >
                      <select id="lost-zone" className={INPUT_CLASSES} {...register('campusZoneId')}>
                        {CAMPUS_ZONES.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.name} ({z.shortCode})
                          </option>
                        ))}
                      </select>
                    </FormField>

                    <FormField
                      label="Approximate Lost Date & Time"
                      htmlFor="lost-event-at"
                      required
                      error={errors.eventAt?.message}
                    >
                      <input
                        id="lost-event-at"
                        type="datetime-local"
                        className={INPUT_CLASSES}
                        {...register('eventAt')}
                      />
                    </FormField>
                  </div>

                  <FormField
                    label="Building / Area Context"
                    htmlFor="lost-location-detail"
                    required
                    hint="Exact room redacted publicly"
                    error={errors.locationDetail?.message}
                  >
                    <input
                      id="lost-location-detail"
                      type="text"
                      placeholder="e.g., 3rd Floor Study Commons near east stairs"
                      className={INPUT_CLASSES}
                      {...register('locationDetail')}
                    />
                  </FormField>

                  <ImageUploadDropzone
                    images={images}
                    onChange={handleImagesChange}
                    label="Reference Item Photographs (Optional)"
                  />
                </div>
              ) : null}

              {step === 2 ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/8 p-4 text-xs text-slate-300">
                    <div className="flex items-center gap-2 font-semibold text-emerald-300">
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      Isolated Private Ownership Clues
                    </div>
                    <p className="mt-1 leading-relaxed">
                      Stored in the server-only private_item_clues table with HMAC hashes. Never exposed in public report listings.
                    </p>
                  </div>

                  <FormField
                    label="Private Clue Prompt"
                    htmlFor="lost-private-prompt"
                    required
                    error={errors.privateCluePrompt?.message}
                  >
                    <input
                      id="lost-private-prompt"
                      type="text"
                      placeholder="e.g., What are the last 4 digits of the serial number inside the left earcup?"
                      className={INPUT_CLASSES}
                      {...register('privateCluePrompt')}
                    />
                  </FormField>

                  <FormField
                    label="Secret Ownership Answer"
                    htmlFor="lost-private-answer"
                    required
                    error={errors.privateClueAnswer?.message}
                  >
                    <input
                      id="lost-private-answer"
                      type="text"
                      placeholder="e.g., 7842"
                      className={INPUT_CLASSES}
                      {...register('privateClueAnswer')}
                    />
                  </FormField>

                  <FormField
                    label="Handover Contact Preference"
                    htmlFor="lost-contact-pref"
                    required
                    error={errors.contactPreference?.message}
                  >
                    <select
                      id="lost-contact-pref"
                      className={INPUT_CLASSES}
                      {...register('contactPreference')}
                    >
                      <option value="in_app_only">In-app coordination only (no phone/email shared)</option>
                      <option value="campus_desk_mediation">Campus Security / Library Desk drop-off</option>
                      <option value="email_after_verify">Reveal campus email only after mutual consent &amp; verification</option>
                    </select>
                  </FormField>

                  <div>
                    <label className="flex items-start gap-2.5 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 rounded border-slate-700 bg-[#090E1A] accent-cyan-400"
                        {...register('privacyAck')}
                      />
                      <span>
                        I confirm that my private verification clues are accurate and understand they remain isolated from public finder views.
                      </span>
                    </label>
                    {errors.privacyAck ? (
                      <p role="alert" className="mt-1 text-xs text-rose-400">
                        {errors.privacyAck.message}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
                {step > 0 ? (
                  <button
                    type="button"
                    onClick={() => setStep((s) => (s > 0 ? ((s - 1) as 0 | 1 | 2) : s))}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#131B2E] px-4 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Previous Step
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-500">Step 1 of 3</span>
                )}

                {step < 2 ? (
                  <button
                    type="button"
                    onClick={goNext}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300"
                  >
                    Continue
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-60"
                  >
                    <SearchCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {isSubmitting ? 'Saving to Database...' : 'Submit Lost Report'}
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}
