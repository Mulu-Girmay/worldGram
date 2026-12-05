import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import ConversationHeader from "./ConversationHeader";
import AppModal from "./AppModal";
import { useDispatch } from "react-redux";
import { FileBoxIcon, Forward, Link2, MoreVertical, Send, Smile, X, Info, LogOut, Settings, Trash2, UserPlus, Users } from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { io } from "socket.io-client";
import GroupManagePanel from "./group/GroupManagePanel";
import { useToast } from "./ToastProvider";
import Reaction from "./Reaction";
import {
  selectChatById,
  selectChats,
  selectCurrentChat,
  selectMessages,
  selectMessagesStatus,
} from "../Redux/chatRedux/chatSelector";
import { selectUser } from "../Redux/userRedux/authSelector";
import {
  addCommentToPost,
  replyToPostComment,
} from "../Redux/postRedux/postThunk";
import {
  deleteMessage,
  editMessage,
  forwardMessage,
  getChatById,
  getMessages,
  listChats,
  markChatRead,
  reactToMessage,
  sendMediaMessage,
  sendMessage,
  updateChatSettings,
} from "../Redux/chatRedux/chatThunk";
import {
  markMessagesReadByUser,
  pushIncomingMessage,
  setMessageReactions,
  setMessageEdited,
  setMessageDeleted,
} from "../Redux/chatRedux/chatSlice";
import { resolveAssetUrl, resolveProfileUrl, toInitials } from "../utils/media";
import { SOCKET_BASE_URL } from "../utils/socket";
import { selectGroups } from "../Redux/groupRedux/groupSelector";
import {
  findGroup,
  listGroupTopics,
  setGroupViewMode,
  deleteGroup,
  leaveGroup,
  getGroupInviteLink,
} from "../Redux/groupRedux/groupThunk";
import LoadingStream from "./LoadingStream";
import MessageContextMenu from "./MessageContextMenu";
import {
  selectCurrentGroup,
  selectGroupTopics,
} from "../Redux/groupRedux/groupSelector";

const QUICK_REACTIONS = ["👍", "❤️", "🔥", "😂", "😍", "😮"];
const COMPOSER_EMOJIS = ["🙂", "😂", "❤️", "👍", "🎉", "🔥", "🙏", "✨"];

const formatTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

const normalizeId = (value) => {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object" && value._id) return String(value._id);
  return String(value);
};

const applyOptimisticReaction = (existingReactions, emoji, userId) => {
  const normalizedUserId = String(userId || "");
  const next = (existingReactions || []).map((reaction) => ({
    ...reaction,
    reactors: Array.isArray(reaction?.reactors) ? [...reaction.reactors] : [],
  }));

  const previousIndex = next.findIndex((reaction) =>
    reaction.reactors
      .map((id) => (id?._id ? String(id._id) : String(id)))
      .includes(normalizedUserId),
  );

  if (previousIndex >= 0) {
    const previous = next[previousIndex];
    const prevEmoji = previous?.emoji;
    previous.reactors = previous.reactors.filter(
      (id) => (id?._id ? String(id._id) : String(id)) !== normalizedUserId,
    );
    previous.count = Math.max(0, Number(previous?.count || 0) - 1);
    if (prevEmoji === emoji) {
      return next.filter((reaction) => Number(reaction?.count || 0) > 0);
    }
  }

  const targetIndex = next.findIndex((reaction) => reaction?.emoji === emoji);
  if (targetIndex >= 0) {
    const target = next[targetIndex];
    const hasReacted = target.reactors
      .map((id) => (id?._id ? String(id._id) : String(id)))
      .includes(normalizedUserId);
    if (!hasReacted) {
      target.reactors.push(normalizedUserId);
      target.count = Number(target?.count || 0) + 1;
    }
    return next.filter((reaction) => Number(reaction?.count || 0) > 0);
  }

  return [...next, { emoji, count: 1, reactors: [normalizedUserId] }];
};

