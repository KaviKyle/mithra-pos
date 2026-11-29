import { useState, useCallback } from "react";
import toast from "react-hot-toast";
import { z } from "zod";
import { Product } from "../types";
import { createProduct, getNextInternalBarcode, getProductByBarcode } from "../lib/supabase";

interface AddProductScreenProps {
  onBack: () => void;
}

type FieldName = "barcode" | "name" | "category" | "sellPrice" | "stockQty" | "reorderLevel";
type FormErrors = Partial<Record<FieldName, string>>;

const CATEGORY_OPTIONS: { value: Product["category"]; si: string; en: string }[] = [
  { value: "grocery", si: "සිල්ලර", en: "Grocery" },
  { value: "hardware", si: "හාඩ්වෙයාර්", en: "Hardware" },
  { value: "clothing", si: "ඇඳුම්", en: "Clothing" },
];

const formSchema = z.object({
  barcode: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d+$/.test(v), "බාර්කෝඩ් අංක වලින් පමණක් සෑදිය යුතුය"),
  name: z.string().trim().min(1, "භාණ්ඩයේ නම අවශ්‍යයි"),
  category: z.enum(["grocery", "hardware", "clothing"]),
  sellPrice: z
    .string()
    .trim()
    .min(1, "විකුණුම් මිල අවශ්‍යයි")
    .refine((v) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0;
    }, "නිවැරදි මිලක් ඇතුළත් කරන්න (0 ට වැඩි)"),
  stockQty: z
    .string()
    .trim()
    .refine((v) => {
      if (v === "") return true;
      const n = Number(v);
      return Number.isInteger(n) && n >= 0;
    }, "නිවැරදි සංඛ්‍යාවක් ඇතුළත් කරන්න (0 හෝ වැඩි)"),
  reorderLevel: z
    .string()
    .trim()
    .refine((v) => {
      if (v === "") return true;
      const n = Number(v);
      return Number.isInteger(n) && n >= 0;
    }, "නිවැරදි සංඛ්‍යාවක් ඇතුළත් කරන්න (0 හෝ වැඩි)"),
});

const EMPTY_FORM = {
  barcode: "",
  name: "",
  category: "grocery" as Product["category"],
  sellPrice: "",
  stockQty: "0",
  reorderLevel: "5",
};

/**
 * Add Product screen — 6 fields, barcode auto-generates in the
 * 9000000+ range if left empty. Esc → Stock screen (handled globally in App.tsx).
 */
