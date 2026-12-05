import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, MoreVertical, Search } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { resolveProfileUrl, toInitials } from "../utils/media";

const ConversationHeader = ({
  title = "Conversation",
  subtitle = "",
  avatarUrl,
  backPath = "/home",
  onBackClick,
  onSearchClick,
  menuItems = [],
  onMenuAction,
  className = "",
}) => {
  const navigate = useNavigate();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!isMenuOpen) return undefined;
    const closeOutside = (event) => {
      if (!menuRef.current?.contains(event.target)) setIsMenuOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setIsMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isMenuOpen]);

  const imageUrl = avatarUrl ? resolveProfileUrl(avatarUrl) : null;

  return (
    <header className={`relative z-30 flex h-[60px] shrink-0 items-center gap-2 border-b border-[#6fa63a]/20 bg-white/90 px-2 shadow-sm backdrop-blur sm:gap-3 sm:px-4 ${className}`}>
      <button
        type="button"
        onClick={() => (onBackClick ? onBackClick() : navigate(backPath))}
        aria-label="Back to conversations"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#2f5b2f] transition hover:bg-[#eaf4e2] focus-visible:outline-2 focus-visible:outline-[#4a7f4a]"
      >
        <ArrowLeft size={19} />
      </button>

      {imageUrl ? (
        <img src={imageUrl} alt="" className="h-10 w-10 shrink-0 rounded-full border border-[#6fa63a]/20 object-cover" />
      ) : (
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#4a7f4a] text-sm font-semibold text-white">
          {toInitials(title) || "W"}
        </div>
      )}

      <div className="min-w-0 flex-1">
        <h1 className="truncate text-sm font-semibold text-[rgba(23,3,3,0.9)] sm:text-base">{title}</h1>
        {subtitle && <p className="truncate text-xs text-[var(--text-muted)]">{subtitle}</p>}
      </div>

      <button
        type="button"
        onClick={onSearchClick}
        aria-label="Search in conversation"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#2f5b2f] transition hover:bg-[#eaf4e2] focus-visible:outline-2 focus-visible:outline-[#4a7f4a]"
      >
        <Search size={18} />
      </button>
      <div ref={menuRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setIsMenuOpen((open) => !open)}
          aria-label="Conversation actions"
          aria-haspopup="menu"
          aria-expanded={isMenuOpen}
          className="grid h-9 w-9 place-items-center rounded-full text-[#2f5b2f] transition hover:bg-[#eaf4e2] focus-visible:outline-2 focus-visible:outline-[#4a7f4a]"
        >
          <MoreVertical size={18} />
        </button>
        {isMenuOpen && (
          <div role="menu" className="absolute right-0 top-[calc(100%+0.45rem)] max-h-[min(70vh,32rem)] w-[min(18rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-[#6fa63a]/20 bg-white p-1.5 shadow-[0_16px_42px_rgba(27,54,27,0.2)]">
            {menuItems.map((item) => item.divider ? (
              <div key={item.id} role="separator" className="my-1 border-t border-[#6fa63a]/15" />
            ) : (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setIsMenuOpen(false);
                  onMenuAction?.(item.id);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition disabled:opacity-50 ${item.danger ? "text-red-700 hover:bg-red-50" : "text-[#2e392e] hover:bg-[#f2f8ee]"}`}
              >
                {item.icon && <item.icon size={16} className="shrink-0" />}
                <span className="min-w-0 flex-1">{item.label}</span>
                {item.detail && <span className="text-xs text-[var(--text-muted)]">{item.detail}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </header>
  );
};

export default ConversationHeader;
