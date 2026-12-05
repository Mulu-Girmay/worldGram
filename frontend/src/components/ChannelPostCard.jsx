import React, { useState, useEffect, useRef } from "react";
import {
  MessageSquare, Eye, MoreVertical, Copy, Edit2, Forward,
  Pin, Share2, Trash2,
} from "lucide-react";
import Reaction from "./Reaction";
import { useSelector } from "react-redux";
import { useToast } from "./ToastProvider";
import { resolveMediaUrl, resolveProfileUrl, toInitials } from "../utils/media";

const QUICK_REACTIONS = ["👍", "❤️", "🔥", "😂", "😍", "😮"];

const resolveMediaInfo = (media) => {
  if (!media) return null;
  if (typeof media === "string") return { src: resolveMediaUrl(media, "image"), type: "image" };
  if (Array.isArray(media) && media.length > 0) {
    const first = media[0];
    if (!first) return null;
    if (typeof first === "string") return { src: resolveMediaUrl(first, "image"), type: "image" };
    const kind = String(first.type || "").toLowerCase().startsWith("video") ? "video" : "image";
    if (first.url) return { src: resolveMediaUrl(first.url, kind), type: kind };
    if (first.filename) return { src: resolveMediaUrl(first.filename, kind), type: kind };
  }
  if (media.url) {
    const kind = String(media.type || "").toLowerCase().startsWith("video") ? "video" : "image";
    return { src: resolveMediaUrl(media.url, kind), type: kind };
  }
  return null;
};

