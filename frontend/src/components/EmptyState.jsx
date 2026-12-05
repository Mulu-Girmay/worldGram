import React from "react";
import { MessageCircle } from "lucide-react";

const EmptyState = ({
  icon: Icon = MessageCircle,
  title,
  description,
  actionLabel,
  onAction,
  className = "",
}) => (
  <div className={`flex min-h-40 flex-col items-center justify-center px-5 py-8 text-center ${className}`}>
    <span className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-[#edf6e8] text-[#4a7f4a]">
      <Icon size={21} aria-hidden="true" />
    </span>
    <h2 className="text-sm font-semibold text-[#2f4630]">{title}</h2>
    {description && <p className="mt-1.5 max-w-xs text-xs leading-5 text-[var(--text-muted)]">{description}</p>}
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 min-h-9 rounded-full border border-[#6fa63a]/30 bg-white px-4 py-2 text-xs font-semibold text-[#2f5b2f] transition hover:bg-[#f3f8ee] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4a7f4a]"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export default EmptyState;
