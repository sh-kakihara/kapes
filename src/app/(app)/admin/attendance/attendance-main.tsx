"use client";

import { useState, useRef, useTransition, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";

// ---------- ColFilter ----------
type NumericFilter = { min: string; max: string; eq: string; ne: string };
type TextFilter = string;
type FilterValue = NumericFilter | TextFilter;

function isNumericFilter(v: FilterValue): v is NumericFilter {
  return typeof v === "object";
}

function isNumericFilterActive(v: FilterValue | undefined): boolean {
  if (!v || !isNumericFilter(v)) return false;
  return v.min !== "" || v.max !== "" || v.eq !== "" || v.ne !== "";
}

function ColFilter({
  label,
  colKey,
  sortState,
  filters,
  isNumeric = false,
  isBoolean = false,
  onToggleSort,
  onFilter,
  onNumericFilter,
  align = "left",
}: {
  label: string;
  colKey: string;
  sortState: { col: string; dir: "asc" | "desc" } | null;
  filters: Record<string, FilterValue>;
  isNumeric?: boolean;
  isBoolean?: boolean;
  onToggleSort: (col: string) => void;
  onFilter: (col: string, val: string) => void;
  onNumericFilter: (col: string, field: keyof NumericFilter, val: string) => void;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const [popupPos, setPopupPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !popupRef.current?.contains(t)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  function handleOpenToggle() {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const viewH = window.innerHeight;
      const popH = isBoolean ? 110 : isNumeric ? 190 : 60;
      const top = rect.bottom + popH > viewH ? rect.top - popH - 4 : rect.bottom + 4;
      setPopupPos({ top, left: rect.left });
    }
    setOpen((v) => !v);
  }

  const sortDir = sortState?.col === colKey ? sortState.dir : null;
  const fv = filters[colKey];
  const isFiltered = isNumeric ? isNumericFilterActive(fv) : !!fv;
  const nf: NumericFilter = (fv && isNumericFilter(fv)) ? fv : { min: "", max: "", eq: "", ne: "" };

  function clearFilter() {
    if (isNumeric) {
      onNumericFilter(colKey, "min", "");
      onNumericFilter(colKey, "max", "");
      onNumericFilter(colKey, "eq", "");
      onNumericFilter(colKey, "ne", "");
    } else {
      onFilter(colKey, "");
    }
    setOpen(false);
  }

  const popup = open && mounted ? (
    <div
      ref={popupRef}
      style={{ position: "fixed", top: popupPos.top, left: popupPos.left, zIndex: 9999 }}
      className="bg-white border border-gray-200 rounded shadow-lg p-3 min-w-[180px]"
    >
      {isBoolean ? (
        <div className="space-y-1">
          {([["", "すべて"], ["true", "免除あり"], ["false", "免除なし"]] as [string, string][]).map(([val, text]) => (
            <button
              key={val}
              onClick={() => { onFilter(colKey, val); setOpen(false); }}
              className={`w-full text-left text-xs px-2 py-1.5 rounded hover:bg-blue-50 ${(fv ?? "") === val ? "bg-blue-100 text-blue-700 font-medium" : "text-gray-700"}`}
            >
              {text}
            </button>
          ))}
        </div>
      ) : isNumeric ? (
        <div className="space-y-1.5">
          {([ ["min", "以上"], ["max", "以下"], ["eq", "と同じ"], ["ne", "以外"] ] as [keyof NumericFilter, string][]).map(([field, label], i) => (
            <div key={field} className="flex items-center gap-1.5">
              <input
                ref={i === 0 ? inputRef : undefined}
                type="text"
                inputMode="numeric"
                value={nf[field]}
                onChange={(e) => onNumericFilter(colKey, field, e.target.value)}
                placeholder="数値"
                className="w-full border border-gray-300 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
              <span className="text-xs text-gray-600 whitespace-nowrap">{label}</span>
            </div>
          ))}
        </div>
      ) : (
        <input
          ref={inputRef}
          type="text"
          value={(fv as string) ?? ""}
          onChange={(e) => onFilter(colKey, e.target.value)}
          placeholder="絞り込み..."
          className="w-full border border-gray-300 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400"
        />
      )}
      {isFiltered && (
        <button
          onClick={clearFilter}
          className="mt-2 text-xs text-gray-500 hover:text-red-500 w-full text-left"
        >
          クリア
        </button>
      )}
    </div>
  ) : null;

  return (
    <div className={`flex items-center gap-0.5 ${align === "right" ? "justify-end" : ""}`} ref={ref}>
      <span className="whitespace-nowrap">{label}</span>
      <button
        onClick={() => onToggleSort(colKey)}
        className="text-xs text-gray-400 hover:text-blue-600 px-0.5 shrink-0"
        title="並び替え"
      >
        {sortDir === "asc" ? "▲" : sortDir === "desc" ? "▼" : "⇅"}
      </button>
      <div className="shrink-0">
        <button
          ref={triggerRef}
          onClick={handleOpenToggle}
          className={`text-xs px-0.5 hover:text-blue-600 ${isFiltered ? "text-blue-600 font-bold" : "text-gray-400"}`}
          title="フィルター"
        >
          ▽
        </button>
        {mounted && createPortal(popup, document.body)}
      </div>
    </div>
  );
}
function periodSortKey(name: string): number {
  const m = name.match(/^(\d+)年度(夏期|冬期)$/);
  if (!m) return 0;
  return parseInt(m[1]) * 2 + (m[2] === "夏期" ? 1 : 2);
}

import { calcBonus, calcPayment } from "@/lib/attendance-calc";
import {
  createAttendancePeriod,
  getAttendanceRecords,
  importAttendanceRecords,
  addAttendanceRecordManually,
  updateAttendanceRecord,
  deleteAttendanceRecord,
  deleteAllAttendanceRecords,
  type AttendancePeriodRow,
  type AttendanceRecordRow,
  type ImportAttendanceRow,
} from "@/server/attendance";
import { downloadCsv, parseCsvFile } from "@/lib/csv-utils";

const CSV_HEADERS = [
  "社員番号", "氏名", "出勤日数", "有休日数", "欠勤日数",
  "遅早時間", "普通残業時間", "深夜残業時間", "休日出勤時間", "法定休出時間",
];

type EditState = {
  work_days: string;
  paid_leave_days: string;
  absent_days: string;
  late_early_hours: string;
  overtime_hours: string;
  night_overtime_hours: string;
  holiday_hours: string;
  legal_holiday_hours: string;
  bonus_eligible: boolean;
  bonus_override: string;
  deduction_exempt: boolean;
  notes: string;
  _employee_bonus: number | null;
  _employee_position_allowance: number | null;
};

function fmt(n: number | string | null | undefined): string {
  if (n == null || n === "") return "";
  const num = Number(n);
  if (isNaN(num)) return String(n);
  return num % 1 === 0 ? String(num) : num.toFixed(2);
}

function parseNum(v: string): number | null {
  const s = v.trim();
  if (s === "" || s === "-") return null;
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

function previewBonus(edit: EditState): number {
  const override = parseNum(edit.bonus_override);
  if (override !== null) return override;
  return calcBonus(
    edit.bonus_eligible,
    parseNum(edit.paid_leave_days),
    parseNum(edit.absent_days),
    parseNum(edit.late_early_hours)
  );
}

function previewBaseAmount(edit: EditState): number {
  const bonus = previewBonus(edit);
  return (edit._employee_bonus ?? 0) + bonus;
}

function previewPayment(edit: EditState): number {
  const base = previewBaseAmount(edit);
  const bonusOverrideSet = parseNum(edit.bonus_override) !== null;
  const applyDeduction = edit.bonus_eligible && !bonusOverrideSet && !edit.deduction_exempt;
  return calcPayment(
    applyDeduction,
    base || null,
    edit._employee_position_allowance,
    applyDeduction ? parseNum(edit.absent_days) : null,
    applyDeduction ? parseNum(edit.late_early_hours) : null
  ) ?? 0;
}

// ---------- EditModal ----------
const EDIT_FIELDS: { key: keyof EditState; label: string; unit?: string }[] = [
  { key: "work_days",            label: "出勤日数",     unit: "日" },
  { key: "paid_leave_days",      label: "有休日数",     unit: "日" },
  { key: "absent_days",          label: "欠勤日数",     unit: "日" },
  { key: "late_early_hours",     label: "遅早時間",     unit: "時間" },
  { key: "overtime_hours",       label: "普通残業時間", unit: "時間" },
  { key: "night_overtime_hours", label: "深夜残業時間", unit: "時間" },
  { key: "holiday_hours",        label: "休日出勤時間", unit: "時間" },
  { key: "legal_holiday_hours",  label: "法定休出時間", unit: "時間" },
  { key: "notes",                label: "備考" },
];

function EditModal({
  row,
  editState,
  saving,
  onClose,
  onSave,
  onChange,
}: {
  row: AttendanceRecordRow;
  editState: EditState;
  saving: boolean;
  onClose: () => void;
  onSave: () => void;
  onChange: <K extends keyof EditState>(key: K, value: EditState[K]) => void;
}) {
  const liveBonus   = previewBonus(editState);
  const liveBase    = previewBaseAmount(editState);
  const livePayment = previewPayment(editState);

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        {/* ヘッダー */}
        <div className="flex items-center justify-between px-6 py-4 border-b sticky top-0 bg-white">
          <div>
            <p className="font-bold text-lg text-gray-800">{row.name}</p>
            <p className="text-xs text-gray-500 mt-0.5">
              {[row.employee_number, row.department, row.section].filter(Boolean).join("　／　")}
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl font-bold">✕</button>
        </div>

        {/* 入力フィールド */}
        <div className="px-6 py-4 grid grid-cols-2 gap-3">
          {EDIT_FIELDS.map(({ key, label, unit }) => (
            <div key={key} className={key === "notes" ? "col-span-2" : ""}>
              <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
              {key === "notes" ? (
                <input
                  type="text"
                  value={editState.notes}
                  onChange={(e) => onChange("notes", e.target.value)}
                  className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                />
              ) : (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={editState[key] as string}
                    onChange={(e) => onChange(key, e.target.value as never)}
                    className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm text-right focus:outline-none focus:ring-2 focus:ring-blue-400"
                  />
                  {unit && <span className="text-xs text-gray-500 whitespace-nowrap">{unit}</span>}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* 控除免除チェックボックス */}
        <div className="px-6 pb-3">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={editState.deduction_exempt}
              onChange={(e) => onChange("deduction_exempt", e.target.checked)}
              className="w-4 h-4 accent-orange-500"
            />
            <span className="text-sm font-medium text-orange-700">控除免除（病気療養・育休・産休等）</span>
          </label>
          {editState.deduction_exempt && (
            <p className="text-xs text-orange-500 mt-1 ml-6">欠勤・遅早による減額をスキップします</p>
          )}
        </div>

        {/* 精勤手当手動上書き */}
        <div className="px-6 pb-2">
          <label className="block text-xs font-medium text-gray-600 mb-1">
            精勤手当（手動上書き）
            <span className="ml-2 text-gray-400 font-normal">空欄で自動計算に戻る</span>
          </label>
          <div className="flex items-center gap-1">
            <input
              type="text"
              inputMode="numeric"
              value={editState.bonus_override}
              onChange={(e) => onChange("bonus_override", e.target.value)}
              placeholder={`自動: ${calcBonus(editState.bonus_eligible, parseNum(editState.paid_leave_days), parseNum(editState.absent_days), parseNum(editState.late_early_hours)).toLocaleString()}`}
              className="w-full border border-blue-300 rounded px-2 py-1.5 text-sm text-right focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
            <span className="text-xs text-gray-500 whitespace-nowrap">円</span>
          </div>
        </div>

        {/* 計算結果プレビュー */}
        <div className="mx-6 mb-4 rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 grid grid-cols-2 gap-y-2 text-sm">
          <span className="text-gray-500">精勤手当</span>
          <span className="text-right font-medium text-blue-700">{liveBonus.toLocaleString()}円</span>
          <span className="text-gray-500">基本額</span>
          <span className="text-right font-medium text-gray-700">{liveBase.toLocaleString()}円</span>
          <span className="text-gray-500">役職手当</span>
          <span className="text-right font-medium text-gray-700">
            {(editState._employee_position_allowance ?? 0).toLocaleString()}円
          </span>
          <span className="text-gray-500 font-medium">支給額</span>
          <span className="text-right font-bold text-green-700">{livePayment.toLocaleString()}円</span>
        </div>

        {/* フッター */}
        <div className="px-6 py-4 border-t flex justify-end gap-3 sticky bottom-0 bg-white">
          <button onClick={onClose} className="px-4 py-2 border border-gray-300 rounded text-sm text-gray-600 hover:bg-gray-50">
            キャンセル
          </button>
          <button onClick={onSave} disabled={saving}
            className="px-6 py-2 bg-blue-600 text-white rounded text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
            {saving ? "保存中..." : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- main ----------
type Props = { initialPeriods: AttendancePeriodRow[] };

export default function AttendanceMain({ initialPeriods }: Props) {
  const [periods] = useState<AttendancePeriodRow[]>(initialPeriods);
  const [activePeriodId, setActivePeriodId] = useState<string | null>(() => {
    if (initialPeriods.length === 0) return null;
    const sorted = [...initialPeriods].sort((a, b) => periodSortKey(b.name) - periodSortKey(a.name));
    return sorted[0].id;
  });
  const [records, setRecords] = useState<AttendanceRecordRow[]>([]);
  const [loadedPeriodId, setLoadedPeriodId] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newYear, setNewYear] = useState(new Date().getFullYear());
  const [newSeason, setNewSeason] = useState<"夏期" | "冬期">("夏期");
  const [createError, setCreateError] = useState("");
  const [isPending, startTransition] = useTransition();

  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<{ text: string; error: boolean } | null>(null);

  const [editingRow, setEditingRow] = useState<AttendanceRecordRow | null>(null);
  const [editState, setEditState] = useState<EditState | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deletingAll, setDeletingAll] = useState(false);

  const [showAddEmployee, setShowAddEmployee] = useState(false);
  const [addEmpNo, setAddEmpNo] = useState("");
  const [addEmpMsg, setAddEmpMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [addingEmp, setAddingEmp] = useState(false);

  useEffect(() => {
    if (activePeriodId && loadedPeriodId !== activePeriodId) {
      getAttendanceRecords(activePeriodId).then((rows) => {
        setRecords(rows);
        setLoadedPeriodId(activePeriodId);
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function selectTab(id: string) {
    setActivePeriodId(id);
    setEditingRow(null);
    setEditState(null);
    if (loadedPeriodId !== id) {
      const rows = await getAttendanceRecords(id);
      setRecords(rows);
      setLoadedPeriodId(id);
    }
  }

  async function handleCreatePeriod() {
    const name = `${newYear}年度${newSeason}`;
    setCreateError("");
    startTransition(async () => {
      const res = await createAttendancePeriod(name);
      if (!res.ok) { setCreateError(res.error ?? "エラーが発生しました"); return; }
      window.location.reload();
    });
  }

  function startEdit(row: AttendanceRecordRow) {
    setEditState({
      work_days:            fmt(row.work_days),
      paid_leave_days:      fmt(row.paid_leave_days),
      absent_days:          fmt(row.absent_days),
      late_early_hours:     fmt(row.late_early_hours),
      overtime_hours:       fmt(row.overtime_hours),
      night_overtime_hours: fmt(row.night_overtime_hours),
      holiday_hours:        fmt(row.holiday_hours),
      legal_holiday_hours:  fmt(row.legal_holiday_hours),
      bonus_eligible:       row.bonus_eligible,
      bonus_override:       row.bonus_override != null ? String(row.bonus_override) : "",
      deduction_exempt:     row.deduction_exempt,
      notes:                row.notes ?? "",
      _employee_bonus:             row.employee_bonus,
      _employee_position_allowance: row.employee_position_allowance,
    });
    setEditingRow(row);
    setImportMsg(null);
  }

  function handleChange<K extends keyof EditState>(key: K, value: EditState[K]) {
    setEditState((s) => s ? { ...s, [key]: value } : s);
  }

  function cancelEdit() {
    setEditingRow(null);
    setEditState(null);
  }

  async function handleAddEmployee() {
    if (!activePeriodId || !addEmpNo.trim()) return;
    setAddEmpMsg(null);
    setAddingEmp(true);
    try {
      const res = await addAttendanceRecordManually(activePeriodId, addEmpNo.trim());
      if (!res.ok) {
        setAddEmpMsg({ text: res.error ?? "エラーが発生しました", error: true });
        return;
      }
      setAddEmpMsg({ text: `${res.name}（${addEmpNo.trim()}）を追加しました`, error: false });
      setAddEmpNo("");
      const newRecords = await getAttendanceRecords(activePeriodId);
      setRecords(newRecords);
      setLoadedPeriodId(activePeriodId);
    } finally {
      setAddingEmp(false);
    }
  }

  async function handleDeleteAll() {
    if (!activePeriodId || !activePeriod) return;
    if (!confirm(`「${activePeriod.name}」のデータを全件削除しますか？\nこの操作は元に戻せません。`)) return;
    setDeletingAll(true);
    try {
      await deleteAllAttendanceRecords(activePeriodId);
      setRecords([]);
    } finally {
      setDeletingAll(false);
    }
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`「${name}」の行を削除しますか？`)) return;
    setDeletingId(id);
    try {
      await deleteAttendanceRecord(id);
      setRecords((prev) => prev.filter((r) => r.id !== id));
    } finally {
      setDeletingId(null);
    }
  }

  async function saveEdit() {
    if (!editState || !editingRow) return;
    setSaving(true);
    try {
      await updateAttendanceRecord(editingRow.id, {
        work_days:            editState.work_days,
        paid_leave_days:      editState.paid_leave_days,
        absent_days:          editState.absent_days,
        late_early_hours:     editState.late_early_hours,
        overtime_hours:       editState.overtime_hours,
        night_overtime_hours: editState.night_overtime_hours,
        holiday_hours:        editState.holiday_hours,
        legal_holiday_hours:  editState.legal_holiday_hours,
        bonus_eligible:       editState.bonus_eligible,
        bonus_override:       editState.bonus_override,
        deduction_exempt:     editState.deduction_exempt,
        notes:                editState.notes,
      });
      if (activePeriodId) {
        const updated = await getAttendanceRecords(activePeriodId);
        setRecords(updated);
        setLoadedPeriodId(activePeriodId);
      }
      setEditingRow(null);
      setEditState(null);
    } finally {
      setSaving(false);
    }
  }

  function handleDownloadTemplate() {
    downloadCsv("精勤手当_支給額_テンプレート.csv", [CSV_HEADERS]);
  }

  function handleDownloadCsv() {
    if (!records.length) return;
    const activeName = periods.find((p) => p.id === activePeriodId)?.name ?? "data";
    const rows: string[][] = [
      [...CSV_HEADERS, "精勤手当", "基本額", "役職手当", "支給額", "備考"],
      ...records.map((r) => {
        const liveBonus = r.bonus_override != null ? r.bonus_override : calcBonus(r.bonus_eligible, r.paid_leave_days, r.absent_days, r.late_early_hours);
        const liveBase = (r.employee_bonus ?? 0) + liveBonus;
        const p = calcPayment(r.bonus_eligible && r.bonus_override == null, liveBase || null, r.employee_position_allowance, r.absent_days, r.late_early_hours) ?? 0;
        return [
          r.employee_number, r.name,
          fmt(r.work_days), fmt(r.paid_leave_days), fmt(r.absent_days),
          fmt(r.late_early_hours), fmt(r.overtime_hours), fmt(r.night_overtime_hours),
          fmt(r.holiday_hours), fmt(r.legal_holiday_hours),
          String(liveBonus),
          String(r.employee_bonus ?? 0),
          r.employee_position_allowance != null ? String(r.employee_position_allowance) : "",
          String(p),
          r.notes ?? "",
        ];
      }),
    ];
    downloadCsv(`精勤手当_${activeName}.csv`, rows);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activePeriodId) return;
    setImportMsg(null);
    setImporting(true);
    try {
      const parsed = await parseCsvFile(file);
      if (parsed.length < 2) { setImportMsg({ text: "データ行がありません", error: true }); return; }
      const header = parsed[0];
      const idx = (label: string) => header.findIndex((h) => h.trim() === label);
      const col = {
        empNo: idx("社員番号"), name: idx("氏名"),
        work: idx("出勤日数"), paid: idx("有休日数"), absent: idx("欠勤日数"),
        late: idx("遅早時間"), ot: idx("普通残業時間"), nightOt: idx("深夜残業時間"),
        holiday: idx("休日出勤時間"), legalHoliday: idx("法定休出時間"),
      };
      if (col.empNo === -1) { setImportMsg({ text: "「社員番号」列が見つかりません", error: true }); return; }
      const dataRows: ImportAttendanceRow[] = parsed.slice(1).map((r) => ({
        employee_number:      r[col.empNo] ?? "",
        name:                 col.name >= 0 ? (r[col.name] ?? "") : "",
        work_days:            col.work >= 0 ? (r[col.work] ?? "") : "",
        paid_leave_days:      col.paid >= 0 ? (r[col.paid] ?? "") : "",
        absent_days:          col.absent >= 0 ? (r[col.absent] ?? "") : "",
        late_early_hours:     col.late >= 0 ? (r[col.late] ?? "") : "",
        overtime_hours:       col.ot >= 0 ? (r[col.ot] ?? "") : "",
        night_overtime_hours: col.nightOt >= 0 ? (r[col.nightOt] ?? "") : "",
        holiday_hours:        col.holiday >= 0 ? (r[col.holiday] ?? "") : "",
        legal_holiday_hours:  col.legalHoliday >= 0 ? (r[col.legalHoliday] ?? "") : "",
      }));
      const result = await importAttendanceRecords(activePeriodId, dataRows);
      setImportMsg({
        text: `${result.imported}件取込完了${result.errors.length > 0 ? `（エラー${result.errors.length}件）` : ""}`,
        error: result.errors.length > 0,
      });
      const newRecords = await getAttendanceRecords(activePeriodId);
      setRecords(newRecords);
      setLoadedPeriodId(activePeriodId);
    } catch (err) {
      setImportMsg({ text: String(err), error: true });
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const activePeriod = periods.find((p) => p.id === activePeriodId);
  const displayRecords = activePeriodId === loadedPeriodId ? records : [];

  const [sortState, setSortState] = useState<{ col: string; dir: "asc" | "desc" } | null>(null);
  const [filters, setFilters] = useState<Record<string, FilterValue>>({});

  const NUMERIC_COLS = new Set(["work_days", "paid_leave_days", "absent_days", "late_early_hours",
    "overtime_hours", "night_overtime_hours", "holiday_hours", "legal_holiday_hours", "_liveBonus"]);

  function toggleSort(col: string) {
    setSortState((prev) =>
      prev?.col !== col ? { col, dir: "asc" }
      : prev.dir === "asc" ? { col, dir: "desc" }
      : null
    );
  }

  const handleFilter = useCallback((col: string, val: string) => {
    setFilters((f) => ({ ...f, [col]: val }));
  }, []);

  const handleNumericFilter = useCallback((col: string, field: keyof NumericFilter, val: string) => {
    setFilters((f) => {
      const prev = f[col];
      const base: NumericFilter = (prev && isNumericFilter(prev)) ? prev : { min: "", max: "", eq: "", ne: "" };
      return { ...f, [col]: { ...base, [field]: val } };
    });
  }, []);

  const displayed = useMemo(() => {
    let result = [...displayRecords];
    for (const [col, fv] of Object.entries(filters)) {
      if (col === "deduction_exempt") {
        if (fv === "true") result = result.filter((r) => r.deduction_exempt === true);
        else if (fv === "false") result = result.filter((r) => r.deduction_exempt === false);
      } else if (NUMERIC_COLS.has(col)) {
        if (!isNumericFilterActive(fv)) continue;
        const nf = isNumericFilter(fv) ? fv : { min: "", max: "", eq: "", ne: "" };
        result = result.filter((r) => {
          const val = col === "_liveBonus"
            ? (r.bonus_override != null ? Number(r.bonus_override) : calcBonus(r.bonus_eligible, r.paid_leave_days, r.absent_days, r.late_early_hours))
            : Number((r as Record<string, unknown>)[col] ?? 0);
          if (nf.min !== "" && !isNaN(parseFloat(nf.min)) && val < parseFloat(nf.min)) return false;
          if (nf.max !== "" && !isNaN(parseFloat(nf.max)) && val > parseFloat(nf.max)) return false;
          if (nf.eq !== "" && !isNaN(parseFloat(nf.eq)) && val !== parseFloat(nf.eq)) return false;
          if (nf.ne !== "" && !isNaN(parseFloat(nf.ne)) && val === parseFloat(nf.ne)) return false;
          return true;
        });
      } else {
        if (!fv) continue;
        const lower = String(fv).toLowerCase();
        result = result.filter((r) => String((r as Record<string, unknown>)[col] ?? "").toLowerCase().includes(lower));
      }
    }
    if (sortState) {
      result.sort((a, b) => {
        const av = (a as Record<string, unknown>)[sortState.col] ?? "";
        const bv = (b as Record<string, unknown>)[sortState.col] ?? "";
        if (typeof av === "number" && typeof bv === "number") return sortState.dir === "asc" ? av - bv : bv - av;
        return sortState.dir === "asc" ? String(av).localeCompare(String(bv), "ja") : String(bv).localeCompare(String(av), "ja");
      });
    }
    return result;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayRecords, filters, sortState]);

  return (
    <div>
      {/* タブ行 */}
      <div className="flex items-center gap-2 border-b border-gray-200 mb-6 flex-wrap">
        {[...periods].sort((a, b) => {
          const ka = periodSortKey(a.name), kb = periodSortKey(b.name);
          return ka !== 0 || kb !== 0 ? ka - kb : a.name.localeCompare(b.name, "ja");
        }).map((p) => (
          <button key={p.id} onClick={() => selectTab(p.id)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              activePeriodId === p.id ? "border-blue-600 text-blue-600" : "border-transparent text-gray-600 hover:text-gray-900"
            }`}>
            {p.name}
          </button>
        ))}
        {!showCreate ? (
          <button onClick={() => setShowCreate(true)} className="px-3 py-1.5 text-sm text-blue-600 hover:text-blue-800 border border-blue-300 rounded ml-2">
            ＋ 期間を追加
          </button>
        ) : (
          <div className="flex items-center gap-2 ml-2">
            <select value={newYear} onChange={(e) => setNewYear(Number(e.target.value))} className="border rounded px-2 py-1 text-sm">
              {Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - 1 + i).map((y) => (
                <option key={y} value={y}>{y}年度</option>
              ))}
            </select>
            <select value={newSeason} onChange={(e) => setNewSeason(e.target.value as "夏期" | "冬期")} className="border rounded px-2 py-1 text-sm">
              <option value="夏期">夏期</option>
              <option value="冬期">冬期</option>
            </select>
            <button onClick={handleCreatePeriod} disabled={isPending} className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50">作成</button>
            <button onClick={() => { setShowCreate(false); setCreateError(""); }} className="px-3 py-1 text-sm text-gray-600 hover:text-gray-900">キャンセル</button>
            {createError && <span className="text-red-600 text-sm">{createError}</span>}
          </div>
        )}
      </div>

      {!activePeriod && <p className="text-gray-500 text-sm">期間を追加してください。</p>}

      {activePeriod && (
        <div className="flex items-center gap-3 mb-4 flex-wrap">
          <span className="text-sm font-medium text-gray-700">{activePeriod.name}</span>
          <div className="ml-auto flex items-center gap-2 flex-wrap">
            <button onClick={handleDownloadTemplate} className="px-3 py-1.5 text-sm border rounded text-gray-700 hover:bg-gray-50">CSVテンプレート</button>
            <label className={`px-3 py-1.5 text-sm border rounded cursor-pointer text-gray-700 hover:bg-gray-50 ${importing ? "opacity-50" : ""}`}>
              {importing ? "取込中..." : "CSV取込"}
              <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleFileChange} disabled={importing} />
            </label>
            <button onClick={() => { setShowAddEmployee((v) => !v); setAddEmpMsg(null); setAddEmpNo(""); }}
              className="px-3 py-1.5 text-sm border border-blue-300 rounded text-blue-600 hover:bg-blue-50">
              ＋ 社員追加
            </button>
            {displayRecords.length > 0 && (
              <button onClick={handleDownloadCsv} className="px-3 py-1.5 text-sm border rounded text-gray-700 hover:bg-gray-50">CSVダウンロード</button>
            )}
            {displayRecords.length > 0 && (
              <button onClick={handleDeleteAll} disabled={deletingAll}
                className="px-3 py-1.5 text-sm border border-red-300 rounded text-red-600 hover:bg-red-50 disabled:opacity-50">
                {deletingAll ? "削除中..." : "全件削除"}
              </button>
            )}
          </div>
        </div>
      )}

      {activePeriod && showAddEmployee && (
        <div className="mb-4 p-3 border border-blue-200 rounded bg-blue-50 flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-blue-700">社員番号を入力して追加</span>
          <input
            type="text"
            value={addEmpNo}
            onChange={(e) => setAddEmpNo(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleAddEmployee(); }}
            placeholder="例: 051001"
            className="border rounded px-2 py-1 text-sm w-32"
          />
          <button onClick={handleAddEmployee} disabled={addingEmp || !addEmpNo.trim()}
            className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50">
            {addingEmp ? "追加中..." : "追加"}
          </button>
          <button onClick={() => { setShowAddEmployee(false); setAddEmpMsg(null); setAddEmpNo(""); }}
            className="px-3 py-1 text-sm text-gray-600 hover:text-gray-900">キャンセル</button>
          {addEmpMsg && (
            <span className={`text-sm ${addEmpMsg.error ? "text-red-600" : "text-green-700"}`}>{addEmpMsg.text}</span>
          )}
        </div>
      )}

      {importMsg && (
        <div className={`mb-4 px-4 py-2 rounded text-sm ${importMsg.error ? "bg-red-50 text-red-700 border border-red-200" : "bg-green-50 text-green-700 border border-green-200"}`}>
          {importMsg.text}
        </div>
      )}

      {activePeriod && (
        <>
          {displayRecords.length === 0 ? (
            <p className="text-sm text-gray-500">データがありません。CSVで取り込んでください。</p>
          ) : (
            <div className="overflow-x-auto rounded border border-gray-200 min-h-[260px]">
              <table className="min-w-max w-full text-sm border-collapse">
                <thead className="bg-gray-50 sticky top-0 z-20">
                  <tr>
                    {/* 固定列: 社員番号 */}
                    <th className="px-3 py-2 font-medium text-gray-700 whitespace-nowrap border-r border-gray-200 sticky left-0 z-20 bg-gray-50 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]">
                      <ColFilter label="社員番号" colKey="employee_number" sortState={sortState} filters={filters} onToggleSort={toggleSort} onFilter={handleFilter} onNumericFilter={handleNumericFilter} align="left" />
                    </th>
                    {/* 固定列: 氏名 */}
                    <th className="px-3 py-2 font-medium text-gray-700 whitespace-nowrap border-r border-gray-200 sticky left-[88px] z-20 bg-gray-50 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]">
                      <ColFilter label="氏名" colKey="name" sortState={sortState} filters={filters} onToggleSort={toggleSort} onFilter={handleFilter} onNumericFilter={handleNumericFilter} align="left" />
                    </th>
                    {([
                      { key: "work_days",            label: "出勤日数",     align: "right", numeric: true },
                      { key: "paid_leave_days",      label: "有休日数",     align: "right", numeric: true },
                      { key: "absent_days",          label: "欠勤日数",     align: "right", numeric: true },
                      { key: "late_early_hours",     label: "遅早時間",     align: "right", numeric: true },
                      { key: "overtime_hours",       label: "普通残業時間", align: "right", numeric: true },
                      { key: "night_overtime_hours", label: "深夜残業時間", align: "right", numeric: true },
                      { key: "holiday_hours",        label: "休日出勤時間", align: "right", numeric: true },
                      { key: "legal_holiday_hours",  label: "法定休出時間", align: "right", numeric: true },
                      { key: "notes",                label: "備考",         align: "left",  numeric: false },
                    ] as { key: string; label: string; align: "left" | "right"; numeric: boolean }[]).map(({ key, label, align, numeric }) => (
                      <th key={key} className="px-3 py-2 font-medium text-gray-700 whitespace-nowrap border-r border-gray-200 bg-gray-50">
                        <ColFilter label={label} colKey={key} sortState={sortState} filters={filters} isNumeric={numeric} onToggleSort={toggleSort} onFilter={handleFilter} onNumericFilter={handleNumericFilter} align={align} />
                      </th>
                    ))}
                    <th className="px-3 py-2 font-medium text-orange-700 whitespace-nowrap border-r border-gray-200 bg-orange-50 text-center">
                      <ColFilter label="控除免除" colKey="deduction_exempt" isBoolean sortState={sortState} filters={filters} onToggleSort={toggleSort} onFilter={handleFilter} onNumericFilter={handleNumericFilter} align="left" />
                    </th>
                    <th className="px-3 py-2 text-right font-medium text-blue-700 whitespace-nowrap border-r border-gray-200 bg-slate-100">
                      <ColFilter label="精勤手当" colKey="_liveBonus" sortState={sortState} filters={filters} isNumeric onToggleSort={toggleSort} onFilter={handleFilter} onNumericFilter={handleNumericFilter} align="right" />
                    </th>
                    <th className="px-3 py-2 text-right font-medium text-gray-700 whitespace-nowrap border-r border-gray-200 bg-slate-100">基本額</th>
                    <th className="px-3 py-2 text-right font-medium text-gray-700 whitespace-nowrap border-r border-gray-200 bg-slate-100">役職手当</th>
                    <th className="px-3 py-2 text-right font-medium text-green-700 whitespace-nowrap border-r border-gray-200 bg-slate-100">支給額</th>
                    <th className="px-3 py-2 font-medium text-gray-700 whitespace-nowrap bg-gray-50">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {displayed.map((r) => {
                    const liveBonus = r.bonus_override != null ? r.bonus_override : calcBonus(r.bonus_eligible, r.paid_leave_days, r.absent_days, r.late_early_hours);
                    const liveBase  = (r.employee_bonus ?? 0) + liveBonus;
                    const applyDeduction = r.bonus_eligible && r.bonus_override == null && !r.deduction_exempt;
                    const livePayment = calcPayment(applyDeduction, liveBase || null, r.employee_position_allowance, applyDeduction ? r.absent_days : null, applyDeduction ? r.late_early_hours : null) ?? 0;

                    return (
                      <tr key={r.id} className="hover:bg-blue-50 group">
                        {/* 固定列: 社員番号 */}
                        <td className="px-3 py-1.5 border-r border-gray-100 whitespace-nowrap sticky left-0 bg-white group-hover:bg-blue-50 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]">{r.employee_number}</td>
                        {/* 固定列: 氏名 */}
                        <td className="px-3 py-1.5 border-r border-gray-100 whitespace-nowrap sticky left-[88px] bg-white group-hover:bg-blue-50 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]">{r.name}</td>
                        <td className="px-3 py-1.5 border-r border-gray-100 text-right whitespace-nowrap">{fmt(r.work_days)}</td>
                        <td className="px-3 py-1.5 border-r border-gray-100 text-right whitespace-nowrap">{fmt(r.paid_leave_days)}</td>
                        <td className="px-3 py-1.5 border-r border-gray-100 text-right whitespace-nowrap">{fmt(r.absent_days)}</td>
                        <td className="px-3 py-1.5 border-r border-gray-100 text-right whitespace-nowrap">{fmt(r.late_early_hours)}</td>
                        <td className="px-3 py-1.5 border-r border-gray-100 text-right whitespace-nowrap">{fmt(r.overtime_hours)}</td>
                        <td className="px-3 py-1.5 border-r border-gray-100 text-right whitespace-nowrap">{fmt(r.night_overtime_hours)}</td>
                        <td className="px-3 py-1.5 border-r border-gray-100 text-right whitespace-nowrap">{fmt(r.holiday_hours)}</td>
                        <td className="px-3 py-1.5 border-r border-gray-100 text-right whitespace-nowrap">{fmt(r.legal_holiday_hours)}</td>
                        <td className="px-3 py-1.5 border-r border-gray-100 whitespace-nowrap text-gray-600">{r.notes ?? ""}</td>
                        <td className="px-3 py-1.5 border-r border-gray-100 text-center whitespace-nowrap bg-orange-50">
                          {r.deduction_exempt && (
                            <span className="inline-block text-xs bg-orange-100 text-orange-700 border border-orange-300 rounded px-1.5 py-0.5 font-medium">免除</span>
                          )}
                        </td>
                        <td className="px-3 py-1.5 border-r border-gray-100 text-right whitespace-nowrap font-medium text-blue-700 bg-slate-50">
                          {liveBonus.toLocaleString()}円
                        </td>
                        <td className="px-3 py-1.5 border-r border-gray-100 text-right whitespace-nowrap text-gray-700 bg-slate-50">
                          {(r.employee_bonus ?? 0).toLocaleString()}円
                        </td>
                        <td className="px-3 py-1.5 border-r border-gray-100 text-right whitespace-nowrap text-gray-700 bg-slate-50">
                          {(r.employee_position_allowance ?? 0).toLocaleString()}円
                        </td>
                        <td className="px-3 py-1.5 border-r border-gray-100 text-right whitespace-nowrap font-medium text-green-700 bg-slate-50">
                          {livePayment.toLocaleString()}円
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          <div className="flex gap-1">
                            <button onClick={() => startEdit(r)}
                              className="px-2 py-0.5 text-xs border rounded text-gray-600 hover:bg-gray-100">
                              編集
                            </button>
                            <button
                              onClick={() => handleDelete(r.id, r.name || r.employee_number)}
                              disabled={deletingId === r.id}
                              className="px-2 py-0.5 text-xs border border-red-200 rounded text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              {deletingId === r.id ? "削除中" : "削除"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* 編集モーダル */}
      {editingRow && editState && (
        <EditModal
          row={editingRow}
          editState={editState}
          saving={saving}
          onClose={cancelEdit}
          onSave={saveEdit}
          onChange={handleChange}
        />
      )}
    </div>
  );
}
