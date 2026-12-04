import { useState } from "react";
import { PiEye, PiEyeSlash, PiLockSimple } from "react-icons/pi";

interface Props {
  id?: string;
  label?: string;
  autoComplete: "current-password" | "new-password";
  placeholder?: string;
  minLength?: number;
  maxLength?: number;
  /** Shows a strength meter under the field (sign-up). */
  meter?: boolean;
}

const LEVELS = [
  { label: "Too short", width: "15%", color: "bg-wine-300" },
  { label: "Okay", width: "45%", color: "bg-honey" },
  { label: "Good", width: "75%", color: "bg-wine-400" },
  { label: "Strong", width: "100%", color: "bg-wine-600" },
];

function strength(value: string, min: number) {
  if (value.length < min) return 0;
  let score = 1;
  if (value.length >= min + 4) score++;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value) && /\d|[^A-Za-z]/.test(value)) score++;
  return Math.min(score, 3);
}

/** Password field with a show/hide toggle. Works as a plain input before hydration. */
export default function PasswordInput({
  id = "password",
  label = "Password",
  autoComplete,
  placeholder,
  minLength,
  maxLength,
  meter = false,
}: Props) {
  const [visible, setVisible] = useState(false);
  const [value, setValue] = useState("");
  const level = LEVELS[strength(value, minLength ?? 8)];

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-wine-900">
        {label}
      </label>
      <div className="group flex h-13 items-center gap-2.5 rounded-2xl border-[1.5px] border-wine-600/15 bg-cream-50 pr-1.5 pl-4 transition-[border-color,box-shadow] focus-within:border-wine-600 focus-within:shadow-[0_0_0_4px] focus-within:shadow-wine-600/12">
        <PiLockSimple className="size-5 shrink-0 text-wine-400 transition-colors group-focus-within:text-wine-600" aria-hidden="true" />
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required
          minLength={minLength}
          maxLength={maxLength}
          placeholder={placeholder}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-describedby={meter ? `${id}-meter` : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-base text-wine-950 placeholder:text-wine-950/35 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="grid size-10 shrink-0 place-items-center rounded-xl text-wine-500 transition-colors hover:bg-wine-100 hover:text-wine-700"
        >
          {visible ? <PiEyeSlash className="size-5" aria-hidden="true" /> : <PiEye className="size-5" aria-hidden="true" />}
        </button>
      </div>
      {meter && (
        <div id={`${id}-meter`} className="flex items-center gap-3 pt-1" aria-live="polite">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-wine-100">
            <div
              className={`h-full rounded-full transition-[width,background-color] duration-300 ${value ? level.color : ""}`}
              style={{ width: value ? level.width : "0%" }}
            />
          </div>
          <span className="w-16 text-right text-xs text-wine-950/55">{value ? level.label : `${minLength ?? 8}+ chars`}</span>
        </div>
      )}
    </div>
  );
}
