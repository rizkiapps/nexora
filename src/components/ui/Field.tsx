import { useId } from "react";

type Base = { label: string; hint?: string; error?: string; required?: boolean; className?: string };

export function Field({
  label,
  hint,
  error,
  required,
  className,
  children,
}: Base & { children: (props: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => React.ReactNode }) {
  const id = useId();
  const descId = hint || error ? `${id}-desc` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
        {required && <span className="ml-0.5 text-neg" aria-hidden>*</span>}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": descId })}
      {error ? (
        <p id={descId} className="field-error">
          {error}
        </p>
      ) : hint ? (
        <p id={descId} className="hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
