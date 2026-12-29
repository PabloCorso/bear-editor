import { useState } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
export const selectClass =
  "min-w-0 rounded border border-gray-600 bg-gray-700 px-2 py-1 text-sm text-white";
export const headingClass =
  "text-xs font-bold text-secondary uppercase tracking-wide";
export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-secondary">
      {label}
      {children}
    </label>
  );
}
export function Numeric({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
}) {
  return (
    <Field label={label}>
      <Input
        type="number"
        step="any"
        value={value}
        onChange={(e) => {
          if (e.target.value !== "" && Number.isFinite(+e.target.value))
            onChange(+e.target.value);
        }}
      />
    </Field>
  );
}
export function ValueFields({
  values,
  onChange,
}: {
  values: Record<string, string>;
  onChange: (v: Record<string, string>) => void;
}) {
  const [name, setName] = useState("");
  return (
    <div className="space-y-1">
      {Object.entries(values).map(([key, value]) => (
        <div key={key} className="flex items-center gap-1">
          <span className="min-w-16 truncate text-xs">{key}</span>
          <Input
            aria-label={key}
            className="w-full"
            value={value}
            onChange={(e) => onChange({ ...values, [key]: e.target.value })}
          />
          <Button
            size="sm"
            aria-label={`Remove ${key}`}
            onClick={() =>
              onChange(
                Object.fromEntries(
                  Object.entries(values).filter(([k]) => k !== key),
                ),
              )
            }
          >
            ×
          </Button>
        </div>
      ))}
      <div className="flex gap-1">
        <Input
          className="w-full"
          placeholder="Variable name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button
          size="sm"
          disabled={!name.trim() || Object.hasOwn(values, name.trim())}
          onClick={() => {
            onChange({ ...values, [name.trim()]: "" });
            setName("");
          }}
        >
          Add
        </Button>
      </div>
    </div>
  );
}
