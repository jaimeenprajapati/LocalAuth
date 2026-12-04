type SpinnerProps = {
  label?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
};

export function Spinner({ label, size = "sm", className = "" }: SpinnerProps) {
  return (
    <span
      className={`spinner-wrapper spinner-wrapper--${size} ${className}`.trim()}
      role={label ? "status" : undefined}
      aria-hidden={label ? undefined : true}
    >
      {label && <span className="visually-hidden">{label}</span>}
      <span className="spinner-ring" aria-hidden="true" />
    </span>
  );
}
