'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Upload } from 'lucide-react';
import { API_BASE_URL, ApiError, apiFetch, getAccessToken } from '@/lib/api-client';
import { useApp } from '@/components/providers';

interface PreviewResponse {
  filename: string;
  csvContent: string;
  headers: string[];
  sampleRows: Array<Record<string, string>>;
  suggestedMapping: Record<string, string>;
}

interface ImportJob {
  id: string;
  status: string;
  totalRows: number;
  createdRows: number;
  updatedRows: number;
  skippedRows: number;
  errorRows: Array<{ rowNumber: number; field: string; reason: string }>;
}

const SAMPLE_CSV = `First Name,Last Name,Email,Job Title,Company,Estimated Value
Nora,Bennett,nora.bennett@brightline.io,VP Sales,BrightLine Cloud,36000
Carlos,Vega,carlos@solisops.co,Head of Growth,Solis Ops,24000
Invalid,Row,not-an-email,Manager,Test Co,5000`;

export default function CsvImportPage() {
  const { notify } = useApp();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [duplicateStrategy, setDuplicateStrategy] = useState<'SKIP' | 'UPDATE'>('SKIP');
  const [job, setJob] = useState<ImportJob | null>(null);
  const [busy, setBusy] = useState(false);

  async function handlePreview(file?: File) {
    setBusy(true);
    try {
      const formData = new FormData();
      if (file) {
        formData.append('file', file);
      } else {
        formData.append('csvContent', csvText);
      }
      const token = getAccessToken();
      const res = await fetch(`${API_BASE_URL}/imports/csv/preview`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message ?? 'Preview failed');
      const data = json.data as PreviewResponse;
      setPreview(data);
      setMapping(data.suggestedMapping);
      setStep(2);
    } catch (err) {
      notify({ type: 'error', title: 'CSV preview failed', description: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function handleExecute() {
    if (!preview) return;
    setBusy(true);
    try {
      const started = await apiFetch<ImportJob>('/imports/csv/execute', {
        method: 'POST',
        body: JSON.stringify({
          filename: preview.filename,
          csvContent: preview.csvContent,
          entityType: 'LEAD',
          duplicateStrategy,
          columnMapping: mapping,
        }),
      });
      setJob(started);
      setStep(3);

      // Poll until background job completes
      for (let i = 0; i < 15; i++) {
        await new Promise((r) => setTimeout(r, 250));
        const latest = await apiFetch<ImportJob>(`/imports/${started.id}`);
        setJob(latest);
        if (['COMPLETED', 'PARTIAL_FAILURE', 'FAILED'].includes(latest.status)) break;
      }
      notify({ type: 'success', title: 'CSV import processed' });
    } catch (err) {
      notify({ type: 'error', title: 'Import execution failed', description: err instanceof ApiError ? err.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/leads" className="p-2 rounded border border-[#E2E8F0] bg-white hover:bg-slate-50">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold">CSV Lead Import Wizard</h1>
          <p className="text-sm text-[#475569]">3-step validated batch ingestion with duplicate deduplication.</p>
        </div>
      </div>

      <div className="flex gap-2 text-xs font-medium">
        {['1. Upload CSV', '2. Map Columns', '3. Job Summary'].map((label, idx) => (
          <div
            key={label}
            className={`px-3 py-1.5 rounded-md border ${
              step === idx + 1 ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'bg-white text-[#475569] border-[#E2E8F0]'
            }`}
          >
            {label}
          </div>
        ))}
      </div>

      {step === 1 ? (
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium mb-2">Upload `.csv` file</label>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handlePreview(file);
              }}
              className="text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Or paste CSV content (pre-loaded sample ready)</label>
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full rounded border border-[#E2E8F0] p-3 font-mono-tabular text-xs"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handlePreview()}
            className="rounded-md bg-[#2563EB] text-white px-4 py-2 text-sm font-semibold flex items-center gap-2"
          >
            <Upload className="w-4 h-4" />
            {busy ? 'Parsing...' : 'Preview & Map Columns'}
          </button>
        </div>
      ) : null}

      {step === 2 && preview ? (
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 space-y-5">
          <div className="grid sm:grid-cols-2 gap-3">
            {preview.headers.map((header) => (
              <div key={header} className="flex items-center justify-between gap-2 border border-[#E2E8F0] rounded p-2.5">
                <span className="text-sm font-medium">{header}</span>
                <select
                  value={mapping[header] ?? ''}
                  onChange={(e) => setMapping({ ...mapping, [header]: e.target.value })}
                  className="rounded border border-[#E2E8F0] px-2 py-1 text-xs bg-white"
                >
                  <option value="">Skip column</option>
                  <option value="firstName">First Name</option>
                  <option value="lastName">Last Name</option>
                  <option value="email">Email</option>
                  <option value="phone">Phone</option>
                  <option value="jobTitle">Job Title</option>
                  <option value="companyNameRaw">Company</option>
                  <option value="estimatedValueDollars">Est. Value ($)</option>
                  <option value="source">Source</option>
                </select>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-4 text-sm">
            <span className="font-medium">Duplicate email rule:</span>
            <label className="flex items-center gap-1.5">
              <input type="radio" checked={duplicateStrategy === 'SKIP'} onChange={() => setDuplicateStrategy('SKIP')} />
              Skip existing
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" checked={duplicateStrategy === 'UPDATE'} onChange={() => setDuplicateStrategy('UPDATE')} />
              Update existing
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setStep(1)} className="px-3.5 py-2 text-sm rounded border border-[#E2E8F0]">Back</button>
            <button type="button" disabled={busy} onClick={() => void handleExecute()} className="px-4 py-2 text-sm rounded bg-[#2563EB] text-white font-semibold">
              {busy ? 'Importing...' : 'Run Import Job'}
            </button>
          </div>
        </div>
      ) : null}

      {step === 3 && job ? (
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold">
            <CheckCircle2 className="w-5 h-5 text-[#059669]" />
            Import Status: {job.status}
          </div>
          <div className="grid grid-cols-4 gap-3 text-center">
            <div className="p-3 rounded bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-xs text-[#475569]">Total Rows</div>
              <div className="text-xl font-bold font-mono-tabular">{job.totalRows}</div>
            </div>
            <div className="p-3 rounded bg-emerald-50 border border-emerald-200">
              <div className="text-xs text-[#059669]">Created</div>
              <div className="text-xl font-bold font-mono-tabular text-[#059669]">{job.createdRows}</div>
            </div>
            <div className="p-3 rounded bg-blue-50 border border-blue-200">
              <div className="text-xs text-[#2563EB]">Updated</div>
              <div className="text-xl font-bold font-mono-tabular text-[#2563EB]">{job.updatedRows}</div>
            </div>
            <div className="p-3 rounded bg-amber-50 border border-amber-200">
              <div className="text-xs text-[#D97706]">Errors</div>
              <div className="text-xl font-bold font-mono-tabular text-[#D97706]">{job.errorRows.length}</div>
            </div>
          </div>

          {job.errorRows.length > 0 ? (
            <div className="border border-red-200 rounded p-3 bg-red-50/60 text-xs space-y-1">
              <div className="font-semibold text-[#DC2626]">Validation Errors</div>
              {job.errorRows.map((err, i) => (
                <div key={i}>Row {err.rowNumber} ({err.field}): {err.reason}</div>
              ))}
            </div>
          ) : null}

          <Link href="/leads" className="inline-block rounded-md bg-[#2563EB] text-white px-4 py-2 text-sm font-semibold">
            Return to Leads
          </Link>
        </div>
      ) : null}
    </div>
  );
}