const ChannelPostCard = ({
  post,
  channel,
  canEdit = false,
  canDelete = false,
  canPin = false,
  onEdit,
  onDelete,
  onForward,
  onPin,
  onCopy,
  onOpenDiscussion,
  onShare,
  onReact,
  onView,
  allowedReactions = [],
  commentsEnabled = true,
  contentProtection = false,
}) => {
  const [showMenu, setShowMenu] = useState(false);
  const [hasViewed, setHasViewed] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(post?.text || "");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [actionBusy, setActionBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const [displayReactions, setDisplayReactions] = useState(
    post?.reactions || [],
  );
  const [displayComments, setDisplayComments] = useState(post?.comments || []);
  const postRef = useRef(null);
  const menuRef = useRef(null);
  const {
    success: toastSuccess,
    error: toastError,
    info: toastInfo,
  } = useToast();
  const currentUser = useSelector((state) => state.auth.user);
  const currentUserId = currentUser?._id?.toString?.() || "";
  const visibleReactions = (displayReactions || []).filter(
    (reaction) => Number(reaction?.count) > 0,
  );
  const commentsCount = displayComments?.length || 0;
  const signature = post?.authorSignature;

  useEffect(() => {
    setEditText(post?.text || "");
    setIsEditing(false);
    setEditSaving(false);
    setEditError("");
  }, [post?._id, post?.text]);

  useEffect(() => {
    setDisplayReactions(post?.reactions || []);
  }, [post?._id, post?.reactions]);

  useEffect(() => {
    setDisplayComments(post?.comments || []);
  }, [post?._id, post?.comments]);

  useEffect(() => {
    if (!showMenu) return undefined;
    const handlePointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) setShowMenu(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setShowMenu(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showMenu]);

  const handleEdit = async () => {
    setEditError("");
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setEditText(post?.text || "");
    setIsEditing(false);
    setEditError("");
  };

  const handleSaveEdit = async () => {
    if (!editText.trim()) {
      setEditError("Post text cannot be empty.");
      return;
    }
    try {
      setEditSaving(true);
      setEditError("");
      if (onEdit) await onEdit(post, editText.trim());
      setIsEditing(false);
    } catch (err) {
      setEditError(err?.err || err?.message || "Failed to update post.");
    } finally {
      setEditSaving(false);
    }
  };

  const guardedAction = async (type, actionFn, blockedMessage) => {
    if (blockedMessage) {
      toastInfo(blockedMessage);
      return;
    }
    setActionError("");
    setActionBusy(type);
    try {
      await actionFn();
    } catch (err) {
      setActionError(err?.err || err?.message || `${type} failed.`);
    } finally {
      setActionBusy("");
    }
  };

  const handleDelete = async () =>
    guardedAction("delete", async () => {
      if (onDelete) return onDelete(post);
    });

  const handleForward = async () =>
    guardedAction(
      "forward",
      async () => {
        if (onForward) return onForward(post);
      },
      contentProtection
        ? "Forwarding is disabled by channel content protection."
        : "",
    );

  const handlePin = async () =>
    guardedAction("pin", async () => {
      if (onPin) return onPin(post);
    });

  const handleCopy = () => {
    if (contentProtection) {
      toastInfo("Copy is disabled by channel content protection.");
      return;
    }
    if (onCopy) return onCopy(post);
    if (!post?.text) return;
    if (!navigator?.clipboard?.writeText) {
      toastError("Clipboard is not available in this browser.");
      return;
    }
    navigator.clipboard
      .writeText(post.text)
      .then(() => toastSuccess("Text copied"))
      .catch(() => toastError("Failed to copy text"));
  };

  const handleOpenDiscussion = () => {
    if (!commentsEnabled) {
      toastInfo("Comments are disabled for this channel.");
      return;
    }
    onOpenDiscussion?.(post);
  };

  const handleShare = () => {
    if (contentProtection) {
      toastInfo("Sharing is disabled by channel content protection.");
      return;
    }
    if (onShare) return onShare(post);
  };

  useEffect(() => {
    if (!post?._id || !currentUserId || !onView) return;
    const alreadyViewed = post?.viewedBy?.includes(currentUserId) || hasViewed;
    if (alreadyViewed) {
      setHasViewed(true);
      return;
    }
    let viewTimeout = null;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          viewTimeout = setTimeout(() => {
            if (!hasViewed) {
              setHasViewed(true);
              onView(post, currentUserId);
            }
          }, 1000);
        } else if (viewTimeout) {
          clearTimeout(viewTimeout);
          viewTimeout = null;
        }
      },
      { threshold: 0.1 },
    );

    if (postRef.current) observer.observe(postRef.current);
    return () => {
      observer.disconnect();
      if (viewTimeout) clearTimeout(viewTimeout);
    };
  }, [post?._id, post?.viewedBy, currentUserId, onView, hasViewed, post]);

  const applyOptimisticReaction = (existingReactions, emoji) => {
    const next = (existingReactions || []).map((reaction) => ({
      ...reaction,
      reactors: Array.isArray(reaction?.reactors) ? [...reaction.reactors] : [],
    }));
    const previousIndex = next.findIndex((reaction) =>
      reaction.reactors
        .map((id) => id?.toString?.() || id)
        .includes(currentUserId),
    );
    if (previousIndex >= 0) {
      const previous = next[previousIndex];
      const prevEmoji = previous?.emoji;
      previous.reactors = previous.reactors.filter(
        (id) => (id?.toString?.() || id) !== currentUserId,
      );
      previous.count = Math.max(0, Number(previous?.count || 0) - 1);
      if (prevEmoji === emoji) return next;
    }
    const targetIndex = next.findIndex((reaction) => reaction?.emoji === emoji);
    if (targetIndex >= 0) {
      const target = next[targetIndex];
      if (
        !target.reactors
          .map((id) => id?.toString?.() || id)
          .includes(currentUserId)
      ) {
        target.reactors.push(currentUserId);
        target.count = Number(target?.count || 0) + 1;
      }
      return next;
    }
    return [...next, { emoji, count: 1, reactors: [currentUserId] }];
  };

  const handleReactSelect = async (reaction) => {
    const available = allowedReactions?.length
      ? allowedReactions
      : QUICK_REACTIONS;
    if (!available.includes(reaction)) {
      toastInfo("This reaction is not allowed in this channel.");
      return;
    }
    const before = displayReactions;
    setActionError("");
    setDisplayReactions((prev) => applyOptimisticReaction(prev, reaction));
    setActionBusy("reaction");
    try {
      if (onReact) await onReact(post, reaction);
    } catch (err) {
      setDisplayReactions(before);
      setActionError(err?.err || err?.message || "Reaction failed.");
    } finally {
      setActionBusy("");
    }
  };

  if (!post) return null;
  const ch = channel || {};
  const mediaInfo = resolveMediaInfo(post.media);
  const mediaIsVideo = String(mediaInfo?.type || "").toLowerCase().includes("video");
  const author = post?.authorId;
  const authorIdentity = author?.identity || author || {};
  const authorName = `${authorIdentity?.firstName || ""} ${authorIdentity?.lastName || ""}`.trim() || authorIdentity?.username || ch?.basicInfo?.name || "Channel";
  const authorAvatar = resolveProfileUrl(authorIdentity?.profileUrl);
  const authorSignature = signature?.show ? signature?.title || "Channel admin" : ch?.basicInfo?.name || "Channel";
  const reactionOptions = allowedReactions?.length
    ? allowedReactions
    : QUICK_REACTIONS;
  const hasCurrentUserReaction = (reaction) =>
    (reaction?.reactors || []).some((id) => (id?.toString?.() || String(id)) === currentUserId);
  const actionItems = [
    ...(commentsEnabled && onOpenDiscussion ? [{ label: "Open discussion", icon: MessageSquare, onClick: handleOpenDiscussion }] : []),
    ...(!contentProtection && onCopy ? [{ label: "Copy text", icon: Copy, onClick: handleCopy }] : []),
    ...(!contentProtection && onForward ? [{ label: "Forward", icon: Forward, onClick: handleForward }] : []),
    ...(canPin && onPin ? [{ label: "Pin post", icon: Pin, onClick: handlePin }] : []),
    ...(!contentProtection && onShare ? [{ label: "Share", icon: Share2, onClick: handleShare }] : []),
    ...(canEdit && onEdit ? [{ label: "Edit", icon: Edit2, onClick: handleEdit }] : []),
    ...(canDelete && onDelete ? [{ label: "Delete", icon: Trash2, onClick: handleDelete, danger: true }] : []),
  ];
  return (
    <div
      ref={postRef}
      className="relative mx-auto w-full max-w-3xl rounded-2xl border border-[#6fa63a]/15 bg-white p-3.5 text-[rgba(23,3,3,0.87)] sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {authorAvatar ? (
            <img src={authorAvatar} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
          ) : (
            <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#edf6e8] text-xs font-semibold text-[#2f5b2f]">{toInitials(authorName)}</span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[#243d27]">{authorName}</p>
            <p className="truncate text-xs text-[var(--text-muted)]">{authorSignature}</p>
          </div>
          {post?.isSilent && <span className="shrink-0 rounded-full bg-[#f3f7ef] px-2 py-1 text-[10px] text-[#647260]">Silent</span>}
        </div>
        <div ref={menuRef} className="relative shrink-0">
          <button type="button" aria-label="Post actions" aria-haspopup="menu" aria-expanded={showMenu} onClick={() => setShowMenu((open) => !open)} className="grid h-9 w-9 place-items-center rounded-full text-[#647260] transition hover:bg-[#f2f7ee] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4a7f4a]">
            <MoreVertical size={19} />
          </button>
          {showMenu && (
            <div role="menu" aria-label="Post actions" className="absolute right-0 top-10 z-30 max-h-[min(70vh,28rem)] w-[min(13rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-[#6fa63a]/20 bg-white p-1.5 shadow-xl">
              {actionItems.length ? actionItems.map(({ label, icon: Icon, onClick, danger }, index) => (
                <React.Fragment key={label}>
                  {danger && index > 0 && <div className="my-1 border-t border-[#6fa63a]/15" />}
                  <button type="button" role="menuitem" onClick={() => { setShowMenu(false); onClick(); }} className={`flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-[#f4f8f1] ${danger ? "text-red-600 hover:bg-red-50" : "text-[#344535]"}`}>
                    {React.createElement(Icon, { size: 16, "aria-hidden": true })}{label}
                  </button>
                </React.Fragment>
              )) : <p className="px-3 py-2 text-xs text-[var(--text-muted)]">No actions available</p>}
            </div>
          )}
        </div>
      </div>

      {mediaInfo?.src && (
        mediaIsVideo ? (
          <video src={mediaInfo.src} controls playsInline className="mt-4 max-h-[min(70vh,40rem)] w-full rounded-xl bg-black object-contain" onContextMenu={(e) => { if (contentProtection) e.preventDefault(); }} />
        ) : (
          <img src={mediaInfo.src} alt="Channel post attachment" className="mt-4 max-h-[min(70vh,40rem)] w-full rounded-xl object-contain" draggable={false} onContextMenu={(e) => { if (contentProtection) e.preventDefault(); }} />
        )
      )}
      {isEditing ? (
        <div className="mt-4 space-y-2">
          <textarea
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            className="min-h-[110px] w-full resize-y rounded-xl border border-[#6fa63a]/20 bg-[#f8fbf5] px-3.5 py-3 text-sm leading-6 outline-none transition focus:border-[#4a7f4a]/60 focus:bg-white"
            placeholder="Edit post..."
            disabled={editSaving}
          />
          {editError && <p className="text-xs text-red-600">{editError}</p>}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveEdit}
              disabled={editSaving || !editText.trim()}
              className="min-h-9 rounded-full bg-[#4a7f4a] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
            >
              {editSaving ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              onClick={handleCancelEdit}
              disabled={editSaving}
              className="min-h-9 rounded-full border border-[#6fa63a]/35 px-4 py-2 text-xs font-semibold text-[#2f5b2f] hover:bg-[#f3f9ee] disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-4 whitespace-pre-wrap break-words text-[15px] leading-7 text-[rgba(23,3,3,0.87)] sm:text-base">
          {post.text || ""}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#6fa63a]/10 pt-3 text-xs text-[var(--text-muted)]">
        <p className="flex items-center gap-1.5">
          <Eye size={13} />
          <span className="font-medium">
            {(post.viewedBy?.length || 0) +
              (hasViewed && !post.viewedBy?.includes(currentUserId) ? 1 : 0)}
          </span>
        </p>
        <p>
          {post?.createdAt ? new Date(post.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : ""}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {visibleReactions.map((reaction, index) => {
          const selected = hasCurrentUserReaction(reaction);
          return (
            <button key={`${reaction.emoji}-${index}`} type="button" onClick={() => handleReactSelect(reaction.emoji)} aria-label={`${selected ? "Remove" : "Add"} ${reaction.emoji} reaction, ${reaction.count}`} aria-pressed={selected} className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${selected ? "border-[#4a7f4a]/50 bg-[#edf6e8] text-[#2f5b2f]" : "border-[#6fa63a]/15 bg-[#f8faf6] text-[#4b5849] hover:bg-[#f0f6eb]"}`}>
              <span>{reaction.emoji}</span><span>{reaction.count}</span>
            </button>
          );
        })}
        <Reaction onSelect={handleReactSelect} reactions={reactionOptions} triggerClassName="grid h-8 w-8 place-items-center rounded-full border border-[#6fa63a]/20 bg-white p-0 text-sm text-[#3f7040] hover:bg-[#f2f7ee]" popupClassName="left-auto right-0 max-w-[calc(100vw-2rem)]" />
      </div>

      <div className="mt-3 flex items-center justify-between">
        <button
          type="button"
          className="inline-flex min-h-9 items-center gap-2 rounded-full px-3 text-sm text-[#486349] transition hover:bg-[#f3f8ef] disabled:cursor-not-allowed disabled:opacity-60"
          onClick={handleOpenDiscussion}
          disabled={!commentsEnabled || !onOpenDiscussion}
          aria-label={`Open discussion, ${commentsCount} ${commentsCount === 1 ? "comment" : "comments"}`}
        >
          <MessageSquare size={14} />
          <span>{!commentsEnabled ? "Comments off" : "Comments"}</span>
          {commentsEnabled && <span className="text-xs text-[var(--text-muted)]">{commentsCount}</span>}
        </button>
      </div>

      <div className="mt-3">
        {actionBusy && (
          <p className="mb-2 text-xs text-[rgba(23,3,3,0.6)]">
            {actionBusy === "reaction" && "Updating reaction..."}
            {actionBusy === "delete" && "Deleting post..."}
            {actionBusy === "pin" && "Updating pin..."}
            {actionBusy === "forward" && "Forwarding..."}
          </p>
        )}
        {actionError && (
          <p className="mb-2 text-xs text-red-600">{actionError}</p>
        )}
      </div>
    </div>
  );
};

export default ChannelPostCard;