export function AddProductScreen({ onBack }: AddProductScreenProps) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSaving, setIsSaving] = useState(false);

  const setField = useCallback(<K extends keyof typeof EMPTY_FORM>(field: K, value: (typeof EMPTY_FORM)[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    // Clear the field's error as dad types
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  }, []);

  const save = useCallback(
    async (goBack: boolean) => {
      if (isSaving) return;

      // 1) Validate form
      const result = formSchema.safeParse(form);
      if (!result.success) {
        const fieldErrors: FormErrors = {};
        for (const issue of result.error.issues) {
          const field = issue.path[0] as FieldName;
          if (!fieldErrors[field]) fieldErrors[field] = issue.message;
        }
        setErrors(fieldErrors);
        toast.error("රතු පාටින් පෙන්වා ඇති දෝෂ නිවැරදි කරන්න");
        return;
      }

      setIsSaving(true);
      try {
        // 2) Barcode: use scanned one, or auto-generate 9000000+
        let barcode = form.barcode.trim();
        if (barcode !== "") {
          const existing = await getProductByBarcode(barcode);
          if (existing) {
            setErrors((prev) => ({
              ...prev,
              barcode: `මෙම බාර්කෝඩ් එක දැනටමත් "${existing.name}" සඳහා භාවිතා වේ`,
            }));
            toast.error("බාර්කෝඩ් එක දැනටමත් භාවිතා වේ");
            setIsSaving(false);
            return;
          }
        } else {
          barcode = await getNextInternalBarcode();
        }

        // 3) Save
        const created = await createProduct({
          barcode,
          name: form.name.trim(),
          category: form.category,
          sellPrice: Number(form.sellPrice),
          stockQty: form.stockQty.trim() === "" ? 0 : Number(form.stockQty),
          reorderLevel: form.reorderLevel.trim() === "" ? 5 : Number(form.reorderLevel),
        });

        toast.success(
          `"${created.name}" සුරකින ලදී — බාර්කෝඩ්: ${created.barcode}`,
          { duration: 4000 }
        );

        if (goBack) {
          onBack();
        } else {
          // Save Only — reset for the next product
          setForm(EMPTY_FORM);
          setErrors({});
        }
      } catch (err) {
        console.error("Add product error:", err);
        toast.error("සුරැකීමේදී දෝෂයක්. නැවත උත්සාහ කරන්න.");
      } finally {
        setIsSaving(false);
      }
    },
    [form, isSaving, onBack]
  );

  const inputClass = (hasError: boolean) =>
    `w-full h-14 px-4 text-lg border-2 rounded-xl tabular
     focus:ring-2 focus:ring-black focus:ring-offset-2
     ${hasError ? "border-danger" : "border-gray-300 focus:border-black"}`;

  return (
    <div className="screen flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">අලුත් භාණ්ඩයක්</h1>
          <span className="si-label">Add Product</span>
        </div>
        <button onClick={onBack} className="btn-primary !min-h-12 !px-4">
          <span>ආපසු</span>
          <span className="si-label">Back (Esc)</span>
        </button>
      </div>

      <div className="card p-4 flex flex-col gap-4 max-w-2xl mx-auto w-full">
        {/* Barcode */}
        <div>
          <label className="block text-sm font-medium">බාර්කෝඩ්</label>
          <span className="si-label">Barcode — scan it, or leave empty to auto-generate (9000000+)</span>
          <input
            type="text"
            inputMode="numeric"
            value={form.barcode}
            onChange={(e) => setField("barcode", e.target.value)}
            placeholder="හිස්ව තබන්න = ස්වයංක්‍රීය"
            className={inputClass(!!errors.barcode)}
            autoFocus
          />
          {errors.barcode && <p className="text-danger text-sm mt-1">{errors.barcode}</p>}
        </div>

        {/* Name */}
        <div>
          <label className="block text-sm font-medium">භාණ්ඩයේ නම *</label>
          <span className="si-label">Product Name (required)</span>
          <input
            type="text"
            value={form.name}
            onChange={(e) => setField("name", e.target.value)}
            placeholder="උදා: සීනි 1kg"
            className={inputClass(!!errors.name)}
          />
          {errors.name && <p className="text-danger text-sm mt-1">{errors.name}</p>}
        </div>

        {/* Category */}
        <div>
          <label className="block text-sm font-medium">වර්ගය *</label>
          <span className="si-label">Category (required)</span>
          <div className="grid grid-cols-3 gap-2 mt-1">
            {CATEGORY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setField("category", opt.value)}
                className={`min-h-[56px] rounded-xl font-medium border-2 active:scale-[0.98] transition-transform duration-75
                  ${
                    form.category === opt.value
                      ? "bg-primary text-white border-primary"
                      : "bg-white text-gray-700 border-gray-300"
                  }`}
              >
                <span>{opt.si}</span>
                <span className={`si-label ${form.category === opt.value ? "!text-white/70" : ""}`}>{opt.en}</span>
              </button>
            ))}
          </div>
          {errors.category && <p className="text-danger text-sm mt-1">{errors.category}</p>}
        </div>

        {/* Sell Price */}
        <div>
          <label className="block text-sm font-medium">විකුණුම් මිල (Rs.) *</label>
          <span className="si-label">Sell Price (required)</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            value={form.sellPrice}
            onChange={(e) => setField("sellPrice", e.target.value)}
            placeholder="0"
            className={inputClass(!!errors.sellPrice)}
          />
          {errors.sellPrice && <p className="text-danger text-sm mt-1">{errors.sellPrice}</p>}
        </div>

        {/* Stock + Reorder side by side */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium">දැන් ඇති Stock</label>
            <span className="si-label">Current Stock (default 0)</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={form.stockQty}
              onChange={(e) => setField("stockQty", e.target.value)}
              className={inputClass(!!errors.stockQty)}
            />
            {errors.stockQty && <p className="text-danger text-sm mt-1">{errors.stockQty}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium">නැවත ඇණවුම් මට්ටම</label>
            <span className="si-label">Reorder Level (default 5)</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={form.reorderLevel}
              onChange={(e) => setField("reorderLevel", e.target.value)}
              className={inputClass(!!errors.reorderLevel)}
            />
            {errors.reorderLevel && <p className="text-danger text-sm mt-1">{errors.reorderLevel}</p>}
          </div>
        </div>
      </div>

      {/* Action buttons */}
      <div className="grid grid-cols-2 gap-3 max-w-2xl mx-auto w-full pt-2">
        <button
          onClick={() => save(false)}
          disabled={isSaving}
          className="btn-primary !h-16 !bg-gray-700 flex-col gap-0.5 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span className="text-lg font-bold">සුරකින්න</span>
          <span className="si-label !text-white/70">Save Only</span>
        </button>
        <button
          onClick={() => save(true)}
          disabled={isSaving}
          className="btn-success !h-16 flex-col gap-0.5 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span className="text-lg font-bold">{isSaving ? "සුරකිමින්..." : "සුරකී ආපසු"}</span>
          <span className="si-label !text-white/70">Save &amp; Go Back</span>
        </button>
      </div>
    </div>
  );
}