const Chat = ({
  chatId = null,
  currentChat: currentChatProp = null,
  messages: messagesProp = null,
  discussion: discussionProp = null,
  onSend = null,
  onAttach = null,
  onBack = null,
  composerPlaceholder = "Type a message...",
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const routeChatId = location.state?.chatId || searchParams.get("chatId") || null;
  const discussion = discussionProp || location.state?.discussion || null;
  const isDiscussionMode = Boolean(
    discussion?.channelId && discussion?.postId,
  );
  const currentUser = useSelector(selectUser);
  const accessToken = useSelector((state) => state.auth?.accessToken || null);
  const dispatch = useDispatch();
  const toast = useToast();
  const socketRef = useRef(null);
  const currentChatFromStore = useSelector(selectCurrentChat);
  const selectedChatFromStore = useSelector((state) =>
    chatId || routeChatId ? selectChatById(state, chatId || routeChatId) : null,
  );
  const chats = useSelector(selectChats);
  const messagesFromStore = useSelector(selectMessages);
  const messagesStatus = useSelector(selectMessagesStatus);

  const [draft, setDraft] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [presenceMap, setPresenceMap] = useState({});
  const [typingMap, setTypingMap] = useState({});
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [showProfilePanel, setShowProfilePanel] = useState(false);
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [replyTarget, setReplyTarget] = useState(null);
  const [reactionBusyMap, setReactionBusyMap] = useState({});
  const [profileTab, setProfileTab] = useState("media");
  const [contextMenuMessage, setContextMenuMessage] = useState(null);
  const [isContextMenuOpen, setIsContextMenuOpen] = useState(false);
  const [showForwardModal, setShowForwardModal] = useState(false);
  const [forwardDestinationSearch, setForwardDestinationSearch] = useState("");
  const [forwardingToChatId, setForwardingToChatId] = useState("");
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [editingText, setEditingText] = useState("");
  const currentGroup = useSelector(selectCurrentGroup);
  const groups = useSelector(selectGroups);
  const groupTopics = useSelector(selectGroupTopics);
  const [selectedTopicId, setSelectedTopicId] = useState("");
  const [groupViewMode, setGroupViewModeState] = useState("message");
  const messageListRef = useRef(null);
  const focusedDiscussionRef = useRef("");
  const composerInputRef = useRef(null);
  const isEmbedded = Boolean(chatId || currentChatProp || messagesProp);

  const requestedChatId = chatId || routeChatId;
  const activeChat =
    currentChatProp ||
    selectedChatFromStore ||
    (normalizeId(currentChatFromStore?._id) === normalizeId(requestedChatId)
      ? currentChatFromStore
      : requestedChatId
        ? null
        : currentChatFromStore) ||
    null;
  const renderedMessages = useMemo(
    () => messagesProp || messagesFromStore || [],
    [messagesProp, messagesFromStore],
  );

  const title = useMemo(() => {
    if (activeChat?.title) return activeChat.title;
    if (activeChat?.type) return `${activeChat.type} chat`;
    return "Chat";
  }, [activeChat]);

  const resolvedChatId = activeChat?._id || chatId || routeChatId || null;
  const forwardTargets = useMemo(() => {
    const query = forwardDestinationSearch.trim().toLowerCase();
    return (chats || [])
      .filter(
        (chat) =>
          chat?._id &&
          String(chat._id) !== String(resolvedChatId) &&
          (chat.type === "private" || chat.type === "group"),
      )
      .map((chat) => {
        const otherParticipant = (chat.participants || []).find(
          (participant) =>
            normalizeId(participant) !== normalizeId(currentUser?._id),
        );
        const group = (groups || []).find(
          (entry) => normalizeId(entry?._id) === normalizeId(chat.groupId),
        );
        const identity = otherParticipant?.identity || {};
        const title =
          chat.title ||
          (chat.type === "group"
            ? chat.groupId?.basicInfo?.groupName ||
              group?.basicInfo?.groupName ||
              "Group chat"
            : `${identity.firstName || ""} ${identity.lastName || ""}`.trim() ||
              identity.username ||
              "Private chat");
        return { chat, title };
      })
      .filter(({ chat, title }) => {
        if (!query) return true;
        const username = (chat.participants || [])
          .map((participant) => participant?.identity?.username || "")
          .join(" ");
        return `${title} ${username} ${chat.type}`
          .toLowerCase()
          .includes(query);
      });
  }, [
    chats,
    currentUser?._id,
    forwardDestinationSearch,
    groups,
    resolvedChatId,
  ]);
  const resolvedGroupId =
    activeChat?.type === "group"
      ? activeChat?.groupId?._id || activeChat?.groupId || null
      : null;

  useEffect(() => {
    setShowGroupSettings(false);
    setShowProfilePanel(false);
    setShowSearchBar(false);
    setShowEmojiPicker(false);
    setSearchTerm("");
    setReplyTarget(null);
    setTypingMap({});
  }, [resolvedChatId, discussion?.postId]);

  useEffect(() => {
    if (!resolvedChatId) return;
    const params = isDiscussionMode
      ? {
          discussionChannelId: discussion.channelId,
          discussionPostId: discussion.postId,
        }
      : {};
    dispatch(getChatById({ chatId: resolvedChatId, params }));
    if (!isDiscussionMode) dispatch(markChatRead(resolvedChatId));
  }, [
    dispatch,
    resolvedChatId,
    isDiscussionMode,
    discussion?.channelId,
    discussion?.postId,
  ]);

  useEffect(() => {
    if (!resolvedGroupId || isDiscussionMode) return;
    dispatch(findGroup(resolvedGroupId));
    dispatch(listGroupTopics(resolvedGroupId));
  }, [dispatch, resolvedGroupId, isDiscussionMode]);

  useEffect(() => {
    if (isDiscussionMode) {
      setGroupViewModeState("message");
      setSelectedTopicId("");
      return;
    }
    const nextMode = currentGroup?.settings?.defaultViewMode || "message";
    setGroupViewModeState(nextMode);
    if (nextMode === "message") {
      setSelectedTopicId("");
      return;
    }
    const firstTopic = (groupTopics || [])[0]?._id || "";
    setSelectedTopicId(firstTopic);
  }, [currentGroup?.settings?.defaultViewMode, groupTopics, isDiscussionMode]);

  useEffect(() => {
    if (!resolvedChatId) return;
    const params = isDiscussionMode
      ? {
          discussionChannelId: discussion.channelId,
          discussionPostId: discussion.postId,
        }
      : groupViewMode === "topic" && selectedTopicId
        ? { topicId: selectedTopicId }
        : {};
    dispatch(getMessages({ chatId: resolvedChatId, params }));
  }, [
    dispatch,
    resolvedChatId,
    groupViewMode,
    selectedTopicId,
    isDiscussionMode,
    discussion?.channelId,
    discussion?.postId,
  ]);

  useEffect(() => {
    if (
      !isDiscussionMode ||
      !discussion?.messageId ||
      messagesStatus !== "succeeded"
    ) {
      return;
    }
    const focusKey = `${resolvedChatId}:${discussion.messageId}`;
    if (focusedDiscussionRef.current === focusKey) return;
    const target = document.getElementById(`message-${discussion.messageId}`);
    if (!target) return;
    focusedDiscussionRef.current = focusKey;
    target.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [
    discussion?.messageId,
    isDiscussionMode,
    messagesStatus,
    renderedMessages,
    resolvedChatId,
  ]);

  useEffect(() => {
    if (isDiscussionMode) {
      socketRef.current = null;
      return undefined;
    }
    const socket = io(SOCKET_BASE_URL, {
      withCredentials: true,
      auth: accessToken ? { token: accessToken } : {},
    });

    socketRef.current = socket;
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [accessToken, isDiscussionMode]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !resolvedChatId || isDiscussionMode) return;

    socket.emit("join-chat", resolvedChatId);
    const handleIncomingMessage = (message) => {
      const incomingChatId = message?.identity?.chatId;
      if (String(incomingChatId || "") !== String(resolvedChatId)) return;
      dispatch(pushIncomingMessage(message));
      dispatch(markChatRead(resolvedChatId));
    };

    const handleMessageEdited = (message) => {
      const incomingChatId = message?.identity?.chatId;
      if (String(incomingChatId || "") !== String(resolvedChatId)) return;
      dispatch(setMessageEdited(message));
    };

    const handleMessageDeleted = (payload) => {
      if (String(payload?.chatId || "") !== String(resolvedChatId)) return;
      dispatch(setMessageDeleted({ messageId: payload?.messageId }));
    };

    const handleChatRead = (payload) => {
      if (String(payload?.chatId || "") !== String(resolvedChatId)) return;
      dispatch(markMessagesReadByUser(payload));
    };

    const handleMessageReactionUpdated = (payload) => {
      if (String(payload?.chatId || "") !== String(resolvedChatId)) return;
      const messageId = payload?.messageId;
      if (!messageId) return;
      dispatch(
        setMessageReactions({
          messageId,
          reactions: Array.isArray(payload?.reactions) ? payload.reactions : [],
        }),
      );
    };

    const handleUserStatus = (payload) => {
      const userId = normalizeId(payload?.userId);
      if (!userId) return;
      setPresenceMap((prev) => ({
        ...prev,
        [userId]: payload?.onlineStatus || "offline",
      }));
    };

    const handleChatTyping = (payload) => {
      if (String(payload?.chatId || "") !== String(resolvedChatId)) return;
      const userId = normalizeId(payload?.userId);
      if (!userId || userId === normalizeId(currentUser?._id)) return;
      setTypingMap((prev) => ({
        ...prev,
        [userId]: Boolean(payload?.isTyping),
      }));
    };

    socket.on("new-message", handleIncomingMessage);
    socket.on("chat-read", handleChatRead);
    socket.on("message-reaction-updated", handleMessageReactionUpdated);
    socket.on("message-edited", handleMessageEdited);
    socket.on("message-deleted", handleMessageDeleted);
    socket.on("user-status", handleUserStatus);
    socket.on("chat-typing", handleChatTyping);
    return () => {
      socket.off("new-message", handleIncomingMessage);
      socket.off("chat-read", handleChatRead);
      socket.off("message-reaction-updated", handleMessageReactionUpdated);
      socket.off("message-edited", handleMessageEdited);
      socket.off("message-deleted", handleMessageDeleted);
      socket.off("user-status", handleUserStatus);
      socket.off("chat-typing", handleChatTyping);
    };
  }, [dispatch, resolvedChatId, currentUser?._id, isDiscussionMode]);

  useEffect(() => {
    const socket = socketRef.current;
    if (
      !socket ||
      !resolvedChatId ||
      !currentUser?._id ||
      isDiscussionMode
    ) {
      return;
    }
    const isTyping = Boolean(draft.trim());
    socket.emit("typing", { chatId: resolvedChatId, isTyping });

    if (!isTyping) return;
    const timer = window.setTimeout(() => {
      socket.emit("typing", { chatId: resolvedChatId, isTyping: false });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [draft, resolvedChatId, currentUser?._id, isDiscussionMode]);

  const handleSend = async () => {
    const text = draft.trim();
    if (!text) return;

    if (!resolvedChatId) {
      toast.error("Open a valid chat before sending messages.");
      return;
    }

    const senderId = currentUser?._id || null;
    if (!senderId) {
      toast.error("Unable to resolve current user.");
      return;
    }

    if (isDiscussionMode) {
      const request = replyTarget?.discussionCommentId
        ? replyToPostComment({
            channelId: discussion.channelId,
            postId: discussion.postId,
            commentId: replyTarget.discussionCommentId,
            text,
          })
        : addCommentToPost({
            channelId: discussion.channelId,
            postId: discussion.postId,
            text,
          });
      const result = await dispatch(request);
      if (
        addCommentToPost.rejected.match(result) ||
        replyToPostComment.rejected.match(result)
      ) {
        toast.error(
          result.payload?.err ||
            result.payload?.message ||
            "Failed to post comment",
        );
        return;
      }
      setDraft("");
      setReplyTarget(null);
      dispatch(
        getMessages({
          chatId: resolvedChatId,
          params: {
            discussionChannelId: discussion.channelId,
            discussionPostId: discussion.postId,
          },
        }),
      );
      return;
    }

    const result = await dispatch(
      sendMessage({
        chatId: resolvedChatId,
        payload: {
          text,
          replyToMessageId: replyTarget?._id || null,
          topicId:
            groupViewMode === "topic" && selectedTopicId
              ? selectedTopicId
              : null,
        },
      }),
    );

    if (sendMessage.rejected.match(result)) {
      toast.error(
        result.payload?.err ||
          result.payload?.message ||
          "Failed to send message",
      );
      return;
    }

    if (typeof onSend === "function") {
      onSend({
        chatId: resolvedChatId,
        text,
        replyToMessageId: replyTarget?._id || null,
      });
    }
    setDraft("");
    setReplyTarget(null);
  };

  const handleInsertEmoji = (emoji) => {
    const input = composerInputRef.current;
    const start = input?.selectionStart ?? draft.length;
    const end = input?.selectionEnd ?? start;
    const nextDraft = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`;
    setDraft(nextDraft);
    setShowEmojiPicker(false);
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  const handleAttach = async (event) => {
    const file = event.target.files?.[0] || null;
    if (!file) return;

    if (typeof onAttach === "function") {
      onAttach(file);
      event.target.value = "";
      return;
    }

    if (!resolvedChatId) {
      toast.error("Open a valid chat before sending media.");
      event.target.value = "";
      return;
    }

    const formData = new FormData();
    formData.append("media", file);
    if (draft.trim()) {
      formData.append("text", draft.trim());
    }
    if (replyTarget?._id) {
      formData.append("replyToMessageId", replyTarget._id);
    }
    if (groupViewMode === "topic" && selectedTopicId) {
      formData.append("topicId", selectedTopicId);
    }

    const result = await dispatch(
      sendMediaMessage({
        chatId: resolvedChatId,
        formData,
      }),
    );

    if (sendMediaMessage.rejected.match(result)) {
      toast.error(
        result.payload?.err ||
          result.payload?.message ||
          "Failed to send media",
      );
      event.target.value = "";
      return;
    }

    setDraft("");
    setReplyTarget(null);
    event.target.value = "";
  };

  const participants = Array.isArray(activeChat?.participants)
    ? activeChat.participants
    : [];
  const otherParticipant = participants.find(
    (p) => normalizeId(p?._id || p) !== normalizeId(currentUser?._id),
  );
  const otherName = otherParticipant
    ? `${otherParticipant?.identity?.firstName || ""} ${otherParticipant?.identity?.lastName || ""}`.trim() ||
      otherParticipant?.identity?.username ||
      "Unknown user"
    : title;
  const otherProfile = resolveProfileUrl(
    otherParticipant?.identity?.profileUrl,
  );
  const otherStatus =
    presenceMap[normalizeId(otherParticipant?._id)] ||
    otherParticipant?.AccountStatus?.onlineStatus ||
    "offline";
  const isGroupChat = activeChat?.type === "group";
  const activeGroup =
    normalizeId(currentGroup?._id) === normalizeId(resolvedGroupId)
      ? currentGroup
      : typeof activeChat?.groupId === "object"
        ? activeChat.groupId
        : null;
  const groupOwnerId = normalizeId(activeGroup?.members?.ownerId);
  const groupAdminIds = (activeGroup?.members?.admins || []).map(normalizeId);
  const isGroupOwner = Boolean(groupOwnerId && groupOwnerId === normalizeId(currentUser?._id));
  const canManageGroup = isGroupOwner || groupAdminIds.includes(normalizeId(currentUser?._id));
  const canAddGroupMembers = canManageGroup;
  const typingUsers = Object.entries(typingMap)
    .filter(([, isTyping]) => Boolean(isTyping))
    .map(([userId]) => userId);
  const subtitleText = isDiscussionMode
    ? "Channel post discussion"
    : typingUsers.length
    ? "typing..."
    : isGroupChat
      ? `${activeGroup?.members?.members?.length || 0} members`
      : otherStatus || "offline";
  const headerTitle = isGroupChat
    ? activeGroup?.basicInfo?.groupName || title
    : otherName;
  const headerAvatar = isGroupChat
    ? resolveProfileUrl(activeGroup?.basicInfo?.groupPhoto)
    : otherProfile;
  const otherPhone = otherParticipant?.identity?.phoneNumber || "";
  const phonePrivacy =
    otherParticipant?.privacySettings?.privacyPhoneNumber || "contacts";
  const otherEmojiStatus = otherParticipant?.identity?.emojiStatus || "";
  const otherIsPremium = Boolean(otherParticipant?.AccountStatus?.isPremium);
  const otherChannelUsername =
    otherParticipant?.identity?.personalChannelUsername || "";
  const otherBio = otherParticipant?.identity?.Bio || "";
  const isPhoneVisibleToViewer = phonePrivacy === "everyone";
  const isMutedForViewer = Boolean(
    activeChat?.viewerState?.isMuted ?? activeChat?.isMuted,
  );

  const isNearBottom = () => {
    const container = messageListRef.current;
    if (!container) return true;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    return distanceFromBottom < 120;
  };

  const scrollToBottom = () => {
    const container = messageListRef.current;
    if (!container) return;
    container.scrollTop = container.scrollHeight;
  };

  useEffect(() => {
    scrollToBottom();
  }, [resolvedChatId]);

  useEffect(() => {
    if (isNearBottom()) {
      scrollToBottom();
    }
  }, [renderedMessages, searchTerm]);

  useEffect(() => {
    const input = composerInputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
  }, [draft]);

  const formatLastSeen = () => {
    const lastSeenPrivacy = otherParticipant?.privacySettings?.privacyLastSeen;
    if (lastSeenPrivacy === "nobody") return "Last seen hidden";
    if (otherStatus === "online") return "Online";
    const lastSeenAt = otherParticipant?.AccountStatus?.lastSeenAt;
    if (!lastSeenAt) return "Recently";
    const diffMs = Date.now() - new Date(lastSeenAt).getTime();
    const oneDay = 24 * 60 * 60 * 1000;
    if (diffMs < oneDay) return "Recently";
    if (diffMs < 7 * oneDay) return "Within a week";
    return "Long time ago";
  };

  const sharedWithUser = useMemo(() => {
    const docs = [];
    const links = [];
    const media = [];
    const audio = [];

    (renderedMessages || []).forEach((message) => {
      const text = String(message?.content?.text || "");
      const mediaURL = String(message?.content?.mediaURL || "");
      const contentType = String(
        message?.content?.ContentType || "",
      ).toLowerCase();
      const fileName = String(message?.content?.fileName || "");

      if (/https?:\/\/[^\s]+/i.test(text))
        links.push({ id: message?._id, text });
      if (contentType === "image" || contentType === "video") {
        media.push({ id: message?._id, mediaURL, text });
      } else if (contentType === "audio" || contentType === "voice") {
        audio.push({ id: message?._id, fileName, mediaURL });
      } else if (contentType === "file") {
        docs.push({ id: message?._id, fileName, mediaURL });
      }
    });

    return { media, docs, links, audio };
  }, [renderedMessages]);

  const groupsInCommon = useMemo(() => {
    const otherId = normalizeId(otherParticipant?._id);
    if (!otherId) return [];
    return (groups || []).filter((group) =>
      (group?.members?.members || []).some((id) => normalizeId(id) === otherId),
    );
  }, [groups, otherParticipant?._id]);

  const filteredMessages = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return renderedMessages;

    return (renderedMessages || []).filter((message) => {
      const senderId = message?.identity?.senderId;
      const senderObject =
        typeof senderId === "object" && senderId !== null ? senderId : null;
      const senderName = senderObject
        ? `${senderObject?.identity?.firstName || ""} ${senderObject?.identity?.lastName || ""}`.trim() ||
          senderObject?.identity?.username ||
          ""
        : "";
      const text = String(message?.content?.text || "").toLowerCase();
      const media = String(message?.content?.mediaURL || "").toLowerCase();
      return (
        text.includes(query) ||
        senderName.toLowerCase().includes(query) ||
        media.includes(query)
      );
    });
  }, [renderedMessages, searchTerm]);

  const handleOpenProfile = () => {
    if (isGroupChat && resolvedGroupId) {
      setShowGroupSettings(true);
      return;
    }
    setShowProfilePanel(true);
  };

  const handleToggleSearch = () => {
    setShowSearchBar((prev) => !prev);
  };

  const handleMenuAction = (action) => {
    if (action === "profile" || action === "group-settings" || action === "manage-members" || action === "add-members" || action === "group-permissions") handleOpenProfile();
    if (action === "search") setShowSearchBar(true);
    if (action === "markRead" && resolvedChatId) {
      dispatch(markChatRead(resolvedChatId));
    }
    if (action === "mute" && resolvedChatId) {
      dispatch(
        updateChatSettings({
          chatId: resolvedChatId,
          payload: { isMuted: !isMutedForViewer },
        }),
      );
    }
    if (action === "leave-group" && resolvedGroupId) {
      if (!window.confirm("Leave this group?")) return;
      dispatch(leaveGroup(resolvedGroupId)).unwrap().then(() => navigate("/home", { replace: true })).catch((error) => toast.error(error?.err || error?.message || "Could not leave this group."));
    }
    if (action === "delete-group" && resolvedGroupId && isGroupOwner) {
      if (!window.confirm("Delete this group? This action cannot be undone.")) return;
      dispatch(deleteGroup(resolvedGroupId)).unwrap().then(() => navigate("/home", { replace: true })).catch((error) => toast.error(error?.err || error?.message || "Could not delete this group."));
    }
    if (action === "group-invite" && resolvedGroupId && canManageGroup) {
      dispatch(getGroupInviteLink(resolvedGroupId)).unwrap().then(async (result) => {
        if (!result?.inviteLink || !navigator.clipboard?.writeText) throw new Error("Invite link is unavailable.");
        await navigator.clipboard.writeText(result.inviteLink);
        toast.success("Invite link copied");
      }).catch((error) => toast.error(error?.err || error?.message || "Could not copy the invite link."));
    }
  };

  const handleReactMessage = async (message, emoji) => {
    if (!resolvedChatId || !message?._id || !emoji || !currentUser?._id) return;
    const messageId = message._id;
    const previousReactions = Array.isArray(message?.reactions)
      ? message.reactions
      : [];
    const nextReactions = applyOptimisticReaction(
      previousReactions,
      emoji,
      currentUser._id,
    );

    dispatch(setMessageReactions({ messageId, reactions: nextReactions }));
    setReactionBusyMap((prev) => ({ ...prev, [messageId]: true }));

    try {
      const result = await dispatch(
        reactToMessage({
          chatId: resolvedChatId,
          messageId,
          payload: { emoji },
        }),
      );
      if (reactToMessage.rejected.match(result)) {
        dispatch(
          setMessageReactions({ messageId, reactions: previousReactions }),
        );
        toast.error(
          result.payload?.err ||
            result.payload?.message ||
            "Failed to update reaction",
        );
      }
    } finally {
      setReactionBusyMap((prev) => ({ ...prev, [messageId]: false }));
    }
  };

  const handleOpenMessageContextMenu = (message) => {
    setContextMenuMessage(message);
    setIsContextMenuOpen(true);
  };

  const handleEditMessage = (message) => {
    setEditingMessageId(message?._id);
    setEditingText(message?.content?.text || "");
    setIsContextMenuOpen(false);
  };

  const handleSaveEdit = async () => {
    if (!resolvedChatId || !editingMessageId || !editingText.trim()) return;
    const result = await dispatch(
      editMessage({
        chatId: resolvedChatId,
        messageId: editingMessageId,
        payload: { text: editingText.trim() },
      }),
    );
    if (editMessage.fulfilled.match(result)) {
      toast.success("Message edited");
      setEditingMessageId(null);
      setEditingText("");
    } else {
      toast.error(
        result.payload?.err ||
          result.payload?.message ||
          "Failed to edit message",
      );
    }
  };

  const handleDeleteMessage = async (message) => {
    if (!resolvedChatId || !message?._id) return;
    if (!window.confirm("Delete this message?")) return;
    const result = await dispatch(
      deleteMessage({ chatId: resolvedChatId, messageId: message._id }),
    );
    if (deleteMessage.fulfilled.match(result)) {
      dispatch(setMessageDeleted({ messageId: message._id }));
      toast.success("Message deleted");
      setIsContextMenuOpen(false);
    } else {
      toast.error(
        result.payload?.err ||
          result.payload?.message ||
          "Failed to delete message",
      );
    }
  };

  const handleOpenForwardModal = () => {
    if (!resolvedChatId || !contextMenuMessage?._id) return;
    setForwardDestinationSearch("");
    setShowForwardModal(true);
    dispatch(listChats({ limit: 50, force: true }));
  };

  const handleForwardMessage = async (destinationChat) => {
    if (!resolvedChatId || !contextMenuMessage?._id || !destinationChat?._id) {
      return;
    }
    setForwardingToChatId(destinationChat._id);
    const result = await dispatch(
      forwardMessage({
        chatId: resolvedChatId,
        messageId: contextMenuMessage._id,
        destination: {
          id: destinationChat._id,
          type: destinationChat.type === "group" ? "group" : "chat",
        },
      }),
    );
    setForwardingToChatId("");
    if (forwardMessage.fulfilled.match(result)) {
      toast.success("Message forwarded");
      setShowForwardModal(false);
      setContextMenuMessage(null);
    } else {
      toast.error(
        result.payload?.err ||
          result.payload?.message ||
          "Could not forward this message",
      );
    }
  };

  return (
    <div
      className={`flex ${isEmbedded ? "h-full min-h-0" : "h-[100dvh] min-h-0"} w-full flex-col overflow-hidden bg-[var(--primary-color)]`}
    >
      {!isDiscussionMode && <MessageContextMenu
        isOpen={isContextMenuOpen}
        onClose={() => setIsContextMenuOpen(false)}
        message={contextMenuMessage}
        canEdit={
          contextMenuMessage &&
          normalizeId(contextMenuMessage?.identity?.senderId) ===
            normalizeId(currentUser?._id)
        }
        canDelete={
          contextMenuMessage &&
          normalizeId(contextMenuMessage?.identity?.senderId) ===
            normalizeId(currentUser?._id)
        }
        onEdit={() => handleEditMessage(contextMenuMessage)}
        onDelete={() => handleDeleteMessage(contextMenuMessage)}
        onCopy={() => {
          navigator.clipboard.writeText(
            contextMenuMessage?.content?.text || "",
          );
          toast.success("Text copied");
        }}
        onReply={() =>
          setReplyTarget({
            _id: contextMenuMessage?._id,
            text: contextMenuMessage?.content?.text || "Media message",
            sender: "User",
          })
        }
        onReact={(emoji) =>
          handleReactMessage(contextMenuMessage, emoji)
        }
        onForward={handleOpenForwardModal}
        onPin={() => toast.info("Pin feature coming soon")}
        onShare={() => toast.info("Share feature coming soon")}
      />}
      <div className="relative z-30 shrink-0">
        <ConversationHeader
          title={headerTitle}
          subtitle={subtitleText}
          avatarUrl={headerAvatar}
          backPath="/home"
          onBackClick={onBack}
          onSearchClick={handleToggleSearch}
          menuItems={isDiscussionMode ? [] : isGroupChat ? [
            { id: "profile", label: "Group information", icon: Info },
            ...(canAddGroupMembers ? [{ id: "add-members", label: "Add members", icon: UserPlus }] : []),
            ...(canManageGroup ? [
              { id: "manage-members", label: "Manage members", icon: Users },
              { id: "group-settings", label: "Group settings", icon: Settings },
              { id: "group-permissions", label: "Group permissions", icon: Settings },
              { id: "group-invite", label: "Copy invite link", icon: Link2 },
            ] : []),
            { id: "search", label: "Search messages" },
            { id: "markRead", label: "Mark as read" },
            { id: "mute", label: isMutedForViewer ? "Turn notifications on" : "Turn notifications off" },
            { id: "group-actions-divider", divider: true },
            { id: "leave-group", label: "Leave group", icon: LogOut, danger: true },
            ...(isGroupOwner ? [{ id: "delete-group", label: "Delete group", icon: Trash2, danger: true }] : []),
          ] : [
            { id: "profile", label: "View profile", icon: Info },
            { id: "search", label: "Search messages" },
            { id: "markRead", label: "Mark as read" },
            { id: "mute", label: isMutedForViewer ? "Turn notifications on" : "Turn notifications off" },
          ]}
          onMenuAction={handleMenuAction}
          className="sticky top-0 h-[68px] rounded-none border-x-0 border-t-0 bg-white/95 px-2 shadow-sm backdrop-blur sm:px-4"
        />
        {showSearchBar && (
          <div className="absolute inset-x-3 top-[calc(100%+0.5rem)] z-40 sm:inset-x-4">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search messages in this chat"
              className="w-full rounded-xl border border-[#6fa63a]/30 bg-white px-3 py-2 text-sm shadow-lg outline-none focus:border-[#4a7f4a]"
              autoFocus
            />
          </div>
        )}
      </div>

      {!isDiscussionMode && isGroupChat && currentGroup?.settings?.topicsEnabled && (
        <div className="shrink-0 border-b border-[#6fa63a]/15 bg-white/70 px-3 py-2 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await dispatch(
                  setGroupViewMode({
                    id: resolvedGroupId,
                    viewMode: "message",
                  }),
                );
                setGroupViewModeState("message");
              }}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                groupViewMode === "message"
                  ? "bg-[#4a7f4a] text-white"
                  : "border border-[#6fa63a]/25 bg-white text-[#2f5b2f]"
              }`}
            >
              Message View
            </button>
            <button
              type="button"
              onClick={async () => {
                await dispatch(
                  setGroupViewMode({
                    id: resolvedGroupId,
                    viewMode: "topic",
                  }),
                );
                setGroupViewModeState("topic");
              }}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                groupViewMode === "topic"
                  ? "bg-[#4a7f4a] text-white"
                  : "border border-[#6fa63a]/25 bg-white text-[#2f5b2f]"
              }`}
            >
              Topic View
            </button>
            {groupViewMode === "topic" && (
              <div className="flex min-w-0 gap-2 overflow-x-auto">
                {(groupTopics || []).map((topic) => (
                  <button
                    key={topic._id}
                    type="button"
                    onClick={() => setSelectedTopicId(topic._id)}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs ${
                      String(selectedTopicId) === String(topic._id)
                        ? "bg-[#4a7f4a] text-white"
                        : "border border-[#6fa63a]/25 bg-white text-[#2f5b2f]"
                    }`}
                  >
                    #{topic.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {!isDiscussionMode && typingUsers.length > 0 && !isGroupChat && (
        <div className="shrink-0 border-b border-[#6fa63a]/10 bg-[#f6faf2] px-4 py-1.5 text-xs text-[#355f35]">
          {otherName} is typing <span className="typing-dot" />
          <span className="typing-dot" />
          <span className="typing-dot" />
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col">
        <div
          ref={messageListRef}
          className="chat-wallpaper min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4 sm:px-6 lg:px-10"
        >
          {messagesStatus === "loading" && (
            <LoadingStream
              label="Loading messages"
              lines={3}
              className="rounded-2xl border border-[#6fa63a]/20 bg-white/75 p-3"
            />
          )}

          {messagesStatus !== "loading" && filteredMessages.length === 0 && (
            <p className="text-xs text-[rgba(23,3,3,0.6)]">
              {searchTerm.trim()
                ? "No messages found for this search."
                : "No messages yet. Start the conversation."}
            </p>
          )}

          {filteredMessages.map((message) => {
            const senderId = message?.identity?.senderId;
            const senderObject =
              typeof senderId === "object" && senderId !== null
                ? senderId
                : null;
            const senderName = senderObject
              ? `${senderObject?.identity?.firstName || ""} ${senderObject?.identity?.lastName || ""}`.trim() ||
                senderObject?.identity?.username ||
                "Unknown"
              : "Unknown";
            const senderProfile = resolveProfileUrl(
              senderObject?.identity?.profileUrl,
            );
            const senderNormalizedId = normalizeId(
              senderObject?._id || senderId,
            );
            const isOwn = senderNormalizedId === normalizeId(currentUser?._id);
            const text = message?.content?.text || "";
            const mediaURL = message?.content?.mediaURL || null;
            const mediaSrc = mediaURL
              ? resolveAssetUrl(mediaURL, "images")
              : null;
            const mediaIsVideo =
              typeof mediaURL === "string" &&
              /\.(mp4|webm|ogg|mov)$/i.test(mediaURL);
            const repliedToId = message?.Relations?.replyToMessageId || null;
            const repliedToMessage = repliedToId
              ? renderedMessages.find(
                  (m) => String(m?._id) === String(repliedToId),
                )
              : null;
            const repliedToText =
              repliedToMessage?.content?.text ||
              (repliedToMessage?.content?.mediaURL ? "Media message" : "");
            const readBy = Array.isArray(message?.state?.readBy)
              ? message.state.readBy.map((id) => normalizeId(id))
              : [];
            const readStatus =
              readBy.length > 1 ||
              readBy.some((id) => id !== senderNormalizedId)
                ? "Read"
                : "Unread";
            const messageReactions = Array.isArray(message?.reactions)
              ? message.reactions
              : [];
            const visibleMessageReactions = messageReactions.filter(
              (reaction) => Number(reaction?.count || 0) > 0,
            );
            const currentUserReaction =
              messageReactions.find((reaction) =>
                (reaction?.reactors || []).some(
                  (id) =>
                    String(id?._id || id) === String(currentUser?._id || ""),
                ),
              )?.emoji || null;

            return (
              <div
                key={message?._id || `${senderId}-${message?.createdAt}`}
                id={message?._id ? `message-${message._id}` : undefined}
                className={`message-row group/message flex items-end gap-2 ${isOwn ? "justify-end" : "justify-start"}`}
              >
                {!isOwn && (
                  <div className="mb-5 mt-1">
                    {senderProfile ? (
                      <img
                        src={senderProfile}
                        alt={senderName}
                        loading="lazy"
                        decoding="async"
                        className="h-8 w-8 rounded-full border border-[#6fa63a]/25 object-cover"
                      />
                    ) : (
                      <div className="flex h-8 w-8 items-center justify-center rounded-full border border-[#6fa63a]/25 bg-[#eaf4e2] text-[10px] font-semibold text-[#4a7f4a]">
                        {toInitials(senderName) || "U"}
                      </div>
                    )}
                  </div>
                )}
                <div
                  className={`flex min-w-0 flex-col ${
                    isOwn
                      ? "max-w-[88%] items-end"
                      : "max-w-[calc(100%-2.5rem)] items-start"
                  }`}
                >
                <div
                  onContextMenu={!isDiscussionMode ? (e) => {
                    e.preventDefault();
                    handleOpenMessageContextMenu(message);
                  } : undefined}
                  onTouchStart={!isDiscussionMode ? (e) => {
                    const touch = e.touches[0];
                    const startX = touch.clientX;
                    const startY = touch.clientY;
                    const longPressTimer = setTimeout(() => {
                      handleOpenMessageContextMenu(message);
                    }, 500);
                    const handleTouchEnd = () => {
                      clearTimeout(longPressTimer);
                      e.currentTarget?.removeEventListener(
                        "touchend",
                        handleTouchEnd,
                      );
                      e.currentTarget?.removeEventListener(
                        "touchmove",
                        handleTouchMove,
                      );
                    };
                    const handleTouchMove = (moveEvent) => {
                      const move = moveEvent.touches[0];
                      if (
                        Math.abs(move.clientX - startX) > 10 ||
                        Math.abs(move.clientY - startY) > 10
                      ) {
                        clearTimeout(longPressTimer);
                      }
                    };
                    e.currentTarget?.addEventListener(
                      "touchend",
                      handleTouchEnd,
                    );
                    e.currentTarget?.addEventListener(
                      "touchmove",
                      handleTouchMove,
                    );
                  } : undefined}
                  className={`group/bubble relative w-fit max-w-full rounded-2xl px-3 py-2 text-sm shadow-sm ${
                    isOwn
                      ? "rounded-br-sm bg-[var(--btn-color)] text-white"
                      : "rounded-bl-sm bg-white text-[rgba(23,3,3,0.87)]"
                  }`}
                >
                  {!isDiscussionMode && <button
                    type="button"
                    onClick={() => handleOpenMessageContextMenu(message)}
                    aria-label="Message actions"
                    className="absolute -right-2 -top-2 rounded-full border border-[#6fa63a]/20 bg-white/95 p-1 text-[#355f35] opacity-100 shadow-sm transition sm:opacity-0 sm:group-hover/message:opacity-100 sm:group-focus-within/message:opacity-100"
                  >
                    <MoreVertical size={14} />
                  </button>}
                  {editingMessageId === message?._id ? (
                    <div className="space-y-2">
                      <textarea
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        className="w-full rounded border border-[#6fa63a]/30 bg-white p-2 text-sm text-[rgba(23,3,3,0.87)] outline-none"
                        rows="2"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleSaveEdit}
                          className="flex-1 rounded bg-[#4a7f4a] px-2 py-1 text-xs text-white hover:bg-[#355f35]"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMessageId(null);
                            setEditingText("");
                          }}
                          className="flex-1 rounded border border-[#6fa63a]/30 px-2 py-1 text-xs hover:bg-[#f3f9ee]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {!isOwn && (
                        <p className="mb-1 text-xs font-semibold text-[#355f35]">
                          {senderName}
                        </p>
                      )}
                      {repliedToId && (
                        <div
                          className={`mb-1 rounded-lg border px-2 py-1 text-[11px] ${
                            isOwn
                              ? "border-white/30 bg-white/10 text-white/90"
                              : "border-[#6fa63a]/30 bg-[#f3f9ee] text-[rgba(23,3,3,0.75)]"
                          }`}
                        >
                          Replying to: {repliedToText || "Original message"}
                        </div>
                      )}
                      {message?.state?.isDeleted ? (
                        <p className="italic opacity-60">Message deleted</p>
                      ) : text ? (
                        <p className="break-words">{text}</p>
                      ) : (
                        <p className="break-words italic opacity-70">
                          (no text)
                        </p>
                      )}
                      {mediaSrc && !message?.state?.isDeleted && (
                        <div className="mt-2 overflow-hidden rounded-xl border border-black/10">
                          {mediaIsVideo ? (
                            <video
                              src={mediaSrc}
                              controls
                              className="max-h-72 w-full object-cover"
                            />
                          ) : (
                            <img
                              src={mediaSrc}
                              alt="media"
                              className="max-h-72 w-full object-cover"
                            />
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
                <div className="mt-1 flex items-center justify-end gap-2 px-1">
                  <button
                    type="button"
                    onClick={() =>
                      setReplyTarget({
                        _id: message?._id,
                        discussionCommentId:
                          message?.discussionCommentId || null,
                        text:
                          text || (mediaURL ? "Media message" : "(no text)"),
                        sender: senderName,
                      })
                    }
                    className="message-hover-action text-[10px] text-[#355f35] underline-offset-2 hover:underline"
                  >
                    Reply
                  </button>
                  {isOwn && (
                    <span className={`text-[10px] ${isOwn ? "text-[#4a7f4a]" : "text-[#355f35]"}`}>
                      {readStatus}
                    </span>
                  )}
                  <p
                    className="text-[10px] text-[rgba(23,3,3,0.52)]"
                  >
                    {formatTime(message?.createdAt)}
                  </p>
                </div>
                {visibleMessageReactions.length > 0 && (
                  <div className={`mt-1 flex flex-wrap gap-1.5 ${isOwn ? "justify-end" : "justify-start"}`}>
                    {visibleMessageReactions.map((reaction) => (
                      <span
                        key={`${message?._id}-${reaction?.emoji}`}
                        className="rounded-full border border-[#6fa63a]/30 bg-white/90 px-2 py-0.5 text-[10px] text-[#355f35] shadow-sm"
                      >
                        {reaction?.emoji} {Number(reaction?.count || 0)}
                      </span>
                    ))}
                  </div>
                )}
                {!isDiscussionMode && <div className={`message-reaction-toolbar mt-1 flex flex-wrap items-center gap-1 ${isOwn ? "justify-end" : "justify-start"}`}>
                  {QUICK_REACTIONS.map((emoji) => (
                    <button
                      key={`${message?._id}-${emoji}`}
                      type="button"
                      onClick={() => handleReactMessage(message, emoji)}
                      disabled={Boolean(reactionBusyMap[message?._id])}
                      className={`rounded-full border px-2 py-0.5 text-xs transition ${
                        currentUserReaction === emoji
                          ? "border-[#4a7f4a] bg-[#eef8e8] text-[#2f5b2f]"
                          : "border-[#6fa63a]/35 bg-white/90 text-[#355f35] hover:bg-[#eef8e8]"
                      } disabled:opacity-60`}
                    >
                      {emoji}
                    </button>
                  ))}
                  <Reaction
                    initial={currentUserReaction}
                    onSelect={(emoji) => handleReactMessage(message, emoji)}
                    triggerClassName="rounded-full border border-[#6fa63a]/35 bg-white/90 px-2 py-0.5 text-xs text-[#355f35]"
                    popupClassName="border-[#6fa63a]/35"
                  />
                </div>}
                </div>
              </div>
            );
          })}
        </div>

        <div className="relative shrink-0 border-t border-[#6fa63a]/20 bg-[#fbfdf9]/95 px-3 pt-2 shadow-[0_-4px_18px_rgba(47,91,47,0.06)] backdrop-blur sm:px-5 sm:pt-3">
          {replyTarget && (
            <div className="rounded-lg border border-[#6fa63a]/30 bg-white/80 px-3 py-2 text-xs">
              <div className="mb-1 flex items-center justify-between">
                <p className="font-semibold text-[#2f5b2f]">
                  Replying to {replyTarget.sender || "message"}
                </p>
                <button
                  type="button"
                  onClick={() => setReplyTarget(null)}
                  className="text-[10px] text-[rgba(23,3,3,0.62)] hover:text-[rgba(23,3,3,0.9)]"
                >
                  <X size={12} />
                </button>
              </div>
              <p className="truncate text-[rgba(23,3,3,0.75)]">
                {replyTarget.text}
              </p>
            </div>
          )}

          {showEmojiPicker && (
            <div className="absolute bottom-[calc(100%-0.25rem)] right-3 z-40 grid grid-cols-4 gap-1 rounded-2xl border border-[#6fa63a]/25 bg-white p-2 shadow-xl sm:right-5">
              {COMPOSER_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleInsertEmoji(emoji)}
                  className="grid h-10 w-10 place-items-center rounded-xl text-xl hover:bg-[#eef6e8]"
                  aria-label={`Insert ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
            <textarea
              ref={composerInputRef}
              name="message"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  handleSend();
                }
              }}
              placeholder={composerPlaceholder}
              rows={1}
              className="max-h-40 min-h-[42px] flex-1 resize-none rounded-2xl border border-[#6fa63a]/30 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-[#4a7f4a] focus:ring-2 focus:ring-[#6fa63a]/20"
            />

            <button
              type="button"
              onClick={() => setShowEmojiPicker((open) => !open)}
              aria-label="Toggle emoji picker"
              aria-expanded={showEmojiPicker}
              className={`grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full transition ${showEmojiPicker ? "bg-[#e4f1db] text-[#2f5b2f]" : "text-[#557451] hover:bg-[#eef6e8]"}`}
            >
              <Smile size={20} />
            </button>

            {!isDiscussionMode && <label className="grid h-[42px] w-[42px] shrink-0 cursor-pointer place-items-center rounded-full text-[#557451] transition hover:bg-[#eef6e8]">
              <FileBoxIcon size={19} />
              <input
                type="file"
                accept="image/*,video/*"
                name="media"
                className="hidden"
                onChange={handleAttach}
              />
            </label>}
            <button
              onClick={handleSend}
              type="button"
              aria-label="Send message"
              className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-[#4a7f4a] text-white shadow-sm transition hover:bg-[#3f6e3f]"
            >
              <Send size={18} />
            </button>
          </div>
        </div>
      </div>

      {showGroupSettings && isGroupChat && resolvedGroupId && (
        <AppModal
          title={title}
          description="Group information, members, permissions, and settings."
          onClose={() => setShowGroupSettings(false)}
          size="lg"
        >
          {canManageGroup ? (
            <GroupManagePanel groupId={resolvedGroupId} />
          ) : (
            <div className="space-y-3 rounded-2xl border border-[#6fa63a]/20 bg-white/80 p-4">
              <p className="text-lg font-semibold text-[#2f5b2f]">{headerTitle}</p>
              <p className="whitespace-pre-wrap text-sm leading-6 text-[var(--text-muted)]">{activeGroup?.basicInfo?.description || "No group description."}</p>
              <p className="text-xs text-[var(--text-muted)]">{activeGroup?.members?.members?.length || 0} members</p>
            </div>
          )}
        </AppModal>
      )}

      {showForwardModal && (
        <AppModal
          title="Forward message"
          description="Choose a conversation to send this message to."
          onClose={() => setShowForwardModal(false)}
        >
          <div className="space-y-3">
            <input
              type="search"
              value={forwardDestinationSearch}
              onChange={(event) =>
                setForwardDestinationSearch(event.target.value)
              }
              placeholder="Search conversations"
              aria-label="Search forwarding destinations"
              className="w-full rounded-xl border border-[#6fa63a]/30 bg-white px-3 py-2 text-sm outline-none focus:border-[#4a7f4a] focus:ring-2 focus:ring-[#6fa63a]/20"
            />
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {forwardTargets.map(({ chat, title }) => (
                <button
                  key={chat._id}
                  type="button"
                  disabled={Boolean(forwardingToChatId)}
                  onClick={() => handleForwardMessage(chat)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#6fa63a]/20 bg-white px-3 py-3 text-left transition hover:bg-[#f3f8ee] disabled:cursor-wait disabled:opacity-60"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-[#2f5b2f]">
                      {title}
                    </span>
                    <span className="block text-xs capitalize text-[var(--text-muted)]">
                      {chat.type} conversation
                    </span>
                  </span>
                  <Forward size={17} className="shrink-0 text-[#4a7f4a]" />
                </button>
              ))}
              {forwardTargets.length === 0 && (
                <p className="rounded-xl bg-white/70 px-3 py-6 text-center text-sm text-[var(--text-muted)]">
                  No matching conversations available.
                </p>
              )}
            </div>
          </div>
        </AppModal>
      )}

      {showProfilePanel && !isGroupChat && (
        <div className="fixed inset-0 z-[130]">
          <div
            className="absolute inset-0 bg-black/35"
            onClick={() => setShowProfilePanel(false)}
          />
          <aside className="absolute right-0 top-0 h-full w-full max-w-[340px] overflow-y-auto overscroll-contain border-l border-[#6fa63a]/25 bg-[var(--primary-color)] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[-10px_0_30px_rgba(0,0,0,0.15)]">
            <div className="mb-3 flex items-center justify-between rounded-xl border border-[#6fa63a]/20 bg-white/70 px-3 py-2">
              <p className="text-sm font-semibold text-[#2f5b2f]">Profile</p>
              <button
                type="button"
                onClick={() => setShowProfilePanel(false)}
                className="rounded-lg border border-[#6fa63a]/30 bg-white p-1 text-[#2f5b2f]"
              >
                <X size={14} />
              </button>
            </div>
            <div className="space-y-3 rounded-xl border border-[#6fa63a]/20 bg-white/80 p-4">
              <div className="mb-3 flex justify-center">
                {otherProfile ? (
                  <img
                    src={resolveProfileUrl(otherProfile)}
                    alt={otherName}
                    loading="lazy"
                    decoding="async"
                    className="h-28 w-28 rounded-full border border-[#6fa63a]/30 object-cover"
                  />
                ) : (
                  <div className="flex h-28 w-28 items-center justify-center rounded-full border border-[#6fa63a]/30 bg-[#eaf4e2] text-xl font-semibold text-[#4a7f4a]">
                    {toInitials(otherName) || "U"}
                  </div>
                )}
              </div>
              <p className="text-center text-base font-semibold text-[rgba(23,3,3,0.88)]">
                {otherName} {otherEmojiStatus}
                {otherIsPremium && (
                  <span className="ml-1 inline-block rounded-full bg-[#f7e7a8] px-1.5 py-0.5 text-[10px] font-semibold text-[#7a5a00]">
                    Premium
                  </span>
                )}
              </p>
              <p className="mt-1 text-center text-xs capitalize text-[rgba(23,3,3,0.62)]">
                {formatLastSeen()}
              </p>
              <div className="space-y-1 rounded-lg border border-[#6fa63a]/20 bg-[#f9fcf6] px-3 py-2 text-xs">
                <p className="font-semibold text-[rgba(23,3,3,0.82)]">
                  @{otherParticipant?.identity?.username || "unknown"}
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    const username = otherParticipant?.identity?.username || "";
                    if (!username || !navigator?.clipboard?.writeText) return;
                    await navigator.clipboard.writeText(`@${username}`);
                    toast.info("Username copied");
                  }}
                  className="rounded-md border border-[#6fa63a]/20 bg-white px-2 py-1 text-[10px] text-[#2f5b2f]"
                >
                  Copy username
                </button>
                <p className="text-[rgba(23,3,3,0.65)]">
                  Phone:{" "}
                  {isPhoneVisibleToViewer && otherPhone ? otherPhone : "Hidden"}
                </p>
                {otherBio ? (
                  <p className="text-[rgba(23,3,3,0.7)]">{otherBio}</p>
                ) : null}
              </div>
              {otherChannelUsername ? (
                <button
                  type="button"
                  className="w-full rounded-lg border border-[#6fa63a]/25 bg-[#f9fcf6] px-3 py-2 text-left text-xs font-semibold text-[#2f5b2f]"
                >
                  View Channel: @{otherChannelUsername}
                </button>
              ) : null}

              <div className="grid grid-cols-4 gap-1 rounded-lg border border-[#6fa63a]/20 bg-[#f9fcf6] p-1">
                {[
                  { id: "media", label: "Media" },
                  { id: "files", label: "Files" },
                  { id: "links", label: "Links" },
                  { id: "groups", label: "Groups" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setProfileTab(tab.id)}
                    className={`rounded-md px-2 py-1 text-[10px] ${
                      profileTab === tab.id
                        ? "bg-[#4a7f4a] text-white"
                        : "text-[#2f5b2f]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-[#6fa63a]/20 bg-[#f9fcf6] p-2 text-xs">
                {profileTab === "media" &&
                  (sharedWithUser.media.length === 0 ? (
                    <p className="text-[rgba(23,3,3,0.62)]">No shared media.</p>
                  ) : (
                    sharedWithUser.media.slice(0, 20).map((item) => (
                      <p key={item.id} className="truncate">
                        {item.mediaURL || item.text || "Media"}
                      </p>
                    ))
                  ))}
                {profileTab === "files" &&
                  (sharedWithUser.docs.length === 0 ? (
                    <p className="text-[rgba(23,3,3,0.62)]">No shared files.</p>
                  ) : (
                    sharedWithUser.docs.slice(0, 20).map((item) => (
                      <p key={item.id} className="truncate">
                        {item.fileName || item.mediaURL || "File"}
                      </p>
                    ))
                  ))}
                {profileTab === "links" &&
                  (sharedWithUser.links.length === 0 ? (
                    <p className="text-[rgba(23,3,3,0.62)]">No shared links.</p>
                  ) : (
                    sharedWithUser.links.slice(0, 20).map((item) => (
                      <p key={item.id} className="truncate">
                        {item.text}
                      </p>
                    ))
                  ))}
                {profileTab === "groups" &&
                  (groupsInCommon.length === 0 ? (
                    <p className="text-[rgba(23,3,3,0.62)]">
                      No groups in common.
                    </p>
                  ) : (
                    groupsInCommon.slice(0, 20).map((group) => (
                      <p key={group?._id} className="truncate">
                        {group?.basicInfo?.name || "Group"}
                      </p>
                    ))
                  ))}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
export default Chat;
