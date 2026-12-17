"use client";

import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  useReactTable, getCoreRowModel, getSortedRowModel, getFilteredRowModel,
  getFacetedRowModel, getFacetedUniqueValues,
  flexRender, type ColumnDef, type SortingState, type ColumnFiltersState,
  type FilterFn,
} from "@tanstack/react-table";
import { upsertEmployeeRecord, importEmployeeRecordsCsv, createFiscalYearRecords, type EmployeeRecordData } from "@/server/employee-record";
import { downloadCsv, parseCsvFile } from "@/lib/csv-utils";
import { FacetedFilter, NONE_SELECTED, BLANK_VALUE } from "@/components/faceted-filter";

// col[0]=社員番号 col[1]=課２ col[2..11]=基本情報 col[12]=対象年度 col[13..]=給与・評価
function makeLedgerCsvHeaders(_fy: number): string[] {
  return [
    "社員番号",
    "課２",
    "雇用形態", "入社年月日", "生年月日", "性別", "最終学歴", "銀行", "実習生期",
    "技能実習生１号開始日", "技能実習生３号開始日", "特定技能開始日",
    "対象年度",
    "前年度年収", "基本給", "役職手当(昇給用)", "役職手当(賞与用)", "昇給額",
    "夏期賞与", "夏部長評価", "夏社長評価",
    "冬期賞与", "冬部長評価", "冬社長評価", "備考",
  ];
}

const PRESIDENT_EVAL_OPTIONS = ["A+", "A", "B+", "B", "C"];

const multiSelectFilter: FilterFn<Row> = (row, columnId, filterValue: string[]) => {
  if (!filterValue || filterValue.length === 0) return true;
  if (filterValue[0] === NONE_SELECTED) return false;
  const val = String(row.getValue(columnId) ?? "").trim();
  if (val === "") return filterValue.includes(BLANK_VALUE);
  return filterValue.includes(val);
};
multiSelectFilter.autoRemove = (val: string[]) => !val || val.length === 0;

// 「〇〇以上・〇〇以下」範囲フィルター（filterValue: [min: string, max: string]）
const rangeFilter: FilterFn<Row> = (row, columnId, filterValue: [string, string]) => {
  const [minStr, maxStr] = filterValue ?? ["", ""];
  const min = minStr !== "" ? Number(minStr) : null;
  const max = maxStr !== "" ? Number(maxStr) : null;
  if (min == null && max == null) return true;
  const rawStr = String(row.getValue(columnId) ?? "");
  if (rawStr === "") return false;
  // カンマ・「年」「歳」を除去して数値化
  const val = Number(rawStr.replace(/,/g, "").replace(/[年歳]/g, ""));
  if (isNaN(val)) return false;
  if (min != null && val < min) return false;
  if (max != null && val > max) return false;
  return true;
};
rangeFilter.autoRemove = (val: [string, string]) => !val || (val[0] === "" && val[1] === "");

// ---------- types ----------
type User = {
  id: string;
  employee_number: string | null;
  name: string;
  role: string;
  employee_type: string | null;
  resign_date: Date | string | null;
  department: { name: string } | null;
  section: { name: string } | null;
  managed_section2: { name: string } | null;
  group: { name: string } | null;
};
type EmpRecord = {
  id?: string;
  hire_date?: Date | string | null;
  birth_date?: Date | string | null;
  [key: string]: unknown;
};
type PrevYear = {
  summer_director_eval: string | null;
  summer_president_eval: string | null;
  summer_bonus: number | null;
  winter_director_eval: string | null;
  winter_president_eval: string | null;
  winter_bonus: number | null;
} | null;
type Row = { user: User; record: EmpRecord | null; prevYear: PrevYear };

// ---------- helpers ----------
function fmt(n: number | null | undefined) {
  return n == null ? "" : n.toLocaleString();
}
function fmtNum(n: number | null | undefined) {
  return n == null ? "" : String(n);
}
function fmtDate(d: Date | string | null | undefined) {
  if (!d) return "";
  const dt = typeof d === "string" ? new Date(d) : d;
  return dt.toLocaleDateString("ja-JP", { year: "numeric", month: "2-digit", day: "2-digit" });
}
function calcAge(birth: Date | string | null | undefined, ref: Date) {
  if (!birth) return "";
  const b = typeof birth === "string" ? new Date(birth) : birth;
  let age = ref.getFullYear() - b.getFullYear();
  if (ref.getMonth() < b.getMonth() || (ref.getMonth() === b.getMonth() && ref.getDate() < b.getDate())) age--;
  return String(age);
}
function calcYears(hire: Date | string | null | undefined, ref: Date) {
  if (!hire) return "";
  const h = typeof hire === "string" ? new Date(hire) : hire;
  let y = ref.getFullYear() - h.getFullYear();
  if (ref.getMonth() < h.getMonth() || (ref.getMonth() === h.getMonth() && ref.getDate() < h.getDate())) y--;
  return y >= 0 ? `${y}年` : "";
}
function rec(row: Row, key: string) {
  return ((row.record ?? {}) as Record<string, unknown>)[key];
}

// ---------- column meta type ----------
declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> {
    stickyLeft?: number;
    noFilter?: boolean;
    group?: string;
    filterVariant?: "range";
  }
}

