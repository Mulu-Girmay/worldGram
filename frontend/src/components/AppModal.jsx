import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";

const AppModal = ({ title, description, onClose, children, size = "md" }) => {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const sizeClass =
    size === "lg" ? "max-w-2xl" : size === "sm" ? "max-w-md" : "max-w-xl";

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = "hidden";
    dialogRef.current
      ?.querySelector("button, input:not([type='file']), textarea, select")
      ?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") onCloseRef.current?.();
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[160] flex items-center justify-center p-3 sm:p-6">
      <button
        type="button"
        className="absolute inset-0 bg-[#173017]/40 backdrop-blur-sm"
        aria-label="Close dialog"
        onClick={onClose}
      />
      <section
        ref={dialogRef}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          const items = Array.from(
            dialogRef.current?.querySelectorAll(
              'button:not([disabled]), input:not([type="file"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ) || [],
          );
          if (!items.length) return;
          const first = items[0];
          const last = items[items.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-modal-title"
        className={`relative flex max-h-[calc(100dvh-1.5rem)] w-full ${sizeClass} flex-col overflow-hidden rounded-3xl border border-[#6fa63a]/30 bg-[var(--surface-color)] text-[rgba(23,3,3,0.87)] shadow-[0_24px_80px_rgba(23,48,23,0.28)] sm:max-h-[calc(100dvh-3rem)]`}
      >
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-[#6fa63a]/20 bg-[linear-gradient(120deg,#f8fdf3_0%,#edf7e6_55%,#e2f0d7_100%)] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id="app-modal-title" className="text-base font-semibold text-[#2f5b2f]">
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#6fa63a]/25 bg-white/80 text-[#355f35] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4a7f4a]"
          >
            <X size={18} />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto p-4 sm:p-6">{children}</div>
      </section>
    </div>
  );
};

export default AppModal;
