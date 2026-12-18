import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { uniqueTaskService } from '../../services/uniqueTaskService';
import {
  workingCalendarService,
  formatDateYYYYMMDD,
  normalizeFrequencyName,
} from '../../services/workingCalendarService';
import { DEPARTMENTS, TASK_PRIORITY } from '../../config/constants';

function parseSpreadsheetDate(rawVal, fallbackDate) {
  if (rawVal === null || rawVal === undefined || rawVal === '') return fallbackDate;
  if (typeof rawVal === 'number' && XLSX.SSF?.parse_date_code) {
    const parsed = XLSX.SSF.parse_date_code(rawVal);
    if (parsed?.y && parsed?.m && parsed?.d) {
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${m}-${d}`;
    }
  }
  const str = String(rawVal).trim();
  const ddmmyyyy = str.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (ddmmyyyy) {
    const [, dd, mm, yyyy] = ddmmyyyy;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  const formatted = formatDateYYYYMMDD(str);
  return formatted || fallbackDate;
}

function parseBoolCell(val) {
  if (typeof val === 'boolean') return val;
  const s = String(val || '').trim().toLowerCase();
  return s === 'yes' || s === 'true' || s === '1' || s === 'y';
}

export function BulkTaskUploadModal({ isOpen, onClose, onSuccess }) {
  const { user } = useAuth();
  const [parsedRows, setParsedRows] = useState([]);
  const [fileName, setFileName] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [result, setResult] = useState(null);
  const [parseError, setParseError] = useState('');

  if (!isOpen) return null;

  const calConfig = workingCalendarService.getConfig();
  const todayStr = formatDateYYYYMMDD(new Date());

  const handleDownloadSample = () => {
    const sampleData = [
      {
        'Assigned To (Name)': '',
        Department: DEPARTMENTS[0] || 'Operations',
        Description: '',
        Priority: 'Medium',
        Frequency: 'One Time',
        'Start Date': todayStr,
        'End Date': todayStr,
        'Custom Days': '',
        'Event Name': '',
        Reminder: 'Yes',
        'Attachment Required': 'No',
      },
    ];

    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Unique_Tasks_Upload');
    XLSX.writeFile(wb, `Processly_Bulk_Tasks_Template_${todayStr}.xlsx`);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError('');
    setResult(null);
    setFileName(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rawJson = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });

      if (!rawJson.length) {
        setParseError('Uploaded sheet is empty. Please fill at least one task row.');
        setParsedRows([]);
        return;
      }

      const mapped = rawJson.map((r, idx) => {
        const lowerMap = {};
        Object.keys(r).forEach((k) => {
          lowerMap[k.trim().toLowerCase()] = r[k];
        });

        const rawFreq =
          lowerMap['frequency'] ||
          lowerMap['task frequency'] ||
          lowerMap['type'] ||
          'One Time';
        const normFreq = normalizeFrequencyName(rawFreq);
        const startDate = parseSpreadsheetDate(
          lowerMap['start date'] || lowerMap['start_date'] || lowerMap['date'],
          todayStr
        );
        const endDate = parseSpreadsheetDate(
          lowerMap['end date'] || lowerMap['end_date'] || lowerMap['due date'] || lowerMap['planned date'],
          startDate
        );

        const startBeyond = workingCalendarService.isDateBeyondRange(startDate);
        const endBeyond = workingCalendarService.isDateBeyondRange(endDate);
        const previewAdj = workingCalendarService.resolveScheduledDate(startDate, normFreq);

        return {
          rowNo: idx + 2,
          name: String(
            lowerMap['assigned to (name)'] ||
              lowerMap['assigned to'] ||
              lowerMap['doer'] ||
              lowerMap['employee'] ||
              lowerMap['name'] ||
              'Team Member'
          ).trim(),
          department: String(lowerMap['department'] || 'Operations').trim(),
          description: String(
            lowerMap['description'] ||
              lowerMap['task'] ||
              lowerMap['title'] ||
              lowerMap['task description'] ||
              ''
          ).trim(),
          priority: TASK_PRIORITY.includes(lowerMap['priority']) ? lowerMap['priority'] : 'Medium',
          frequency: normFreq,
          routeTarget: normFreq === 'One Time' ? 'Delegation' : 'Checklist',
          start_date: startDate,
          end_date: endDate < startDate ? startDate : endDate,
          custom_interval_days: Number.parseInt(
            lowerMap['custom days'] || lowerMap['custom_interval_days'] || lowerMap['interval'] || 1,
            10
          ) || 1,
          event_name: String(lowerMap['event name'] || lowerMap['event_name'] || '').trim() || null,
          reminder_required: parseBoolCell(lowerMap['reminder'] || lowerMap['reminder required']),
          attachment_enable: parseBoolCell(lowerMap['attachment required'] || lowerMap['attachment']),
          outOfCalendar: startBeyond || endBeyond,
          calendarHint: startBeyond || endBeyond
            ? `Exceeds Task Calendar limit (${calConfig.endDate})`
            : previewAdj.wasAdjusted
              ? previewAdj.adjustReason
              : previewAdj.skipDay
                ? previewAdj.adjustReason
                : 'Valid Working Day',
        };
      });

      setParsedRows(mapped.filter((m) => m.description));
    } catch (err) {
      setParseError(`Failed to read file: ${err.message}`);
      setParsedRows([]);
    }
  };

  const handleUploadAll = async () => {
    if (!parsedRows.length) return;
    setIsUploading(true);
    setResult(null);
    try {
      const summary = await uniqueTaskService.createBulkUniqueTasks(parsedRows, user);
      setResult(summary);
      if (summary.created > 0 && onSuccess) {
        onSuccess(summary);
      }
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/40">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-600 text-white rounded-2xl shadow-md shadow-indigo-500/20">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-white">
                Bulk Upload Tasks to Unique Tasks
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                One Time routes to <strong>Delegation</strong> · Recurring / Event routes to <strong>Checklist</strong> · Calendar Limit:{' '}
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{calConfig.startDate} to {calConfig.endDate}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1 text-xs">
          {/* Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl border border-dashed border-indigo-300 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/20">
            <div className="space-y-1">
              <p className="font-bold text-slate-800 dark:text-slate-200">
                Upload Excel (.xlsx / .xls) or CSV File
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Supports Daily, Weekly, Monthly, Quarterly, Half-Yearly/Halfly, Yearly, Custom, Event Based & One Time.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadSample}
                className="flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                <span>Sample Excel</span>
              </button>
              <label className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold cursor-pointer shadow-xs">
                <Upload className="w-3.5 h-3.5" />
                <span>{fileName ? 'Change File' : 'Choose Excel / CSV'}</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {parseError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {result && (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-black">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  Uploaded {result.created}/{result.total} Tasks into unique_tasks (Delegation: {result.delegationCount} · Checklist: {result.checklistCount})
                </span>
              </div>
              {result.errors.length > 0 && (
                <ul className="text-[11px] text-rose-600 dark:text-rose-400 list-disc pl-5 space-y-0.5 max-h-24 overflow-y-auto">
                  {result.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Preview Table */}
          {parsedRows.length > 0 && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                  Preview ({parsedRows.length} rows from {fileName})
                </span>
                <span className="text-[11px] text-slate-500">
                  Delegation: {parsedRows.filter((r) => r.routeTarget === 'Delegation').length} · Checklist:{' '}
                  {parsedRows.filter((r) => r.routeTarget === 'Checklist').length}
                </span>
              </div>
              <div className="overflow-x-auto max-h-72">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-[10px] font-black uppercase text-slate-600 dark:text-slate-300 sticky top-0">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Doer</th>
                      <th className="px-3 py-2">Description</th>
                      <th className="px-3 py-2">Frequency</th>
                      <th className="px-3 py-2">Target Table</th>
                      <th className="px-3 py-2">Range</th>
                      <th className="px-3 py-2">Calendar Rule Check</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {parsedRows.map((row) => (
                      <tr key={row.rowNo} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2 font-mono text-slate-400">{row.rowNo}</td>
                        <td className="px-3 py-2 font-bold text-slate-800 dark:text-slate-200">{row.name}</td>
                        <td className="px-3 py-2 text-slate-700 dark:text-slate-300 max-w-[200px] truncate">
                          {row.description}
                        </td>
                        <td className="px-3 py-2 font-semibold">{row.frequency}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              row.routeTarget === 'Delegation'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300'
                            }`}
                          >
                            {row.routeTarget}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono whitespace-nowrap">
                          {row.start_date} → {row.end_date}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`text-[10px] font-semibold ${
                              row.outOfCalendar
                                ? 'text-rose-600 dark:text-rose-400 font-bold'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {row.calendarHint}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!parsedRows.length || isUploading}
            onClick={handleUploadAll}
            className="flex items-center gap-2 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-md disabled:opacity-50 cursor-pointer"
          >
            {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>{isUploading ? 'Uploading & Routing...' : `Upload ${parsedRows.length || ''} Tasks`}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default BulkTaskUploadModal;
