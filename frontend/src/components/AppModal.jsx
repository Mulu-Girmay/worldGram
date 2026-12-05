import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";

const AppModal = ({ title, description, onClose, children, size = "md" }) => {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const sizeClass =
    size === "lg" ? "sm:max-w-2xl" : size === "sm" ? "sm:max-w-md" : "sm:max-w-xl";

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
    <div className="fixed inset-0 z-[160] flex items-stretch justify-stretch p-0 sm:items-center sm:justify-center sm:p-6">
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
        className={`relative flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col overflow-hidden border-0 bg-[var(--surface-color)] text-[rgba(23,3,3,0.87)] sm:h-auto sm:max-h-[calc(100dvh-3rem)] ${sizeClass} sm:rounded-3xl sm:border sm:border-[#6fa63a]/30 sm:shadow-[0_24px_80px_rgba(23,48,23,0.28)]`}
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[#6fa63a]/20 bg-[linear-gradient(120deg,#f8fdf3_0%,#edf7e6_55%,#e2f0d7_100%)] px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:gap-4 sm:px-6 sm:py-4">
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
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">{children}</div>
      </section>
    </div>
  );
};

export default AppModal;