// ---------- RangeFilter ----------
function RangeFilter({ column, title }: { column: import("@tanstack/react-table").Column<Row>; title: string }) {
  const [open, setOpen] = useState(false);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const filter = (column.getFilterValue() as [string, string]) ?? ["", ""];
  const sortDir = column.getIsSorted();
  const isFiltered = filter[0] !== "" || filter[1] !== "";

  const handleOutsideClick = useCallback((e: MouseEvent) => {
    if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
  }, []);

  useEffect(() => {
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [handleOutsideClick]);

  function handleOpen(e: React.MouseEvent) {
    e.stopPropagation();
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const popupWidth = 176; // w-44
      const left = rect.left + popupWidth > window.innerWidth
        ? Math.max(0, rect.right - popupWidth)
        : rect.left;
      setDropdownPos({ top: rect.bottom + 4, left });
    }
    setOpen((v) => !v);
  }

  return (
    <div ref={ref} className="relative inline-block w-full">
      <div className={`flex items-center gap-0.5 text-xs font-medium px-1 py-0.5 rounded w-full ${isFiltered ? "text-blue-700 bg-blue-50" : "text-gray-600"}`}>
        <button onClick={() => column.toggleSorting(sortDir === "asc")} className="flex items-center gap-1 hover:text-blue-700 flex-1 min-w-0">
          <span className="truncate">{title}</span>
          <span className="text-gray-400 shrink-0">{sortDir === "asc" ? "▲" : sortDir === "desc" ? "▼" : "⇅"}</span>
        </button>
        <button
          ref={triggerRef}
          onClick={handleOpen}
          className={`shrink-0 hover:text-blue-700 ${isFiltered ? "text-blue-600" : "text-gray-400"}`}
          title="範囲フィルター"
        >
          {isFiltered ? "▼" : "▽"}
        </button>
      </div>
      {open && (
        <div
          className="bg-white border border-gray-200 rounded-lg shadow-lg p-3 w-44"
          style={{ position: "fixed", top: dropdownPos.top, left: dropdownPos.left, zIndex: 9999 }}
        >
          <p className="text-xs text-gray-500 mb-2 font-medium">範囲フィルター</p>
          <div className="flex items-center gap-1 mb-2">
            <input
              type="number"
              value={filter[0]}
              onChange={(e) => column.setFilterValue([e.target.value, filter[1]])}
              placeholder="以上"
              className="w-16 border border-gray-300 rounded px-1.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400"
            />
            <span className="text-xs text-gray-400">〜</span>
            <input
              type="number"
              value={filter[1]}
              onChange={(e) => column.setFilterValue([filter[0], e.target.value])}
              placeholder="以下"
              className="w-16 border border-gray-300 rounded px-1.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400"
            />
          </div>
          <div className="flex gap-1.5 pt-1 border-t border-gray-100">
            {isFiltered && (
              <button onClick={() => column.setFilterValue(["", ""])} className="flex-1 py-1 text-xs text-blue-600 hover:underline">
                クリア
              </button>
            )}
            <button onClick={() => setOpen(false)} className="flex-1 py-1 text-xs font-medium border border-gray-300 text-gray-600 rounded hover:bg-gray-50">
              閉じる
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- MoneyInput ----------
function MoneyInput({ value, onChange }: { value: number | null | undefined; onChange: (v: number | null) => void }) {
  const [focused, setFocused] = useState(false);
  const [inputVal, setInputVal] = useState(value != null ? String(value) : "");

  // 外部 value が変わったとき（初期化など）に同期
  useEffect(() => {
    if (!focused) setInputVal(value != null ? String(value) : "");
  }, [value, focused]);

  function handleFocus() {
    setFocused(true);
    setInputVal(value != null ? String(value) : "");
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value.replace(/[^0-9]/g, "");
    setInputVal(raw);
    onChange(raw === "" ? null : Number(raw));
  }

  function handleBlur() {
    setFocused(false);
  }

  const display = focused
    ? inputVal
    : value != null
    ? "¥" + value.toLocaleString("ja-JP")
    : "";

  return (
    <div className="relative">
      <input
        type="text"
        inputMode="numeric"
        value={display}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        className="w-full border border-gray-300 rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-2 focus:ring-blue-400"
        placeholder="¥0"
      />
    </div>
  );
}

// ---------- EditModal ----------
const MONEY_KEYS = new Set([
  "prev_annual_income",
  "curr_base_salary","curr_position_allowance","curr_bonus_position_allowance","curr_salary_increase",
  "curr_summer_bonus","curr_winter_bonus",
]);
const PRESIDENT_EVAL_KEYS = new Set([
  "curr_summer_president_eval","curr_winter_president_eval",
]);
const DIRECTOR_EVAL_KEYS = new Set([
  "curr_summer_director_eval","curr_winter_director_eval",
]);
const DATE_KEYS = new Set(["hire_date","birth_date","tech_intern_1_date","tech_intern_3_date","specified_skilled_date"]);
const NOTES_KEYS = new Set(["prev_notes","curr_notes"]);

function toFormData(record: EmpRecord | null): EmployeeRecordData {
  if (!record) return {};
  const r = record as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(r)) {
    if (key === "id") continue;
    if (DATE_KEYS.has(key)) {
      const v = r[key];
      result[key] = v ? new Date(v as string).toISOString().slice(0, 10) : null;
    } else {
      result[key] = r[key] ?? null;
    }
  }
  return result as EmployeeRecordData;
}

function makeEditFields(fy: number) {
  return [
    {
      section: "個人情報",
      fields: [
        { key: "job_title",        label: "役職",       span: 1 },
        { key: "employment_type",  label: "雇用形態",   span: 1 },
        { key: "hire_date",        label: "入社年月日", span: 1 },
        { key: "birth_date",       label: "生年月日",   span: 1 },
        { key: "gender",           label: "性別",       span: 1 },
        { key: "education",        label: "最終学歴",   span: 1 },
        { key: "bank",             label: "銀行",       span: 1 },
        { key: "training_period",       label: "実習生期",       span: 1 },
        { key: "tech_intern_1_date",    label: "技能実習生１号", span: 1 },
        { key: "tech_intern_3_date",    label: "技能実習生３号", span: 1 },
        { key: "specified_skilled_date",label: "特定技能",       span: 1 },
      ],
    },
    {
      section: `${fy}年度`,
      fields: [
        { key: "prev_annual_income",         label: "前年度年収",     span: 1 },
        { key: "curr_base_salary",           label: "基本給",         span: 1 },
        { key: "curr_position_allowance",          label: "役職手当(昇給用)",   span: 1 },
        { key: "curr_bonus_position_allowance",    label: "役職手当(賞与用)",   span: 1 },
        { key: "curr_salary_increase",             label: "昇給額",             span: 1 },
        { key: "curr_summer_director_eval",  label: "夏期・部長評価", span: 1 },
        { key: "curr_summer_president_eval", label: "夏期・社長評価", span: 1 },
        { key: "curr_summer_bonus",          label: "夏期賞与額",     span: 1 },
        { key: "__spacer_s__",               label: "",               span: 1 },
        { key: "curr_winter_director_eval",  label: "冬期・部長評価", span: 1 },
        { key: "curr_winter_president_eval", label: "冬期・社長評価", span: 1 },
        { key: "curr_winter_bonus",          label: "冬期賞与額",     span: 1 },
        { key: "__spacer_w__",               label: "",               span: 1 },
        { key: "curr_notes",                 label: "備考",           span: 2 },
      ],
    },
  ];
}

function EditModal({ row, fiscalYear, onClose, onSaved }: { row: Row; fiscalYear: number; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<EmployeeRecordData>(toFormData(row.record));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const initialUpdatedAt = (row.record as Record<string, unknown> | null)?.updated_at as string | undefined;

  function setField(key: string, value: string | number | null) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave() {
    setSaving(true); setError("");
    try {
      const res = await upsertEmployeeRecord(row.user.id, fiscalYear, form, initialUpdatedAt);
      setSaving(false);
      if (res.ok) onSaved();
      else if ("conflict" in res && res.conflict) setError("他のユーザーが更新しました。画面を再読み込みして再入力してください。");
      else setError("保存に失敗しました");
    } catch (e) {
      setSaving(false);
      setError("保存に失敗しました: " + (e instanceof Error ? e.message : String(e)));
    }
  }

  function renderField(key: string) {
    const value = (form as Record<string, unknown>)[key];
    if (DIRECTOR_EVAL_KEYS.has(key)) {
      return (
        <input type="text" inputMode="numeric" value={value == null ? "" : String(value)}
          onChange={(e) => setField(key, e.target.value === "" ? null : e.target.value)}
          className="w-full border border-gray-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
      );
    }
    if (PRESIDENT_EVAL_KEYS.has(key)) {
      return (
        <select value={(value as string) ?? ""} onChange={(e) => setField(key, e.target.value || null)}
          className="w-full border border-gray-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
          <option value="">—</option>
          {PRESIDENT_EVAL_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    }
    if (MONEY_KEYS.has(key)) {
      return (
        <MoneyInput
          value={value as number | null | undefined}
          onChange={(v) => setField(key, v)}
        />
      );
    }
    if (DATE_KEYS.has(key)) {
      return (
        <input type="date" value={(value as string) ?? ""} onChange={(e) => setField(key, e.target.value || null)}
          className="w-full border border-gray-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
      );
    }
    if (key === "employment_type") {
      return (
        <select value={(value as string) ?? ""} onChange={(e) => setField(key, e.target.value || null)}
          className="w-full border border-gray-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
          <option value="">—</option>
          {["日給月給", "月給", "月給/賞与支給なし", "日給", "時給", "実習生"].map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    }
    if (NOTES_KEYS.has(key)) {
      return (
        <textarea value={(value as string) ?? ""} onChange={(e) => setField(key, e.target.value || null)}
          rows={3} className="w-full border border-gray-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none" />
      );
    }
    return (
      <input type="text" value={(value as string) ?? ""} onChange={(e) => setField(key, e.target.value || null)}
        className="w-full border border-gray-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
    );
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b sticky top-0 bg-white">
          <div>
            <p className="font-bold text-lg text-gray-800">{row.user.name}</p>
            <p className="text-xs text-gray-500 mt-1">
              {[row.user.employee_number, row.user.department?.name, row.user.section?.name].filter(Boolean).join("／")}
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl font-bold">✕</button>
        </div>
        <div className="px-6 py-4 space-y-6">
          {makeEditFields(fiscalYear).map((sec) => {
            const isKakihara = ["柿原工業", "柿原技研"].includes(row.user.employee_type ?? "");
            const INTERN_KEYS = new Set(["training_period", "tech_intern_1_date", "tech_intern_3_date", "specified_skilled_date"]);
            return (
              <div key={sec.section}>
                <h3 className="text-sm font-bold text-gray-700 mb-3 pb-1 border-b">{sec.section}</h3>
                <div className="grid grid-cols-2 gap-3">
                  {sec.section === "個人情報" && row.user.managed_section2 && (
                    <>
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">担当課２（兼務評価）</label>
                      <p className="px-2 py-1 text-sm text-gray-700 bg-gray-50 border border-gray-200 rounded">
                        {row.user.managed_section2.name}
                      </p>
                      <p className="text-xs text-gray-400 mt-0.5">変更はユーザー管理画面から</p>
                    </div>
                    <div />
                    </>
                  )}
                  {sec.fields.map(({ key, label, span }) => {
                    if (key.startsWith("__spacer")) return <div key={key} />;
                    if (isKakihara && INTERN_KEYS.has(key)) return null;
                    return (
                      <div key={key} className={span === 2 ? "col-span-2" : ""}>
                        <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
                        {renderField(key)}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        {error && <p className="px-6 text-red-500 text-sm">{error}</p>}
        <div className="px-6 py-4 border-t flex justify-end gap-3 sticky bottom-0 bg-white">
          <button onClick={onClose} className="px-4 py-2 border border-gray-300 rounded text-sm text-gray-600 hover:bg-gray-50">キャンセル</button>
          <button onClick={handleSave} disabled={saving}
            className="px-6 py-2 bg-blue-600 text-white rounded text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
            {saving ? "保存中..." : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- column definitions ----------
// グループ境界列のキーセット（右境界線を強調）
const GROUP_LAST_KEYS = new Set(["job_title", "specified_skilled_years", "curr_notes", "group"]);

function makeColumns(refDate: Date): ColumnDef<Row>[] {
  function faceted(id: string, label: string, accessorFn: (r: Row) => string, opts?: { stickyLeft?: number; noFilter?: boolean }): ColumnDef<Row> {
    return {
      id, accessorFn,
      header: label,
      filterFn: multiSelectFilter,
      meta: { stickyLeft: opts?.stickyLeft, noFilter: opts?.noFilter },
    };
  }
  function numeric(id: string, label: string, accessorFn: (r: Row) => string): ColumnDef<Row> {
    return {
      id, accessorFn,
      header: label,
      filterFn: rangeFilter,
      meta: { filterVariant: "range" },
    };
  }
  return [
    // 基本情報（sticky）
    faceted("employee_number", "社員番号", (r) => r.user.employee_number ?? "", { stickyLeft: 0 }),
    faceted("name",            "氏名",     (r) => r.user.name,                  { stickyLeft: 96 }),
    faceted("department",      "部署",     (r) => r.user.department?.name ?? "", { stickyLeft: 176 }),
    faceted("section",         "課",       (r) => r.user.section?.name ?? "",    { stickyLeft: 256 }),
    faceted("managed_section2", "課２",     (r) => r.user.managed_section2?.name ?? "",                  { stickyLeft: 336 }),
    faceted("group",            "グループ", (r) => r.user.group?.name ?? "",                               { stickyLeft: 416 }),
    faceted("job_title",       "役職",     (r) => (rec(r, "job_title") as string) ?? "", { stickyLeft: 496 }),
    // 基本情報（非sticky）
    faceted("employee_type",   "社員種別", (r) => r.user.employee_type ?? ""),
    faceted("employment_type", "雇用形態", (r) => (rec(r, "employment_type") as string) ?? ""),
    {
      id: "resigned",
      accessorFn: (r: Row) => r.user.resign_date ? "退職済み" : "在職中",
      header: "在職状況",
      filterFn: multiSelectFilter,
      meta: {},
      cell: ({ row }: { row: { original: Row } }) =>
        row.original.user.resign_date ? (
          <span className="inline-block px-1.5 py-0.5 text-xs bg-red-100 text-red-700 rounded font-medium">退職済み</span>
        ) : null,
    },
    faceted("hire_date",       "入社年月日", (r) => fmtDate(rec(r, "hire_date") as string | null)),
    numeric("years",           "勤続年数",  (r) => calcYears(rec(r, "hire_date") as string | null, refDate)),
    faceted("birth_date",      "生年月日",  (r) => fmtDate(rec(r, "birth_date") as string | null)),
    numeric("age",             "年齢",      (r) => calcAge(rec(r, "birth_date") as string | null, refDate)),
    faceted("gender",           "性別",      (r) => (rec(r, "gender") as string) ?? ""),
    faceted("education",        "最終学歴",  (r) => (rec(r, "education") as string) ?? ""),
    faceted("bank",             "銀行",      (r) => (rec(r, "bank") as string) ?? ""),
    faceted("training_period",       "実習生期",        (r) => (rec(r, "training_period") as string) ?? ""),
    faceted("tech_intern_1_date",    "技能実習生１号",  (r) => fmtDate(rec(r, "tech_intern_1_date") as string | null)),
    numeric("tech_intern_1_years",   "（１号）年数",   (r) => calcYears(rec(r, "tech_intern_1_date") as string | null, refDate)),
    faceted("tech_intern_3_date",    "技能実習生３号",  (r) => fmtDate(rec(r, "tech_intern_3_date") as string | null)),
    numeric("tech_intern_3_years",   "（３号）年数",   (r) => calcYears(rec(r, "tech_intern_3_date") as string | null, refDate)),
    faceted("specified_skilled_date","特定技能",        (r) => fmtDate(rec(r, "specified_skilled_date") as string | null)),
    numeric("specified_skilled_years","（特定）年数",  (r) => calcYears(rec(r, "specified_skilled_date") as string | null, refDate)),
    // 前年参照（読み取り専用）
    numeric("prev_summer_director_eval", "前年夏部長評価", (r) => r.prevYear?.summer_director_eval ?? ""),
    faceted("prev_summer_president_eval","前年夏社長評価", (r) => r.prevYear?.summer_president_eval ?? ""),
    numeric("prev_summer_bonus",         "前年夏賞与額",   (r) => r.prevYear?.summer_bonus != null ? fmt(r.prevYear.summer_bonus) : ""),
    numeric("prev_winter_director_eval", "前年冬部長評価", (r) => r.prevYear?.winter_director_eval ?? ""),
    faceted("prev_winter_president_eval","前年冬社長評価", (r) => r.prevYear?.winter_president_eval ?? ""),
    numeric("prev_winter_bonus",         "前年冬賞与額",   (r) => r.prevYear?.winter_bonus != null ? fmt(r.prevYear.winter_bonus) : ""),
    // 今年度
    numeric("prev_annual_income",      "前年度年収", (r) => fmt(rec(r, "prev_annual_income") as number)),
    numeric("curr_base_salary",        "基本給",   (r) => fmt(rec(r, "curr_base_salary") as number)),
    numeric("curr_position_allowance",       "役職手当(昇給用)", (r) => fmt(rec(r, "curr_position_allowance") as number)),
    numeric("curr_bonus_position_allowance", "役職手当(賞与用)", (r) => fmt(rec(r, "curr_bonus_position_allowance") as number)),
    numeric("curr_salary_increase",          "昇給額",          (r) => fmt(rec(r, "curr_salary_increase") as number)),
    numeric("curr_summer_director_eval", "夏部長評価", (r) => (rec(r, "curr_summer_director_eval") as string) ?? ""),
    faceted("curr_summer_president_eval","夏社長評価", (r) => (rec(r, "curr_summer_president_eval") as string) ?? ""),
    numeric("curr_summer_bonus",         "夏期賞与額", (r) => fmt(rec(r, "curr_summer_bonus") as number)),
    numeric("curr_summer_bonus_add",     "夏期精勤手当", (r) => { const v = rec(r, "curr_summer_bonus_add"); return v != null ? fmt(v as number) : ""; }),
    numeric("curr_summer_payment",       "夏期支給額", (r) => { const v = rec(r, "curr_summer_payment"); return v != null ? fmt(v as number) : ""; }),
    numeric("curr_winter_director_eval", "冬部長評価", (r) => (rec(r, "curr_winter_director_eval") as string) ?? ""),
    faceted("curr_winter_president_eval","冬社長評価", (r) => (rec(r, "curr_winter_president_eval") as string) ?? ""),
    numeric("curr_winter_bonus",         "冬期賞与額", (r) => fmt(rec(r, "curr_winter_bonus") as number)),
    numeric("curr_winter_bonus_add",     "冬期精勤手当", (r) => { const v = rec(r, "curr_winter_bonus_add"); return v != null ? fmt(v as number) : ""; }),
    numeric("curr_winter_payment",       "冬期支給額", (r) => { const v = rec(r, "curr_winter_payment"); return v != null ? fmt(v as number) : ""; }),
    faceted("curr_notes", "備考", (r) => (rec(r, "curr_notes") as string) ?? ""),
  ];
}

// グループヘッダー定義（列数は COLUMNS に合わせる）
function makeColGroupSpans(fy: number, showInternCols: boolean) {
  return [
    { label: "基本情報",     count: 16 },
    ...(showInternCols ? [{ label: "実習生情報", count: 7 }] : []),
    { label: `${fy - 1}年度参照`, count: 6 },
    { label: `${fy}年度`, count: 16 },
  ];
}

// 列幅マップ（sticky列はpx、それ以外はtailwind）
const COL_WIDTH: Record<string, string> = {
  employee_number: "w-24", name: "w-20", department: "w-20", section: "w-20", managed_section2: "w-20", job_title: "w-24",
  group: "w-20",
  employee_type: "w-24", employment_type: "w-24",
  hire_date: "w-28", years: "w-20", birth_date: "w-28", age: "w-14", gender: "w-14", education: "w-28", bank: "w-32", training_period: "w-24",
  prev_annual_income: "w-28", curr_base_salary: "w-24", curr_position_allowance: "w-24", curr_bonus_position_allowance: "w-24", curr_salary_increase: "w-20",
  curr_summer_bonus_add: "w-28", curr_summer_bonus: "w-24", curr_summer_payment: "w-24", curr_summer_director_eval: "w-24", curr_summer_president_eval: "w-24",
  curr_winter_bonus_add: "w-28", curr_winter_bonus: "w-24", curr_winter_payment: "w-24", curr_winter_director_eval: "w-24", curr_winter_president_eval: "w-24",
  curr_notes: "w-36",
};

const TOTAL_COL_KEYS = new Set([
  "prev_annual_income",
  "curr_base_salary", "curr_position_allowance", "curr_bonus_position_allowance", "curr_salary_increase",
  "curr_summer_bonus", "curr_summer_bonus_add", "curr_summer_payment",
  "curr_winter_bonus", "curr_winter_bonus_add", "curr_winter_payment",
]);

const LS_REF_DATE_KEY = "ledger_ref_date";
const SS_SORTING_KEY = "ledger_sorting";
const SS_FILTERS_KEY = "ledger_filters";

function ssGet<T>(key: string, fallback: T): T {
  try { const v = sessionStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function ssSet(key: string, value: unknown) {
  try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

// ---------- main component ----------
export default function EmployeeLedgerTable({
  initialRows,
  availableYears,
  selectedYear,
  isAdmin = false,
}: {
  initialRows: Row[];
  availableYears: number[];
  selectedYear: number;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const rows = initialRows;
  const [editRow, setEditRow] = useState<Row | null>(null);

  useEffect(() => {
    const saved = sessionStorage.getItem("ledger-scroll-y");
    if (saved) {
      sessionStorage.removeItem("ledger-scroll-y");
      window.scrollTo({ top: parseInt(saved), behavior: "instant" });
    }
  }, []);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ imported: number; errors: { line: number; message: string }[] } | null>(null);
  const [creatingYear, setCreatingYear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fiscalYear = selectedYear;

  // 基準日（勤続年数・年齢の計算基準）
  const [refDateStr, setRefDateStr] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem(LS_REF_DATE_KEY) ?? todayStr();
    }
    return todayStr();
  });
  const refDate = useMemo(() => new Date(refDateStr), [refDateStr]);

  function handleRefDateChange(v: string) {
    setRefDateStr(v);
    localStorage.setItem(LS_REF_DATE_KEY, v);
  }
  function handleRefDateReset() {
    const today = todayStr();
    setRefDateStr(today);
    localStorage.setItem(LS_REF_DATE_KEY, today);
  }

  // 固定スクロールバー用 ref
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const mirrorScrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const syncingRef = useRef(false);

  // テーブルコンテナの位置を fixed バーに反映
  useEffect(() => {
    const tableEl = tableScrollRef.current;
    const mirror = mirrorScrollRef.current;
    const inner = innerRef.current;
    if (!tableEl || !mirror || !inner) return;

    function syncPosition() {
      const rect = tableEl!.getBoundingClientRect();
      mirror!.style.left = `${rect.left}px`;
      mirror!.style.width = `${rect.width}px`;
      inner!.style.width = `${tableEl!.scrollWidth}px`;
    }
    syncPosition();

    function onTableScroll() {
      if (syncingRef.current) return;
      syncingRef.current = true;
      mirror!.scrollLeft = tableEl!.scrollLeft;
      syncingRef.current = false;
    }
    function onMirrorScroll() {
      if (syncingRef.current) return;
      syncingRef.current = true;
      tableEl!.scrollLeft = mirror!.scrollLeft;
      syncingRef.current = false;
    }

    tableEl.addEventListener("scroll", onTableScroll);
    mirror.addEventListener("scroll", onMirrorScroll);
    window.addEventListener("resize", syncPosition);
    return () => {
      tableEl.removeEventListener("scroll", onTableScroll);
      mirror.removeEventListener("scroll", onMirrorScroll);
      window.removeEventListener("resize", syncPosition);
    };
  }, []);

  const [sorting, setSorting] = useState<SortingState>([{ id: "employee_number", desc: false }]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);

  // マウント後に sessionStorage から復元（SSRとのhydration不一致を避けるためuseEffect内で実行）
  useEffect(() => {
    const savedSorting = ssGet<SortingState | null>(SS_SORTING_KEY, null);
    const savedFilters = ssGet<ColumnFiltersState | null>(SS_FILTERS_KEY, null);
    if (savedSorting) setSorting(savedSorting);
    if (savedFilters) setColumnFilters(savedFilters);
  }, []);

  // ソート・フィルタ変更時に sessionStorage へ保存
  function handleSortingChange(updater: React.SetStateAction<SortingState>) {
    setSorting((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      ssSet(SS_SORTING_KEY, next);
      return next;
    });
  }
  function handleColumnFiltersChange(updater: React.SetStateAction<ColumnFiltersState>) {
    setColumnFilters((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      ssSet(SS_FILTERS_KEY, next);
      return next;
    });
  }

  const columns = useMemo(() => makeColumns(refDate), [refDate]);

  // refDate が変わったときに TanStack Table の行モデルキャッシュを破棄するため
  // data の参照を refDateStr に連動させる
  const tableData = useMemo(() => rows.map(r => ({ ...r })), [rows, refDateStr]); // eslint-disable-line react-hooks/exhaustive-deps

  const KAKIHARA_TYPES = new Set(["柿原工業", "柿原技研"]);
  const INTERN_COL_KEYS = ["training_period", "tech_intern_1_date", "tech_intern_1_years", "tech_intern_3_date", "tech_intern_3_years", "specified_skilled_date", "specified_skilled_years"];

  const table = useReactTable({
    data: tableData,
    columns,
    filterFns: { multiSelectFilter, rangeFilter },
    state: { sorting, columnFilters },
    onSortingChange: handleSortingChange,
    onColumnFiltersChange: handleColumnFiltersChange,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
  });

  const visibleRows = table.getRowModel().rows;

  // フィルタ後の行に実習生以外（柿原工業/技研）しかいない場合は実習生情報列を非表示
  const showInternCols = visibleRows.length === 0 || visibleRows.some(
    (r) => !KAKIHARA_TYPES.has(r.original.user.employee_type ?? "")
  );
  const internColSet = new Set(INTERN_COL_KEYS);
  const colGroupSpans = makeColGroupSpans(fiscalYear, showInternCols);

  // 集計（表示中の行のみ）
  const totals = useMemo(() => {
    const result: Record<string, number> = {};
    for (const key of TOTAL_COL_KEYS) {
      result[key] = visibleRows.reduce((sum, r) => {
        const v = (r.original.record as Record<string, unknown> | null)?.[key];
        return sum + (v != null ? Number(v) : 0);
      }, 0);
    }
    return result;
  }, [visibleRows]);

  async function handleSaved() {
    setEditRow(null);
    sessionStorage.setItem("ledger-scroll-y", String(window.scrollY));
    window.location.reload();
  }

  function handleDownloadTemplate() {
    const headers = makeLedgerCsvHeaders(fiscalYear);
    // 社員番号 + 基本情報10列 + 対象年度 + 給与・評価10列
    // col[12]=対象年度 はデフォルトで fiscalYear を埋める
    const dataRows = rows.map((row) => {
      const cols = Array(headers.length).fill("") as string[];
      cols[0] = row.user.employee_number ?? "";
      cols[1] = row.user.managed_section2?.name ?? "";
      cols[12] = String(fiscalYear); // 対象年度
      return cols;
    });
    downloadCsv("社員台帳テンプレート.csv", [headers, ...dataRows]);
  }

  function handleExport() {
    const headers = [
      "社員番号", "氏名", "部署", "課", "担当課２", "グループ", "役職", "社員種別", "雇用形態", "在職状況",
      "入社年月日", "勤続年数", "生年月日", "年齢", "性別", "最終学歴", "銀行", "実習生期",
      "技能実習生１号開始日", "技能実習生１号年数",
      "技能実習生３号開始日", "技能実習生３号年数",
      "特定技能開始日", "特定技能年数",
      "前年夏部長評価", "前年夏社長評価", "前年夏賞与額",
      "前年冬部長評価", "前年冬社長評価", "前年冬賞与額",
      "前年度年収", "基本給", "役職手当(昇給用)", "役職手当(賞与用)", "昇給額",
      "夏部長評価", "夏社長評価", "夏期賞与額", "夏期精勤手当", "夏期支給額",
      "冬部長評価", "冬社長評価", "冬期賞与額", "冬期精勤手当", "冬期支給額",
      "備考",
    ];
    const dataRows = visibleRows.map((row) => {
      const r = row.original;
      return [
        r.user.employee_number ?? "",
        r.user.name,
        r.user.department?.name ?? "",
        r.user.section?.name ?? "",
        r.user.managed_section2?.name ?? "",
        r.user.group?.name ?? "",
        (rec(r, "job_title") as string) ?? "",
        r.user.employee_type ?? "",
        (rec(r, "employment_type") as string) ?? "",
        r.user.resign_date ? "退職済み" : "在職中",
        fmtDate(rec(r, "hire_date") as string | null),
        calcYears(rec(r, "hire_date") as string | null, refDate),
        fmtDate(rec(r, "birth_date") as string | null),
        calcAge(rec(r, "birth_date") as string | null, refDate),
        (rec(r, "gender") as string) ?? "",
        (rec(r, "education") as string) ?? "",
        (rec(r, "bank") as string) ?? "",
        (rec(r, "training_period") as string) ?? "",
        fmtDate(rec(r, "tech_intern_1_date") as string | null),
        calcYears(rec(r, "tech_intern_1_date") as string | null, refDate),
        fmtDate(rec(r, "tech_intern_3_date") as string | null),
        calcYears(rec(r, "tech_intern_3_date") as string | null, refDate),
        fmtDate(rec(r, "specified_skilled_date") as string | null),
        calcYears(rec(r, "specified_skilled_date") as string | null, refDate),
        (r.prevYear?.summer_director_eval) ?? "",
        (r.prevYear?.summer_president_eval) ?? "",
        r.prevYear?.summer_bonus != null ? fmt(r.prevYear.summer_bonus) : "",
        (r.prevYear?.winter_director_eval) ?? "",
        (r.prevYear?.winter_president_eval) ?? "",
        r.prevYear?.winter_bonus != null ? fmt(r.prevYear.winter_bonus) : "",
        fmtNum(rec(r, "prev_annual_income") as number),
        fmtNum(rec(r, "curr_base_salary") as number),
        fmtNum(rec(r, "curr_position_allowance") as number),
        fmtNum(rec(r, "curr_bonus_position_allowance") as number),
        fmtNum(rec(r, "curr_salary_increase") as number),
        (rec(r, "curr_summer_director_eval") as string) ?? "",
        (rec(r, "curr_summer_president_eval") as string) ?? "",
        fmtNum(rec(r, "curr_summer_bonus") as number),
        rec(r, "curr_summer_bonus_add") != null ? fmt(rec(r, "curr_summer_bonus_add") as number) : "",
        rec(r, "curr_summer_payment") != null ? fmt(rec(r, "curr_summer_payment") as number) : "",
        (rec(r, "curr_winter_director_eval") as string) ?? "",
        (rec(r, "curr_winter_president_eval") as string) ?? "",
        fmtNum(rec(r, "curr_winter_bonus") as number),
        rec(r, "curr_winter_bonus_add") != null ? fmt(rec(r, "curr_winter_bonus_add") as number) : "",
        rec(r, "curr_winter_payment") != null ? fmt(rec(r, "curr_winter_payment") as number) : "",
        (rec(r, "curr_notes") as string) ?? "",
      ];
    });
    downloadCsv(`社員台帳_${fiscalYear}年度.csv`, [headers, ...dataRows]);
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true); setImportResult(null);
    try {
      const allRows = await parseCsvFile(file);
      if (allRows.length < 2) { setImportResult({ imported: 0, errors: [{ line: 1, message: "データ行がありません" }] }); return; }
      const result = await importEmployeeRecordsCsv(allRows);
      setImportResult(result);
      if (result.imported > 0) router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setImportResult({ imported: 0, errors: [{ line: 0, message: `ファイルの読み込みに失敗しました: ${msg}` }] });
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div>
      {/* 年度タブ */}
      {availableYears.length > 0 && (
        <div className="flex gap-1 mb-4 border-b border-gray-200 items-end flex-wrap">
          {[...availableYears].sort((a, b) => a - b).map((y) => (
            <button
              key={y}
              onClick={() => router.push(`?year=${y}`)}
              className={`px-4 py-2 text-sm font-medium rounded-t border-t border-l border-r -mb-px transition-colors ${
                y === fiscalYear
                  ? "bg-white border-gray-200 text-blue-700 border-b-white"
                  : "bg-gray-50 border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
            >
              {y}年度
            </button>
          ))}
          {isAdmin && (
            <button
              onClick={async () => {
                const nextYear = availableYears.length > 0 ? Math.max(...availableYears) + 1 : new Date().getFullYear();
                if (!confirm(`${nextYear}年度のタブを作成しますか？\n在籍中の社員の基本情報を前年度からコピーして新規レコードを作成します。`)) return;
                setCreatingYear(true);
                try {
                  const result = await createFiscalYearRecords(nextYear);
                  alert(`${nextYear}年度を作成しました（${result.created}名作成、${result.skipped}名スキップ）`);
                  router.push(`?year=${nextYear}`);
                  router.refresh();
                } catch {
                  alert("作成に失敗しました");
                } finally {
                  setCreatingYear(false);
                }
              }}
              disabled={creatingYear}
              className="ml-2 mb-px px-3 py-1.5 text-xs font-medium border border-dashed border-blue-400 text-blue-600 rounded hover:bg-blue-50 disabled:opacity-50"
            >
              {creatingYear ? "作成中..." : `＋ ${availableYears.length > 0 ? Math.max(...availableYears) + 1 : new Date().getFullYear()}年度を作成`}
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="flex items-center gap-1.5 text-sm text-gray-700">
          <span className="font-medium whitespace-nowrap">勤続年数・年齢の基準日</span>
          <input
            type="date"
            value={refDateStr}
            onChange={(e) => handleRefDateChange(e.target.value)}
            className="border border-gray-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
          {refDateStr !== todayStr() && (
            <button onClick={handleRefDateReset}
              className="text-xs text-blue-600 underline hover:text-blue-800 whitespace-nowrap">
              今日に戻す
            </button>
          )}
        </div>
        {table.getState().columnFilters.length > 0 && (
          <button
            onClick={() => table.resetColumnFilters()}
            className="px-3 py-1.5 text-sm border border-orange-300 rounded bg-orange-50 hover:bg-orange-100 text-orange-700 font-medium whitespace-nowrap"
          >
            フィルター全解除
          </button>
        )}
        <div className="flex gap-2 ml-auto">
          <button onClick={handleExport}
            className="px-3 py-1.5 text-sm border border-gray-300 rounded hover:bg-gray-50 text-gray-700 font-medium">
            CSVエクスポート
          </button>
          <button onClick={handleDownloadTemplate}
            className="px-3 py-1.5 text-sm border border-gray-300 rounded hover:bg-gray-50 text-gray-700 font-medium">
            テンプレートDL
          </button>
          <label className={`px-3 py-1.5 text-sm rounded font-medium cursor-pointer ${importing ? "bg-gray-100 text-gray-400" : "bg-teal-600 hover:bg-teal-700 text-white"}`}>
            {importing ? "取込中..." : "CSVインポート"}
            <input ref={fileInputRef} type="file" accept=".csv" className="hidden" onChange={handleImport} disabled={importing} />
          </label>
        </div>
      </div>

      {importResult && (
        <div className={`mb-3 p-3 rounded text-sm ${importResult.errors.length === 0 ? "bg-green-50 text-green-700 border border-green-200" : "bg-yellow-50 border border-yellow-200"}`}>
          <p className="font-medium">{importResult.imported} 件を取り込みました</p>
          {importResult.errors.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-yellow-800">
              {importResult.errors.map((e, i) => <li key={i}>{e.line > 0 ? `${e.line}行目: ` : ""}{e.message}</li>)}
            </ul>
          )}
          <button onClick={() => setImportResult(null)} className="mt-1 text-xs text-gray-500 underline">閉じる</button>
        </div>
      )}

      {/* 固定スクロールバー（画面最下部に fixed 表示） */}
      <div
        ref={mirrorScrollRef}
        className="fixed bottom-0 overflow-x-auto z-50 bg-white border-t border-gray-300 shadow-[0_-2px_6px_rgba(0,0,0,0.08)]"
        style={{ height: 16, left: 0, width: 0 }}
      >
        <div ref={innerRef} style={{ height: 1, width: 0 }} />
      </div>

      {/* fixed バー分の底部スペーサー */}
      <div style={{ paddingBottom: 16 }} />

      <div ref={tableScrollRef} className="overflow-x-auto overflow-y-auto rounded-lg border bg-white [&::-webkit-scrollbar]:hidden" style={{ scrollbarWidth: "none", maxHeight: "calc(100vh - 220px)" }}>
        <table className="text-xs w-max">
          <thead className="bg-gray-50 border-b">
            {/* グループヘッダー */}
            <tr>
              {colGroupSpans.map((g) => (
                <th key={g.label} colSpan={g.count}
                  className="sticky top-0 z-30 px-3 py-1 text-center font-bold text-gray-700 border border-gray-200 bg-gray-50">
                  {g.label}
                </th>
              ))}
              <th className="sticky top-0 z-30 px-2 py-1 border border-gray-200 bg-gray-50" />
            </tr>
            {/* 列ヘッダー */}
            <tr>
              {table.getFlatHeaders().filter((h) => showInternCols || !internColSet.has(h.column.id)).map((header) => {
                const meta = header.column.columnDef.meta;
                const isSticky = meta?.stickyLeft !== undefined;
                const id = header.column.id;
                const isGroupLast = GROUP_LAST_KEYS.has(id);
                return (
                  <th
                    key={header.id}
                    className={`py-1 text-left whitespace-nowrap font-medium text-gray-600 border-gray-100
                      ${COL_WIDTH[id] ?? "w-24"}
                      ${isGroupLast ? "border-r-2 border-r-gray-300" : "border-r"}
                      ${isSticky ? "sticky z-40 bg-gray-50 shadow-[1px_0_0_#e5e7eb]" : "sticky z-20 bg-gray-50"}`}
                    style={isSticky ? { top: 26, left: meta!.stickyLeft } : { top: 26 }}
                  >
                    {header.column.columnDef.meta?.filterVariant === "range"
                      ? <RangeFilter column={header.column} title={String(header.column.columnDef.header)} />
                      : <FacetedFilter column={header.column} title={String(header.column.columnDef.header)} />
                    }
                  </th>
                );
              })}
              <th className="sticky z-20 bg-gray-50 px-2 py-1.5 text-center font-medium text-gray-600 w-16 border-r" style={{ top: 26 }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.id} className="border-b group hover:bg-blue-50 transition-colors">
                {row.getVisibleCells().filter((c) => showInternCols || !internColSet.has(c.column.id)).map((cell) => {
                  const meta = cell.column.columnDef.meta;
                  const isSticky = meta?.stickyLeft !== undefined;
                  const id = cell.column.id;
                  const isGroupLast = GROUP_LAST_KEYS.has(id);
                  return (
                    <td
                      key={cell.id}
                      className={`px-2 py-1.5 whitespace-nowrap text-gray-700
                        ${isGroupLast ? "border-r-2 border-r-gray-300" : "border-r border-gray-200"}
                        ${isSticky ? "sticky z-10 bg-white group-hover:bg-blue-50 shadow-[1px_0_0_#f3f4f6]" : ""}`}
                      style={isSticky ? { left: meta!.stickyLeft } : undefined}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  );
                })}
                <td className="px-2 py-1.5 text-center border-r border-gray-200">
                  <button onClick={() => setEditRow(row.original)}
                    className="px-2 py-0.5 text-xs bg-blue-100 text-blue-700 rounded hover:bg-blue-200 font-medium">
                    編集
                  </button>
                </td>
              </tr>
            ))}
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={columns.length + 1} className="text-center py-10 text-gray-400">
                  {rows.length === 0 ? "社員が登録されていません" : "絞り込み結果が0件です"}
                </td>
              </tr>
            )}
          </tbody>
          <tfoot className="bg-gray-50 border-t-2 border-gray-300">
            <tr>
              {table.getFlatHeaders().filter((h) => showInternCols || !internColSet.has(h.column.id)).map((header) => {
                const meta = header.column.columnDef.meta;
                const isSticky = meta?.stickyLeft !== undefined;
                const id = header.column.id;
                const isGroupLast = GROUP_LAST_KEYS.has(id);
                const total = TOTAL_COL_KEYS.has(id) ? totals[id] : null;
                return (
                  <td
                    key={header.id}
                    className={`px-2 py-1.5 whitespace-nowrap text-right font-bold text-gray-800
                      ${isGroupLast ? "border-r-2 border-r-gray-300" : "border-r border-gray-200"}
                      ${isSticky ? "sticky z-10 bg-gray-50 shadow-[1px_0_0_#e5e7eb]" : ""}`}
                    style={isSticky ? { left: meta!.stickyLeft } : undefined}
                  >
                    {id === "employee_number" ? (
                      <span className="text-xs text-gray-500 font-medium">合計</span>
                    ) : total != null ? (
                      <span>¥{total.toLocaleString("ja-JP")}</span>
                    ) : null}
                  </td>
                );
              })}
              <td className="border-r border-gray-200" />
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="text-xs text-gray-400 mt-2">{visibleRows.length} / {rows.length} 件</p>

      {editRow && (
        <EditModal row={editRow} fiscalYear={fiscalYear} onClose={() => setEditRow(null)} onSaved={handleSaved} />
      )}
    </div>
  );
}
