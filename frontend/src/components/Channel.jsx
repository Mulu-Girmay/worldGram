import React, { useEffect, useState, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Bell, BellOff, FileBoxIcon, Info, Link2, Pencil, SendHorizontal, Settings, Share2, Trash2, Users, X } from "lucide-react";
import ConversationHeader from "./ConversationHeader";
import AppModal from "./AppModal";
import { io } from "socket.io-client";
import { useDispatch, useSelector } from "react-redux";
import {
  getChannelPosts,
  addPost,
  editPost,
  deletePost,
  pinPost,
  unpinPost,
  addView,
  reactToPost,
  forwardPost,
  openPostDiscussion,
} from "../Redux/postRedux/postThunk";
import { useToast } from "./ToastProvider";
import {
  selectPosts,
  selectChannelPostSettings,
  selectPostsStatus,
  selectPostsNextCursor,
} from "../Redux/postRedux/postSelector";
import {
  myChannel,
  listChannel,
  getChannelUnreadCount,
  deleteChannel,
  findChannel,
  subscribeChannel,
  unsubscribeChannel,
  updateChannel,
  muteChannel,
  unmuteChannel,
  addAdmin,
  removeAdmin,
  updateAdminPermissions,
  getChannelInviteLink,
  getChannelRecentActions,
  getChannelAnalytics,
  suggestPost,
} from "../Redux/channelRedux/channelThunk";
import { listGroups } from "../Redux/groupRedux/groupThunk";
import { selectGroups } from "../Redux/groupRedux/groupSelector";
import { resolveMediaUrl } from "../utils/media";
import { SOCKET_BASE_URL } from "../utils/socket";
import {
  selectCurrentChannel,
  selectMyChannels,
  selectMyChannelsStatus,
  selectSubscribeStatus,
  selectUnsubscribeStatus,
  selectChannelMuteStatus,
  selectChannelUnmuteStatus,
  selectAddAdminStatus,
  selectRemoveAdminStatus,
  selectAdminPermissionsStatus,
  selectChannelRecentActions,
  selectChannelRecentActionsStatus,
  selectChannelAnalyticsForId,
  selectChannelAnalyticsStatus,
  selectSuggestPostStatus,
  selectChannelError,
  selectLastMessage,
} from "../Redux/channelRedux/channelSelector";
import { selectUser } from "../Redux/userRedux/authSelector";
import ChannelPostCard from "./ChannelPostCard";
import LoadingStream from "./LoadingStream";

const Channel = ({ onBack, onOpenDiscussion }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const {
    success: toastSuccess,
    error: toastError,
    info: toastInfo,
  } = useToast();
  const currentChannel = useSelector(selectCurrentChannel);
  const routeChannelId = new URLSearchParams(location.search).get("channelId");
  const groups = useSelector(selectGroups);
  const groupsStatus = useSelector((state) => state.group?.groupsStatus);
  const groupsError = useSelector((state) => state.group?.error);
  const myChannels = useSelector(selectMyChannels);
  const myChannelsStatus = useSelector(selectMyChannelsStatus);
  const subscribeStatus = useSelector(selectSubscribeStatus);
  const unsubscribeStatus = useSelector(selectUnsubscribeStatus);
  const muteStatus = useSelector(selectChannelMuteStatus);
  const unmuteStatus = useSelector(selectChannelUnmuteStatus);
  const addAdminStatus = useSelector(selectAddAdminStatus);
  const removeAdminStatus = useSelector(selectRemoveAdminStatus);
  const adminPermissionsStatus = useSelector(selectAdminPermissionsStatus);
  const recentActions = useSelector(selectChannelRecentActions);
  const recentActionsStatus = useSelector(selectChannelRecentActionsStatus);
  const analyticsStatus = useSelector(selectChannelAnalyticsStatus);
  const channelError = useSelector(selectChannelError);
  const channelLastMessage = useSelector(selectLastMessage);
  const posts = useSelector(selectPosts);
  const channelPostSettings = useSelector(selectChannelPostSettings);
  const postsStatus = useSelector(selectPostsStatus);
  const postsNextCursor = useSelector(selectPostsNextCursor);
  const user = useSelector(selectUser);

  useEffect(() => {
    if (routeChannelId && String(currentChannel?._id || "") !== routeChannelId) {
      dispatch(findChannel(routeChannelId));
    }
  }, [currentChannel?._id, dispatch, routeChannelId]);
  const analytics = useSelector((state) =>
    selectChannelAnalyticsForId(state, currentChannel?._id),
  );
  const suggestPostStatus = useSelector(selectSuggestPostStatus);
  const accessToken = useSelector((state) => state.auth?.accessToken || null);
  const socketRef = React.useRef(null);

  const [message, setMessage] = useState("");
  const [postSearch, setPostSearch] = useState("");
  const [showPostSearch, setShowPostSearch] = useState(false);
  const [channelDialog, setChannelDialog] = useState(null);
  const [editChannelForm, setEditChannelForm] = useState({ name: "", userName: "", description: "" });
  const [postError, setPostError] = useState("");
  const [signatureTitle, setSignatureTitle] = useState("");
  const [isSilentPost, setIsSilentPost] = useState(false);
  const [postSuggestion, setPostSuggestion] = useState("");
  const [mediaFile, setMediaFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [forwardModalOpen, setForwardModalOpen] = useState(false);
  const [forwardTargetPost, setForwardTargetPost] = useState(null);
  const [forwardSearch, setForwardSearch] = useState("");
  const [selectedForwardChannelId, setSelectedForwardChannelId] = useState("");
  const [forwardSubmitting, setForwardSubmitting] = useState(false);
  const [forwardError, setForwardError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [postsLocal, setPostsLocal] = useState([]);
  const [showChannelSettings, setShowChannelSettings] = useState(false);
  const [adminToAdd, setAdminToAdd] = useState("");
  const [adminToRemove, setAdminToRemove] = useState("");
  const [permissionTargetUsername, setPermissionTargetUsername] = useState("");
  const [permissionForm, setPermissionForm] = useState({
    canPostMessages: true,
    canEditMessagesOfOthers: true,
    canDeleteMessages: true,
    canManageStories: false,
    canManageLivestreams: false,
    canAddAdmins: false,
  });
  const [channelActionFeedback, setChannelActionFeedback] = useState("");
  const [channelActionError, setChannelActionError] = useState("");
  const [inviteLinkBusy, setInviteLinkBusy] = useState(false);
  const [channelSettingsForm, setChannelSettingsForm] = useState({
    showAuthorSignatures: false,
    allowComments: true,
    discussionGroupId: "",
    allowSuggestedPosts: false,
    contentProtection: false,
    allowedReactions: "👍,❤️,🔥,😂,😍,😮",
  });
  useEffect(() => {
    if (currentChannel && currentChannel._id) {
      dispatch(
        getChannelPosts({
          channelId: currentChannel._id,
          params: { limit: 20 },
        }),
      );
    }
  }, [dispatch, currentChannel]);

  useEffect(() => {
    if (!showChannelSettings) return;
    dispatch(listGroups({ limit: 50, force: true }));
  }, [dispatch, showChannelSettings]);

  useEffect(() => {
    setPostsLocal(posts || []);
  }, [posts]);

  useEffect(() => {
    const socket = io(SOCKET_BASE_URL, {
      withCredentials: true,
      auth: accessToken ? { token: accessToken } : {},
    });
    socketRef.current = socket;
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [accessToken]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !currentChannel?._id) return;

    socket.emit("join-channel", currentChannel._id);

    const handleChannelPostReactionUpdated = (payload) => {
      if (
        String(payload?.channelId || "") !== String(currentChannel?._id || "")
      ) {
        return;
      }
      const postId = payload?.postId;
      if (!postId) return;
      setPostsLocal((prev) =>
        (prev || []).map((post) =>
          String(post?._id || "") === String(postId)
            ? {
                ...post,
                reactions: Array.isArray(payload?.reactions)
                  ? payload.reactions
                  : [],
              }
            : post,
        ),
      );
    };

    socket.on(
      "channel-post-reaction-updated",
      handleChannelPostReactionUpdated,
    );

    return () => {
      socket.off(
        "channel-post-reaction-updated",
        handleChannelPostReactionUpdated,
      );
    };
  }, [currentChannel?._id]);

  const isOwnerOrAdmin = React.useMemo(() => {
    if (!currentChannel || !user) return false;
    const ownerId = currentChannel?.ownership?.ownerId;
    const admins = currentChannel?.ownership?.admins || [];
    const uid = user._id || user.id || null;
    if (!uid) return false;
    const normalizedUid = String(uid);
    return (
      String(ownerId?._id || ownerId || "") === normalizedUid ||
      admins.some(
        (admin) => String(admin?._id || admin || "") === normalizedUid,
      )
    );
  }, [currentChannel, user]);

  const currentUserId = React.useMemo(
    () => (user?._id || user?.id || "").toString(),
    [user],
  );
  const eligibleDiscussionGroups = (groups || []).filter((group) => {
    const ownerId = group?.members?.ownerId?._id || group?.members?.ownerId;
    const admins = (group?.members?.admins || []).map(
      (admin) => admin?._id || admin,
    );
    return (
      String(ownerId || "") === currentUserId ||
      admins.some((adminId) => String(adminId || "") === currentUserId)
    );
  });
  const linkedDiscussionGroupId = String(
    currentChannel?.settings?.discussionGroupId?._id ||
      currentChannel?.settings?.discussionGroupId ||
      "",
  );

  const isSubscriber = React.useMemo(() => {
    if (!currentUserId) return false;
    const subscribers = (currentChannel?.audience?.subscribers || []).map(
      (id) => id.toString(),
    );
    return subscribers.includes(currentUserId);
  }, [currentChannel?.audience?.subscribers, currentUserId]);
  const isMuted = Boolean(currentChannel?.viewerState?.isMuted);

  const isSubscribing = subscribeStatus === "loading";
  const isUnsubscribing = unsubscribeStatus === "loading";
  const isMuting = muteStatus === "loading";
  const isUnmuting = unmuteStatus === "loading";
  const isAddingAdmin = addAdminStatus === "loading";
  const isRemovingAdmin = removeAdminStatus === "loading";
  const isUpdatingPermissions = adminPermissionsStatus === "loading";
  const isSuggestingPost = suggestPostStatus === "loading";
  const channelTitle = currentChannel?.basicInfo?.name || "Channel";
  const commentsEnabled = Boolean(
    channelPostSettings?.allowComments &&
      channelPostSettings?.hasDiscussionGroup,
  );
  const channelSubscriberCount = Number(
    currentChannel?.audience?.subscriberCount ??
      currentChannel?.audience?.subscribers?.length ??
      0,
  );

  useEffect(() => {
    if (!currentChannel?._id || !isOwnerOrAdmin) return;
    dispatch(
      getChannelRecentActions({
        id: currentChannel._id,
        params: { limit: 20 },
      }),
    );
    dispatch(getChannelAnalytics(currentChannel._id));
  }, [dispatch, currentChannel?._id, isOwnerOrAdmin]);

  const resolveMediaSrc = (media) => {
    if (!media) return null;
    if (typeof media === "string") {
      return resolveMediaUrl(media, "image");
    }
    if (Array.isArray(media) && media.length > 0) {
      const first = media[0];
      if (!first) return null;
      if (typeof first === "string") {
        return resolveMediaUrl(first, "image");
      }
      if (first.url) {
        return resolveMediaUrl(first.url, "image");
      }
      if (first.filename) {
        return resolveMediaUrl(first.filename, "image");
      }
    }
    if (media.url) {
      return resolveMediaUrl(media.url, "image");
    }
    return null;
  };

  const channelAvatar = resolveMediaSrc(
    currentChannel?.basicInfo?.photo || currentChannel?.basicInfo?.channelPhoto,
  );

  const refreshPosts = () => {
    if (!currentChannel || !currentChannel._id) return;
    dispatch(
      getChannelPosts({ channelId: currentChannel._id, params: { limit: 20 } }),
    );
  };

  const handleLoadMorePosts = async () => {
    if (!currentChannel?._id || !postsNextCursor || loadingMore) return;

    try {
      setLoadingMore(true);
      await dispatch(
        getChannelPosts({
          channelId: currentChannel._id,
          params: { limit: 20, cursor: postsNextCursor },
        }),
      ).unwrap();
    } catch (err) {
      console.error("Load more posts error:", err);
    } finally {
      setLoadingMore(false);
    }
  };

  const refreshCurrentChannel = useCallback(() => {
    if (!currentChannel?._id) return;
    dispatch(findChannel(currentChannel._id));
  }, [dispatch, currentChannel?._id]);

  const handleSubscribe = async () => {
    if (!currentChannel?._id) return;
    try {
      setChannelActionError("");
      const result = await dispatch(
        subscribeChannel(currentChannel._id),
      ).unwrap();
      setChannelActionFeedback(result?.message || "Subscribed");
      refreshCurrentChannel();
    } catch (err) {
      setChannelActionError(
        err?.err || err?.message || "Failed to subscribe to this channel.",
      );
    }
  };

  const handleUnsubscribe = async () => {
    if (!currentChannel?._id) return;
    try {
      setChannelActionError("");
      const result = await dispatch(
        unsubscribeChannel(currentChannel._id),
      ).unwrap();
      setChannelActionFeedback(result?.message || "Unsubscribed");
      refreshCurrentChannel();
    } catch (err) {
      setChannelActionError(
        err?.err || err?.message || "Failed to unsubscribe from this channel.",
      );
    }
  };
  const handleMuteToggle = async () => {
    if (!currentChannel?._id) return;
    try {
      setChannelActionError("");
      const action = isMuted ? unmuteChannel : muteChannel;
      const result = await dispatch(action(currentChannel._id)).unwrap();
      setChannelActionFeedback(
        result?.message || (isMuted ? "Channel unmuted" : "Channel muted"),
      );
      refreshCurrentChannel();
    } catch (err) {
      setChannelActionError(
        err?.err || err?.message || "Failed to update mute state.",
      );
    }
  };

  const handleAddAdmin = async (e) => {
    e.preventDefault();
    if (!currentChannel?._id || !adminToAdd.trim()) return;
    try {
      setChannelActionError("");
      const result = await dispatch(
        addAdmin({
          id: currentChannel._id,
          payload: { newAdminUsername: adminToAdd.trim() },
        }),
      ).unwrap();
      setChannelActionFeedback(result?.message || "Admin added");
      setAdminToAdd("");
      refreshCurrentChannel();
      dispatch(myChannel());
    } catch (err) {
      setChannelActionError(
        err?.err || err?.message || "Failed to add admin to this channel.",
      );
    }
  };
  const handleSaveAdminPermissions = async (e) => {
    e.preventDefault();
    if (!currentChannel?._id || !permissionTargetUsername.trim()) return;
    try {
      setChannelActionError("");
      const result = await dispatch(
        updateAdminPermissions({
          id: currentChannel._id,
          payload: {
            adminUsername: permissionTargetUsername.trim(),
            permissions: permissionForm,
          },
        }),
      ).unwrap();
      setChannelActionFeedback(result?.message || "Admin permissions updated");
      setPermissionTargetUsername("");
      refreshCurrentChannel();
      dispatch(
        getChannelRecentActions({
          id: currentChannel._id,
          params: { limit: 20 },
        }),
      );
    } catch (err) {
      setChannelActionError(
        err?.err || err?.message || "Failed to update admin permissions.",
      );
    }
  };
  const handleSuggestPost = async (e) => {
    e.preventDefault();
    if (!currentChannel?._id || !postSuggestion.trim()) return;
    try {
      setChannelActionError("");
      const result = await dispatch(
        suggestPost({ id: currentChannel._id, text: postSuggestion.trim() }),
      ).unwrap();
      setChannelActionFeedback(result?.message || "Suggestion submitted");
      setPostSuggestion("");
    } catch (err) {
      setChannelActionError(
        err?.err || err?.message || "Failed to send post suggestion.",
      );
    }
  };

  const handleRemoveAdmin = async (e) => {
    e.preventDefault();
    if (!currentChannel?._id || !adminToRemove.trim()) return;
    try {
      setChannelActionError("");
      const result = await dispatch(
        removeAdmin({
          id: currentChannel._id,
          payload: { adminUsername: adminToRemove.trim() },
        }),
      ).unwrap();
      setChannelActionFeedback(result?.message || "Admin removed");
      setAdminToRemove("");
      refreshCurrentChannel();
      dispatch(myChannel());
    } catch (err) {
      setChannelActionError(
        err?.err || err?.message || "Failed to remove admin from this channel.",
      );
    }
  };

  const handleEditPost = async (post, textOverride) => {
    if (!currentChannel?._id || !post?._id) return;
    const nextText =
      typeof textOverride === "string" ? textOverride : post?.text || "";
    const newText = nextText.trim();
    if (!newText) {
      toastError("Post text cannot be empty");
      return;
    }
    const previousText = post?.text;
    setPostsLocal((prev) =>
      (prev || []).map((p) =>
        p._id === post._id ? { ...p, text: newText } : p,
      ),
    );
    const formData = new FormData();
    formData.append("text", newText);
    try {
      await dispatch(
        editPost({
          channelId: currentChannel._id,
          postId: post._id,
          formData,
        }),
      ).unwrap();
      refreshPosts();
    } catch (err) {
      setPostsLocal((prev) =>
        (prev || []).map((p) =>
          p._id === post._id ? { ...p, text: previousText } : p,
        ),
      );
      console.error("Edit post error:", err);
      toastError(err?.err || err?.message || "Failed to edit post");
    }
  };

  const handleDeletePost = async (post) => {
    if (!currentChannel?._id || !post?._id) return;
    if (!confirm("Delete this post?")) return;
    const previousPosts = postsLocal;
    setPostsLocal((prev) => (prev || []).filter((p) => p._id !== post._id));
    try {
      await dispatch(
        deletePost({
          channelId: currentChannel._id,
          postId: post._id,
        }),
      ).unwrap();
      refreshPosts();
    } catch (err) {
      setPostsLocal(previousPosts);
      console.error("Delete post error:", err);
      toastError(err?.err || err?.message || "Failed to delete post");
    }
  };

  const handleForwardPost = async (post) => {
    if (!currentChannel?._id || !post?._id) return;

    setForwardTargetPost(post);
    setForwardSearch("");
    setSelectedForwardChannelId("");
    setForwardError("");
    setForwardModalOpen(true);

    if (myChannelsStatus === "idle" || myChannelsStatus === "failed") {
      dispatch(myChannel());
    }
  };

  const closeForwardModal = () => {
    setForwardModalOpen(false);
    setForwardTargetPost(null);
    setForwardSearch("");
    setSelectedForwardChannelId("");
    setForwardError("");
  };

  const handleConfirmForward = async () => {
    if (!currentChannel?._id || !forwardTargetPost?._id) return;
    if (!selectedForwardChannelId) {
      setForwardError("Select a channel first.");
      return;
    }

    const previousForwardCount = forwardTargetPost?.forward?.count || 0;
    setPostsLocal((prev) =>
      (prev || []).map((p) =>
        p._id === forwardTargetPost._id
          ? {
              ...p,
              forward: {
                ...(p.forward || {}),
                count: previousForwardCount + 1,
              },
            }
          : p,
      ),
    );

    try {
      setForwardError("");
      setForwardSubmitting(true);
      await dispatch(
        forwardPost({
          channelId: currentChannel._id,
          postId: forwardTargetPost._id,
          destination: { type: "channel", id: selectedForwardChannelId },
        }),
      ).unwrap();
      closeForwardModal();
      toastSuccess("Forwarded successfully");
    } catch (err) {
      setPostsLocal((prev) =>
        (prev || []).map((p) =>
          p._id === forwardTargetPost._id
            ? {
                ...p,
                forward: { ...(p.forward || {}), count: previousForwardCount },
              }
            : p,
        ),
      );
      console.error("Forward error:", err);
      setForwardError(err?.err || err?.message || "Failed to forward post");
    } finally {
      setForwardSubmitting(false);
    }
  };

  const forwardChannels = React.useMemo(() => {
    const uid = user?._id || user?.id;
    if (!uid) return [];

    const list = (myChannels || []).filter((ch) => ch?._id);
    return list.filter((ch) => {
      if (ch._id === currentChannel?._id) return false;

      const ownerId = ch?.ownership?.ownerId?.toString?.();
      const adminIds = (ch?.ownership?.admins || []).map((a) => a.toString());
      return ownerId === uid.toString() || adminIds.includes(uid.toString());
    });
  }, [myChannels, currentChannel?._id, user]);

  const filteredForwardChannels = React.useMemo(() => {
    const q = forwardSearch.trim().toLowerCase();
    if (!q) return forwardChannels;

    return forwardChannels.filter((ch) => {
      const name = ch?.basicInfo?.name?.toLowerCase() || "";
      const userName = ch?.basicInfo?.userName?.toLowerCase() || "";
      return name.includes(q) || userName.includes(q);
    });
  }, [forwardChannels, forwardSearch]);

  const handlePinPost = async (post) => {
    if (!currentChannel?._id || !post?._id) return;
    const previousPinned = !!post.isPinned;
    setPostsLocal((prev) =>
      (prev || []).map((p) =>
        p._id === post._id ? { ...p, isPinned: !previousPinned } : p,
      ),
    );
    try {
      if (post.isPinned) {
        await dispatch(
          unpinPost({
            channelId: currentChannel._id,
            postId: post._id,
          }),
        ).unwrap();
      } else {
        await dispatch(
          pinPost({
            channelId: currentChannel._id,
            postId: post._id,
          }),
        ).unwrap();
      }
      refreshPosts();
    } catch (err) {
      setPostsLocal((prev) =>
        (prev || []).map((p) =>
          p._id === post._id ? { ...p, isPinned: previousPinned } : p,
        ),
      );
      console.error("Pin post error:", err);
      toastError(err?.err || err?.message || "Failed to update pin state");
    }
  };

  const handleCopyPost = (post) => {
    const deepLink = post?.deepLink;
    const valueToCopy = deepLink || post?.text || "";
    if (!valueToCopy) return;
    if (!navigator?.clipboard?.writeText) {
      toastError("Clipboard is not available in this browser.");
      return;
    }
    navigator.clipboard
      .writeText(valueToCopy)
      .then(() =>
        toastSuccess(deepLink ? "Post link copied" : "Post text copied"),
      )
      .catch(() => toastError("Failed to copy"));
  };

  const handleReactPost = async (post, emoji) => {
    if (!currentChannel || !currentChannel._id) return;
    if (!post?._id || !emoji) return;

    try {
      await dispatch(
        reactToPost({
          channelId: currentChannel._id,
          postId: post._id,
          emoji,
        }),
      ).unwrap();
    } catch (err) {
      console.error("React error:", err);
      toastError(err?.err || err?.message || "Failed to update reaction");
    }
  };

  const handleAddView = useCallback(
    async (post, userId) => {
      if (!userId || !currentChannel?._id) return;

      const result = await dispatch(
        addView({
          channelId: currentChannel._id,
          postId: post._id,
        }),
      );
      if (addView.fulfilled.match(result)) {
        dispatch(getChannelUnreadCount(currentChannel._id));
      }
    },
    [dispatch, currentChannel?._id],
  );

  const handleOpenDiscussion = async (post) => {
    if (!currentChannel?._id || !post?._id || !commentsEnabled) {
      toastInfo("Comments require an enabled discussion group.");
      return;
    }
    try {
      const thread = await dispatch(
        openPostDiscussion({
          channelId: currentChannel._id,
          postId: post._id,
        }),
      ).unwrap();
      const discussion = {
        channelId: currentChannel._id,
        postId: post._id,
        messageId: thread.messageId,
        groupName: thread.groupName,
      };
      if (onOpenDiscussion) {
        onOpenDiscussion({ chatId: thread.chatId, discussion });
      } else {
        navigate("/chat", {
          state: { chatId: thread.chatId, discussion },
        });
      }
    } catch (err) {
      toastError(err?.err || err?.message || "Failed to open discussion");
    }
  };

  const handleSharePost = (post) => {
    if (navigator.share) {
      navigator
        .share({ title: post.title || "Post", text: post.text || "" })
        .catch(() => toastInfo("Share canceled"));
    } else if (post?.text) {
      if (!navigator?.clipboard?.writeText) {
        toastError("Clipboard is not available in this browser.");
        return;
      }
      navigator.clipboard
        .writeText(post.text)
        .then(() => toastSuccess("Post copied for sharing"))
        .catch(() => toastError("Failed to copy post for sharing"));
    }
  };

  useEffect(() => {
    setChannelActionFeedback("");
    setChannelActionError("");
  }, [currentChannel?._id]);

  useEffect(() => {
    setShowChannelSettings(false);
    setChannelDialog(null);
    setShowPostSearch(false);
  }, [currentChannel?._id]);
  useEffect(() => {
    if (!currentChannel?._id) return;
    setChannelSettingsForm({
      showAuthorSignatures: Boolean(
        currentChannel?.settings?.showAuthorSignatures,
      ),
      allowComments: Boolean(
        currentChannel?.settings?.allowComments &&
          currentChannel?.settings?.discussionGroupId,
      ),
      discussionGroupId: String(
        currentChannel?.settings?.discussionGroupId?._id ||
          currentChannel?.settings?.discussionGroupId ||
          "",
      ),
      allowSuggestedPosts: Boolean(
        currentChannel?.settings?.allowSuggestedPosts,
      ),
      contentProtection: Boolean(currentChannel?.settings?.contentProtection),
      allowedReactions: Array.isArray(
        currentChannel?.settings?.allowedReactions,
      )
        ? currentChannel.settings.allowedReactions.join(",")
        : "👍,❤️,🔥,😂,😍,😮",
    });
  }, [
    currentChannel?._id,
    currentChannel?.settings?.allowComments,
    currentChannel?.settings?.discussionGroupId,
    currentChannel?.settings?.allowSuggestedPosts,
    currentChannel?.settings?.allowedReactions,
    currentChannel?.settings?.contentProtection,
    currentChannel?.settings?.showAuthorSignatures,
  ]);

  useEffect(() => {
    setEditChannelForm({
      name: currentChannel?.basicInfo?.name || "",
      userName: currentChannel?.basicInfo?.userName || "",
      description: currentChannel?.basicInfo?.description || "",
    });
  }, [currentChannel?._id, currentChannel?.basicInfo?.name, currentChannel?.basicInfo?.userName, currentChannel?.basicInfo?.description]);

  const handleSaveChannelSettings = async (e) => {
    e.preventDefault();
    if (!currentChannel?._id) return;
    if (
      channelSettingsForm.allowComments &&
      !channelSettingsForm.discussionGroupId
    ) {
      setChannelActionError(
        "Select a discussion group before enabling comments.",
      );
      return;
    }
    const allowedReactions = String(channelSettingsForm.allowedReactions || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      setChannelActionError("");
      const result = await dispatch(
        updateChannel({
          id: currentChannel._id,
          payload: {
            updatedData: {
              "settings.showAuthorSignatures":
                channelSettingsForm.showAuthorSignatures,
              "settings.allowComments": channelSettingsForm.allowComments,
              "settings.discussionGroupId":
                channelSettingsForm.discussionGroupId || null,
              "settings.allowSuggestedPosts":
                channelSettingsForm.allowSuggestedPosts,
              "settings.contentProtection":
                channelSettingsForm.contentProtection,
              "settings.allowedReactions": allowedReactions,
            },
          },
        }),
      ).unwrap();
      setChannelActionFeedback(result?.message || "Channel settings updated");
      refreshCurrentChannel();
      refreshPosts();
    } catch (err) {
      setChannelActionError(
        err?.err || err?.message || "Failed to update channel settings.",
      );
    }
  };

  const handleCopyInviteLink = async () => {
    if (!currentChannel?._id) return;
    try {
      setInviteLinkBusy(true);
      const result = await dispatch(
        getChannelInviteLink(currentChannel._id),
      ).unwrap();
      const inviteLink = result?.inviteLink;
      if (!inviteLink) {
        toastError("Could not generate invite link.");
        return;
      }
      if (!navigator?.clipboard?.writeText) {
        toastError("Clipboard is not available in this browser.");
        return;
      }
      await navigator.clipboard.writeText(inviteLink);
      toastSuccess("Invite link copied");
    } catch (err) {
      toastError(err?.err || err?.message || "Failed to copy invite link");
    } finally {
      setInviteLinkBusy(false);
    }
  };

  const handleSaveChannelInfo = async (event) => {
    event.preventDefault();
    if (!currentChannel?._id || !editChannelForm.name.trim()) return;
    try {
      setChannelActionError("");
      const updatedData = {
        "basicInfo.name": editChannelForm.name.trim(),
        "basicInfo.description": editChannelForm.description.trim(),
      };
      if (editChannelForm.userName.trim()) {
        updatedData["basicInfo.userName"] = editChannelForm.userName.trim();
      }
      const result = await dispatch(updateChannel({
        id: currentChannel._id,
        payload: { updatedData },
      })).unwrap();
      setChannelActionFeedback(result?.message || "Channel updated");
      refreshCurrentChannel();
      setChannelDialog(null);
    } catch (error) {
      setChannelActionError(error?.err || error?.message || "Failed to update channel.");
    }
  };

  const handleShareChannel = async () => {
    const inviteToken = currentChannel?.settings?.inviteLink;
    const channelUrl = inviteToken
      ? `${window.location.origin}/join-channel?token=${encodeURIComponent(inviteToken)}`
      : window.location.href;
    const shareData = { title: channelTitle, text: currentChannel?.basicInfo?.description || "", url: channelUrl };
    try {
      if (navigator.share) await navigator.share(shareData);
      else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareData.url);
        toastSuccess("Channel link copied");
      } else toastError("Sharing is not available in this browser.");
    } catch (error) {
      if (error?.name !== "AbortError") toastError("Could not share this channel.");
    }
  };

  const handleDeleteChannel = async () => {
    if (!currentChannel?._id || currentChannel?.ownership?.ownerId?.toString?.() !== currentUserId) return;
    if (!window.confirm(`Delete ${channelTitle}? This action cannot be undone.`)) return;
    try {
      await dispatch(deleteChannel(currentChannel._id)).unwrap();
      dispatch(listChannel({ limit: 20, force: true }));
      navigate("/home", { replace: true });
    } catch (error) {
      toastError(error?.err || error?.message || "Failed to delete channel.");
    }
  };

  const handleChannelMenuAction = (action) => {
    if (action === "info") setChannelDialog("info");
    if (action === "edit") setChannelDialog("edit");
    if (action === "subscribers") setChannelDialog("subscribers");
    if (action === "settings" || action === "permissions") setShowChannelSettings(true);
    if (action === "notifications") handleMuteToggle();
    if (action === "share") handleShareChannel();
    if (action === "invite") handleCopyInviteLink();
    if (action === "delete") handleDeleteChannel();
    if (action === "subscribe") isSubscriber ? handleUnsubscribe() : handleSubscribe();
  };

  const channelMenuItems = [
    { id: "info", label: "Channel information", icon: Info },
    ...(isOwnerOrAdmin ? [
      { id: "edit", label: "Edit channel", icon: Pencil },
      { id: "subscribers", label: "Manage subscribers", icon: Users, detail: String(channelSubscriberCount) },
      { id: "settings", label: "Channel settings", icon: Settings },
      { id: "permissions", label: "Channel permissions", icon: Users },
    ] : []),
    { id: "notifications", label: isMuting || isUnmuting ? "Updating notifications…" : isMuted ? "Turn notifications on" : "Turn notifications off", icon: isMuted ? Bell : BellOff, disabled: isMuting || isUnmuting },
    { id: "share", label: "Share channel", icon: Share2 },
    ...(isOwnerOrAdmin ? [{ id: "invite", label: inviteLinkBusy ? "Preparing invite link…" : "Copy invite link", icon: Link2, disabled: inviteLinkBusy }] : []),
    ...(currentChannel?.ownership?.ownerId?.toString?.() === currentUserId ? [
      { id: "delete-divider", divider: true },
      { id: "delete", label: "Delete channel", icon: Trash2, danger: true },
    ] : []),
    ...(!isOwnerOrAdmin ? [{ id: "subscribe", label: isSubscribing || isUnsubscribing ? "Updating subscription…" : isSubscriber ? "Unsubscribe" : "Subscribe", icon: Users, disabled: isSubscribing || isUnsubscribing }] : []),
  ];

  const visiblePosts = postsLocal.filter((post) => {
    const query = postSearch.trim().toLowerCase();
    return !query || String(post?.text || "").toLowerCase().includes(query);
  });

  async function handleSubmit(e) {
    e.preventDefault();
    if (!currentChannel || !currentChannel._id) return;
    if (!message.trim() && !mediaFile) return;
    setPostError("");
    const formData = new FormData();
    formData.append("text", message);
    if (signatureTitle.trim())
      formData.append("signatureTitle", signatureTitle.trim());
    formData.append("isSilent", isSilentPost ? "true" : "false");
    if (mediaFile) formData.append("media", mediaFile);
    setSubmitting(true);
    try {
      await dispatch(
        addPost({ channelId: currentChannel._id, formData }),
      ).unwrap();
        // refresh posts after successful create
        dispatch(
          getChannelPosts({
            channelId: currentChannel._id,
            params: { limit: 20 },
          }),
        );
        setMessage("");
        setSignatureTitle("");
        setIsSilentPost(false);
        setMediaFile(null);
      
    } catch (err) {
      setPostError(err?.err || err?.message || "Could not publish this update. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={`flex min-h-0 flex-col ${onBack ? "h-full" : "h-dvh"}`}>
      <ConversationHeader
        title={channelTitle}
        subtitle={`${channelSubscriberCount} subscribers`}
        avatarUrl={channelAvatar}
        backPath="/home"
        onBackClick={onBack}
        onSearchClick={() => setShowPostSearch((visible) => !visible)}
        menuItems={channelMenuItems}
        onMenuAction={handleChannelMenuAction}
        className="rounded-none border-x-0 border-t-0"
      />
      {showPostSearch && (
        <div className="shrink-0 border-b border-[#6fa63a]/15 bg-white/80 px-3 py-2 sm:px-5">
          <input
            type="search"
            value={postSearch}
            onChange={(event) => setPostSearch(event.target.value)}
            placeholder="Search channel posts"
            aria-label="Search channel posts"
            autoFocus
            className="w-full rounded-xl border border-[#6fa63a]/20 bg-[#f8fbf5] px-3 py-2 text-sm outline-none focus:border-[#4a7f4a]/60 focus:ring-2 focus:ring-[#6fa63a]/10"
          />
        </div>
      )}
      <section className="relative mx-auto flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-[linear-gradient(145deg,#f7fcf2_0%,#edf7e7_58%,#e5f1dc_100%)] p-3 sm:p-5">
        <div className="pointer-events-none absolute -right-10 -top-8 h-28 w-28 rounded-full bg-[#6fa63a]/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-10 -left-8 h-32 w-32 rounded-full bg-[#4a7f4a]/10 blur-2xl" />
        <div className="relative min-h-0 flex-1 space-y-4 overflow-y-auto px-0.5 py-1 sm:px-1">
          {postsStatus === "loading" && postsLocal.length === 0 && (
            <LoadingStream
              label="Loading channel posts"
              lines={4}
              className="rounded-xl border border-[#6fa63a]/20 bg-white/75 p-3"
            />
          )}
          {!isOwnerOrAdmin && (
            <p className="rounded-xl bg-white/65 px-3 py-2 text-xs text-[rgba(23,3,3,0.65)]">
              Posts are shared by this channel’s admins.
            </p>
          )}
          {isOwnerOrAdmin && postsStatus === "loading" && (
            <LoadingStream
              label="Preparing channel feed"
              lines={2}
              className="rounded-xl border border-[#6fa63a]/20 bg-white/75 p-3"
            />
          )}
          {(postsStatus === "succeeded" || postsLocal.length > 0) &&
            (isOwnerOrAdmin ? (
              visiblePosts.length === 0 ? (
                <div className="grid min-h-36 place-items-center rounded-2xl border border-dashed border-[#6fa63a]/35 bg-white/70 px-4 text-center text-sm text-[var(--text-muted)]">
                  {postSearch.trim() ? "No posts match your search." : "Your channel is ready. Share its first update below."}
                </div>
              ) : (
                visiblePosts.map((post) => (
                  <ChannelPostCard
                    key={post._id}
                    post={post}
                    channel={currentChannel}
                    isOwner={true}
                    canEdit={isOwnerOrAdmin}
                    canDelete={isOwnerOrAdmin}
                    canPin={isOwnerOrAdmin}
                    onEdit={handleEditPost}
                    onDelete={handleDeletePost}
                    onForward={handleForwardPost}
                    onPin={handlePinPost}
                    onCopy={handleCopyPost}
                    onShare={handleSharePost}
                    onReact={handleReactPost}
                    onView={handleAddView}
                    onOpenDiscussion={handleOpenDiscussion}
                    allowedReactions={
                      channelPostSettings?.allowedReactions || []
                    }
                    commentsEnabled={commentsEnabled}
                    contentProtection={Boolean(
                      channelPostSettings?.contentProtection,
                    )}
                  />
                ))
              )
            ) : visiblePosts.length === 0 ? (
              <div className="grid min-h-36 place-items-center rounded-2xl border border-dashed border-[#6fa63a]/35 bg-white/70 px-4 text-center text-sm text-[var(--text-muted)]">
                {postSearch.trim() ? "No posts match your search." : "No posts in this channel yet."}
              </div>
            ) : (
              visiblePosts.map((post) => (
                <ChannelPostCard
                  key={post._id}
                  post={post}
                  channel={currentChannel}
                  canEdit={isOwnerOrAdmin}
                  canDelete={isOwnerOrAdmin}
                  canPin={isOwnerOrAdmin}
                  onEdit={handleEditPost}
                  onDelete={handleDeletePost}
                  onForward={handleForwardPost}
                  onPin={handlePinPost}
                  onCopy={handleCopyPost}
                  onShare={handleSharePost}
                  onReact={handleReactPost}
                  onView={handleAddView}
                  onOpenDiscussion={handleOpenDiscussion}
                  allowedReactions={channelPostSettings?.allowedReactions || []}
                  commentsEnabled={commentsEnabled}
                  contentProtection={Boolean(
                    channelPostSettings?.contentProtection,
                  )}
                />
              ))
            ))}

          {postsNextCursor && !postSearch.trim() && (
            <div className="pt-2">
              <button
                type="button"
                onClick={handleLoadMorePosts}
                disabled={loadingMore}
                className="w-full rounded-xl border border-[#6fa63a]/35 bg-white/70 px-3 py-2 text-sm text-[#2f5b2f] hover:bg-[#f3f9ee] disabled:opacity-60"
              >
                {loadingMore ? "Loading more..." : "Load more posts"}
              </button>
            </div>
          )}
        </div>

        {isOwnerOrAdmin && (
          <form
            onSubmit={handleSubmit}
            className="relative mt-4 rounded-2xl border border-[#6fa63a]/25 bg-white/90 p-3 shadow-[0_8px_24px_rgba(47,91,47,0.08)] backdrop-blur-sm sm:p-4"
          >
            <div className="mb-2 flex items-center gap-2">
              <div className="h-8 w-8 overflow-hidden rounded-full bg-[#4a7f4a] flex items-center justify-center">
                {currentChannel?.basicInfo?.photo ? (
                  <img
                    src={resolveMediaSrc(currentChannel.basicInfo.photo)}
                    alt={currentChannel?.basicInfo?.name || "Channel"}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      e.target.style.display = "none";
                      e.target.nextSibling.style.display = "flex";
                    }}
                  />
                ) : null}
                <div
                  className={`text-xs font-bold text-white ${currentChannel?.basicInfo?.photo ? "hidden" : "flex"} items-center justify-center h-full w-full`}
                >
                  {currentChannel?.basicInfo?.name?.charAt(0)?.toUpperCase() ||
                    "C"}
                </div>
              </div>
              <p className="text-sm font-semibold text-[#355f35]">
                Drop an update to your subscribers
              </p>
            </div>
            <div className="mb-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <input
                value={signatureTitle}
                onChange={(e) => setSignatureTitle(e.target.value)}
                placeholder="Signature title (optional)"
                className="rounded-xl border border-[#6fa63a]/20 bg-[#f8fbf5] px-3 py-2 text-xs outline-none transition placeholder:text-[var(--text-muted)] focus:border-[#4a7f4a]/60 focus:bg-white focus:ring-2 focus:ring-[#6fa63a]/10"
              />
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#6fa63a]/20 bg-[#f8fbf5] px-3 py-2 text-xs text-[#2f5b2f]">
                <input
                  type="checkbox"
                  checked={isSilentPost}
                  onChange={(e) => setIsSilentPost(e.target.checked)}
                />
                Send silently
              </label>
            </div>
            <div className="rounded-2xl border border-[#6fa63a]/20 bg-[#f8fbf5] p-2 focus-within:border-[#4a7f4a]/60 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#6fa63a]/10">
              <textarea
                name="message"
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  e.currentTarget.style.height = "auto";
                  e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 192)}px`;
                }}
                placeholder="Write an update for your subscribers…"
                rows={3}
                className="min-h-[88px] w-full resize-none overflow-y-auto border-0 bg-transparent px-2 py-2 text-sm leading-6 text-[rgba(23,3,3,0.88)] outline-none placeholder:text-[var(--text-muted)] focus:border-0 focus:ring-0"
              />
              <div className="flex items-center justify-between gap-2 border-t border-[#6fa63a]/15 pt-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#2f5b2f] transition hover:bg-[#eaf4e2]">
                  <FileBoxIcon size={16} />
                  <span>Add photo or video</span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    name="media"
                    className="sr-only"
                    onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
                  />
                </label>
                <button
                  type="submit"
                  disabled={submitting || (!message.trim() && !mediaFile)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#4a7f4a] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3f6e3f] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <SendHorizontal size={15} />
                  {submitting ? "Posting…" : "Post update"}
                </button>
              </div>
            </div>
            {mediaFile && (
              <div className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-[#eaf4e2] px-3 py-2 text-xs text-[#355f35]">
                <span className="truncate">{mediaFile.name}</span>
                <button type="button" onClick={() => setMediaFile(null)} aria-label="Remove attached media" className="rounded-full p-1 hover:bg-white/80"><X size={14} /></button>
              </div>
            )}
            {postError && <p role="alert" className="mt-2 text-xs text-red-600">{postError}</p>}
          </form>
        )}
        {!isOwnerOrAdmin &&
          isSubscriber &&
          Boolean(currentChannel?.settings?.allowSuggestedPosts) && (
            <form
              onSubmit={handleSuggestPost}
              className="mt-3 rounded-2xl border border-[#6fa63a]/30 bg-white/75 p-3"
            >
              <p className="text-xs font-semibold text-[#2f5b2f]">
                Suggest a post
              </p>
              <div className="mt-2 flex gap-2">
                <input
                  value={postSuggestion}
                  onChange={(e) => setPostSuggestion(e.target.value)}
                  placeholder="Suggest content to admins..."
                  className="w-full rounded-md border border-[#6fa63a]/30 px-2 py-1 text-xs outline-none focus:border-[#4a7f4a]"
                />
                <button
                  type="submit"
                  disabled={!postSuggestion.trim() || isSuggestingPost}
                  className="rounded-md bg-[#4a7f4a] px-2 py-1 text-xs text-white disabled:opacity-60"
                >
                  {isSuggestingPost ? "Sending..." : "Send"}
                </button>
              </div>
            </form>
          )}
      </section>

      {showChannelSettings && currentChannel?._id && (
        <AppModal
          title="Channel management"
          description={`${channelTitle} · ${channelSubscriberCount} subscribers`}
          onClose={() => setShowChannelSettings(false)}
          size="lg"
        >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {isOwnerOrAdmin && (
                  <span className="rounded-full bg-[#6fa63a]/15 px-2 py-1 text-[10px] font-semibold text-[#2f5b2f]">
                    You are{" "}
                    {currentChannel?.ownership?.ownerId?.toString?.() ===
                    currentUserId
                      ? "Owner"
                      : "Admin"}
                  </span>
                )}
              </div>

              {isOwnerOrAdmin && (
                <div className="rounded-xl border border-[#6fa63a]/20 bg-[#f9fcf6] p-3">
                  <p className="text-xs font-semibold text-[#2f5b2f]">
                    Invite link
                  </p>
                  <p className="mt-1 text-[11px] text-[rgba(23,3,3,0.62)]">
                    Share this link to let people join the channel directly.
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    disabled={inviteLinkBusy}
                    className="mt-2 w-full rounded-lg border border-[#6fa63a]/35 px-3 py-2 text-xs font-medium text-[#2f5b2f] hover:bg-[#f3f9ee] disabled:opacity-60"
                  >
                    {inviteLinkBusy ? "Preparing link..." : "Copy invite link"}
                  </button>
                </div>
              )}

              {isOwnerOrAdmin && (
                <div className="grid gap-2">
                  <form
                    onSubmit={handleAddAdmin}
                    className="rounded-xl border border-[#6fa63a]/20 p-2 bg-[#f9fcf6]"
                  >
                    <p className="text-xs font-semibold text-[#2f5b2f]">
                      Add Admin
                    </p>
                    <div className="mt-2 flex gap-2">
                      <input
                        value={adminToAdd}
                        onChange={(e) => setAdminToAdd(e.target.value)}
                        placeholder="username"
                        className="w-full rounded-md border border-[#6fa63a]/30 px-2 py-1 text-xs outline-none focus:border-[#4a7f4a]"
                      />
                      <button
                        type="submit"
                        disabled={!adminToAdd.trim() || isAddingAdmin}
                        className="rounded-md bg-[#4a7f4a] px-2 py-1 text-xs text-white disabled:opacity-60"
                      >
                        {isAddingAdmin ? "Adding..." : "Add"}
                      </button>
                    </div>
                  </form>

                  <form
                    onSubmit={handleRemoveAdmin}
                    className="rounded-xl border border-[#6fa63a]/20 p-2 bg-[#f9fcf6]"
                  >
                    <p className="text-xs font-semibold text-[#2f5b2f]">
                      Remove Admin
                    </p>
                    <div className="mt-2 flex gap-2">
                      <input
                        value={adminToRemove}
                        onChange={(e) => setAdminToRemove(e.target.value)}
                        placeholder="username"
                        className="w-full rounded-md border border-[#6fa63a]/30 px-2 py-1 text-xs outline-none focus:border-[#4a7f4a]"
                      />
                      <button
                        type="submit"
                        disabled={!adminToRemove.trim() || isRemovingAdmin}
                        className="rounded-md bg-[#4a7f4a] px-2 py-1 text-xs text-white disabled:opacity-60"
                      >
                        {isRemovingAdmin ? "Removing..." : "Remove"}
                      </button>
                    </div>
                  </form>
                  <form
                    onSubmit={handleSaveChannelSettings}
                    className="rounded-xl border border-[#6fa63a]/20 p-2 bg-[#f9fcf6]"
                  >
                    <p className="text-xs font-semibold text-[#2f5b2f]">
                      Channel Post Settings
                    </p>
                    <div className="mt-2 grid gap-2">
                      <label className="flex items-center justify-between rounded-md border border-[#6fa63a]/20 bg-white px-2 py-1 text-[11px] text-[#2f5b2f]">
                        Show author signatures
                        <input
                          type="checkbox"
                          checked={channelSettingsForm.showAuthorSignatures}
                          onChange={(e) =>
                            setChannelSettingsForm((prev) => ({
                              ...prev,
                              showAuthorSignatures: e.target.checked,
                            }))
                          }
                        />
                      </label>
                      <div className="rounded-md border border-[#6fa63a]/20 bg-white px-2 py-2">
                        <label
                          htmlFor="channel-discussion-group"
                          className="text-[11px] font-semibold text-[#2f5b2f]"
                        >
                          Discussion group
                        </label>
                        <select
                          id="channel-discussion-group"
                          value={channelSettingsForm.discussionGroupId}
                          onChange={(event) =>
                            setChannelSettingsForm((prev) => ({
                              ...prev,
                              discussionGroupId: event.target.value,
                              allowComments: event.target.value
                                ? prev.allowComments
                                : false,
                            }))
                          }
                          className="mt-1 w-full rounded-md border border-[#6fa63a]/30 bg-white px-2 py-2 text-xs text-[#2f5b2f] outline-none focus:border-[#4a7f4a]"
                        >
                          <option value="">No discussion group</option>
                          {linkedDiscussionGroupId &&
                            !eligibleDiscussionGroups.some(
                              (group) =>
                                String(group._id) ===
                                linkedDiscussionGroupId,
                            ) && (
                              <option value={linkedDiscussionGroupId}>
                                Current linked group
                              </option>
                            )}
                          {eligibleDiscussionGroups.map((group) => (
                            <option key={group._id} value={group._id}>
                              {group.basicInfo?.groupName || "Unnamed group"}
                            </option>
                          ))}
                        </select>
                        {groupsStatus === "loading" && (
                          <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                            Loading groups…
                          </p>
                        )}
                        {groupsStatus === "failed" && (
                          <p role="alert" className="mt-1 text-[10px] text-red-600">
                            {groupsError || "Could not load discussion groups."}
                          </p>
                        )}
                        {eligibleDiscussionGroups.length === 0 && (
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <p className="text-[10px] text-[var(--text-muted)]">
                              You need to own or administer a group to link it.
                            </p>
                            <button
                              type="button"
                              onClick={() =>
                                navigate("/home", {
                                  state: { openCreationModal: "group" },
                                })
                              }
                              className="shrink-0 text-[10px] font-semibold text-[#4a7f4a] underline"
                            >
                              Create group
                            </button>
                          </div>
                        )}
                        <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                          Channel comments and replies will also appear as a discussion thread in this group.
                        </p>
                      </div>
                      <label className="flex items-center justify-between rounded-md border border-[#6fa63a]/20 bg-white px-2 py-1 text-[11px] text-[#2f5b2f]">
                        Enable comments
                        <input
                          type="checkbox"
                          checked={channelSettingsForm.allowComments}
                          disabled={!channelSettingsForm.discussionGroupId}
                          onChange={(e) =>
                            setChannelSettingsForm((prev) => ({
                              ...prev,
                              allowComments: e.target.checked,
                            }))
                          }
                        />
                      </label>
                      <label className="flex items-center justify-between rounded-md border border-[#6fa63a]/20 bg-white px-2 py-1 text-[11px] text-[#2f5b2f]">
                        Enable suggest-post
                        <input
                          type="checkbox"
                          checked={channelSettingsForm.allowSuggestedPosts}
                          onChange={(e) =>
                            setChannelSettingsForm((prev) => ({
                              ...prev,
                              allowSuggestedPosts: e.target.checked,
                            }))
                          }
                        />
                      </label>
                      <label className="flex items-center justify-between rounded-md border border-[#6fa63a]/20 bg-white px-2 py-1 text-[11px] text-[#2f5b2f]">
                        Content protection
                        <input
                          type="checkbox"
                          checked={channelSettingsForm.contentProtection}
                          onChange={(e) =>
                            setChannelSettingsForm((prev) => ({
                              ...prev,
                              contentProtection: e.target.checked,
                            }))
                          }
                        />
                      </label>
                      <input
                        value={channelSettingsForm.allowedReactions}
                        onChange={(e) =>
                          setChannelSettingsForm((prev) => ({
                            ...prev,
                            allowedReactions: e.target.value,
                          }))
                        }
                        placeholder="Allowed reactions, comma separated"
                        className="w-full rounded-md border border-[#6fa63a]/30 px-2 py-1 text-xs outline-none focus:border-[#4a7f4a]"
                      />
                      <button
                        type="submit"
                        className="rounded-md bg-[#4a7f4a] px-2 py-1 text-xs text-white"
                      >
                        Save channel settings
                      </button>
                    </div>
                  </form>
                  <form
                    onSubmit={handleSaveAdminPermissions}
                    className="rounded-xl border border-[#6fa63a]/20 p-2 bg-[#f9fcf6]"
                  >
                    <p className="text-xs font-semibold text-[#2f5b2f]">
                      Admin Permissions
                    </p>
                    <div className="mt-2 grid gap-2">
                      <input
                        value={permissionTargetUsername}
                        onChange={(e) =>
                          setPermissionTargetUsername(e.target.value)
                        }
                        placeholder="admin username"
                        className="w-full rounded-md border border-[#6fa63a]/30 px-2 py-1 text-xs outline-none focus:border-[#4a7f4a]"
                      />
                      {Object.keys(permissionForm).map((key) => (
                        <label
                          key={key}
                          className="flex items-center justify-between rounded-md border border-[#6fa63a]/20 bg-white px-2 py-1 text-[11px] text-[#2f5b2f]"
                        >
                          {key}
                          <input
                            type="checkbox"
                            checked={Boolean(permissionForm[key])}
                            onChange={(e) =>
                              setPermissionForm((prev) => ({
                                ...prev,
                                [key]: e.target.checked,
                              }))
                            }
                          />
                        </label>
                      ))}
                      <button
                        type="submit"
                        disabled={
                          !permissionTargetUsername.trim() ||
                          isUpdatingPermissions
                        }
                        className="rounded-md bg-[#4a7f4a] px-2 py-1 text-xs text-white disabled:opacity-60"
                      >
                        {isUpdatingPermissions
                          ? "Saving..."
                          : "Save permissions"}
                      </button>
                    </div>
                  </form>
                  <div className="rounded-xl border border-[#6fa63a]/20 p-2 bg-[#f9fcf6]">
                    <p className="text-xs font-semibold text-[#2f5b2f]">
                      Recent actions (48h)
                    </p>
                    {recentActionsStatus === "loading" && (
                      <p className="mt-1 text-[11px] text-[rgba(23,3,3,0.65)]">
                        Loading...
                      </p>
                    )}
                    {recentActions.slice(0, 5).map((item) => (
                      <p
                        key={item._id}
                        className="mt-1 text-[11px] text-[rgba(23,3,3,0.72)]"
                      >
                        {item.action}
                      </p>
                    ))}
                    {analyticsStatus === "succeeded" && analytics && (
                      <p className="mt-2 text-[11px] text-[rgba(23,3,3,0.72)]">
                        7d views: {analytics?.interactions?.views || 0}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {(channelActionFeedback || channelLastMessage) && (
                <p className="text-xs text-[#2f5b2f]">
                  {channelActionFeedback || channelLastMessage}
                </p>
              )}
              {(channelActionError || channelError) && (
                <p className="text-xs text-red-600">
                  {channelActionError || channelError}
                </p>
              )}
            </div>
        </AppModal>
      )}

      {channelDialog === "info" && currentChannel && (
        <AppModal title={channelTitle} description="Channel information" onClose={() => setChannelDialog(null)}>
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-2xl bg-[#f5f9f1] p-4">
              {channelAvatar ? <img src={channelAvatar} alt="" className="h-14 w-14 rounded-full object-cover" /> : <div className="grid h-14 w-14 place-items-center rounded-full bg-[#4a7f4a] text-lg font-bold text-white">{channelTitle.charAt(0).toUpperCase()}</div>}
              <div className="min-w-0"><p className="font-semibold">{channelTitle}</p><p className="text-sm text-[var(--text-muted)]">{channelSubscriberCount} subscribers</p>{currentChannel?.basicInfo?.userName && <p className="text-xs text-[var(--text-muted)]">@{currentChannel.basicInfo.userName}</p>}</div>
            </div>
            <p className="whitespace-pre-wrap text-sm leading-6 text-[rgba(23,3,3,0.78)]">{currentChannel?.basicInfo?.description || "No channel description."}</p>
            <p className="text-xs text-[var(--text-muted)]">{currentChannel?.settings?.isPublic ? "Public channel" : "Private channel"}</p>
            {channelActionError && <p role="alert" className="text-sm text-red-600">{channelActionError}</p>}
          </div>
        </AppModal>
      )}

      {channelDialog === "edit" && isOwnerOrAdmin && (
        <AppModal title="Edit channel" description="Update the details people see on your channel." onClose={() => setChannelDialog(null)}>
          <form className="grid gap-3" onSubmit={handleSaveChannelInfo}>
            <label className="grid gap-1 text-sm font-medium text-[#355f35]">Channel name<input required value={editChannelForm.name} onChange={(event) => setEditChannelForm((form) => ({ ...form, name: event.target.value }))} className="rounded-xl border border-[#6fa63a]/25 bg-white px-3 py-2 text-sm outline-none focus:border-[#4a7f4a]" /></label>
            <label className="grid gap-1 text-sm font-medium text-[#355f35]">Username<input value={editChannelForm.userName} onChange={(event) => setEditChannelForm((form) => ({ ...form, userName: event.target.value }))} className="rounded-xl border border-[#6fa63a]/25 bg-white px-3 py-2 text-sm outline-none focus:border-[#4a7f4a]" /></label>
            <label className="grid gap-1 text-sm font-medium text-[#355f35]">Description<textarea rows={4} value={editChannelForm.description} onChange={(event) => setEditChannelForm((form) => ({ ...form, description: event.target.value }))} className="resize-y rounded-xl border border-[#6fa63a]/25 bg-white px-3 py-2 text-sm outline-none focus:border-[#4a7f4a]" /></label>
            {(channelActionError || channelError) && <p role="alert" className="text-sm text-red-600">{channelActionError || channelError}</p>}
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setChannelDialog(null)} className="rounded-xl border border-[#6fa63a]/25 bg-white px-4 py-2 text-sm font-semibold text-[#355f35]">Cancel</button><button type="submit" disabled={!editChannelForm.name.trim()} className="rounded-xl bg-[#4a7f4a] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save changes</button></div>
          </form>
        </AppModal>
      )}

      {channelDialog === "subscribers" && isOwnerOrAdmin && (
        <AppModal title="Subscribers" description={`${channelSubscriberCount} people follow this channel.`} onClose={() => setChannelDialog(null)}>
          <div className="rounded-2xl border border-[#6fa63a]/20 bg-[#f8fbf5] p-4 text-sm leading-6 text-[rgba(23,3,3,0.72)]">
            Subscriber management is not exposed by the current channel API. You can copy the channel invite link from the menu and subscribers can manage their own subscription.
          </div>
        </AppModal>
      )}

      {forwardModalOpen && (
        <AppModal
          title="Forward post to channel"
          description="Choose one of your channels to forward this post to."
          onClose={closeForwardModal}
          size="md"
        >
          <div className="flex min-h-[min(60dvh,24rem)] flex-col sm:min-h-[22rem]">
            <input
              type="text"
              value={forwardSearch}
              onChange={(e) => setForwardSearch(e.target.value)}
              placeholder="Search your channels..."
              className="mt-3 w-full rounded-lg border border-[#6fa63a]/30 px-3 py-2 text-sm outline-none focus:border-[#4a7f4a] focus:ring-2 focus:ring-[#6fa63a]/20"
              disabled={forwardSubmitting}
            />

            <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-1 sm:max-h-72">
              {myChannelsStatus === "loading" && (
                <LoadingStream
                  label="Loading channels"
                  lines={2}
                  className="rounded-lg border border-[#6fa63a]/20 bg-white/75 p-2"
                />
              )}

              {myChannelsStatus !== "loading" &&
                filteredForwardChannels.length === 0 && (
                  <p className="text-sm text-[rgba(23,3,3,0.7)]">
                    No owned/admin channels found.
                  </p>
                )}

              {filteredForwardChannels.map((ch) => {
                const uid = (user?._id || user?.id || "").toString();
                const isOwner = ch?.ownership?.ownerId?.toString?.() === uid;
                const photo = ch?.basicInfo?.channelPhoto;
                const photoSrc = photo ? resolveMediaUrl(photo, "image") : null;

                return (
                  <button
                    key={ch._id}
                    type="button"
                    onClick={() => {
                      setSelectedForwardChannelId(ch._id);
                      setForwardError("");
                    }}
                    className={`w-full flex items-center gap-3 rounded-xl border px-3 py-2 text-left transition ${
                      selectedForwardChannelId === ch._id
                        ? "border-[#4a7f4a] bg-[#eef8e8]"
                        : "border-[#6fa63a]/25 bg-[#f9fcf6] hover:bg-[#f3f9ee]"
                    }`}
                    disabled={forwardSubmitting}
                  >
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-[#4a7f4a]/20 grid place-items-center text-xs font-semibold text-[#2f5b2f]">
                      {photoSrc ? (
                        <img
                          src={photoSrc}
                          alt={ch?.basicInfo?.name || "Channel"}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        (ch?.basicInfo?.name || "C").charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[rgba(23,3,3,0.87)]">
                        {ch?.basicInfo?.name || "Unnamed channel"}
                      </p>
                      <p className="truncate text-xs text-[rgba(23,3,3,0.65)]">
                        @{ch?.basicInfo?.userName || "channel"}
                      </p>
                    </div>
                    <span className="rounded-full bg-[#6fa63a]/20 px-2 py-0.5 text-[10px] font-semibold text-[#2f5b2f]">
                      {isOwner ? "Owner" : "Admin"}
                    </span>
                  </button>
                );
              })}
            </div>

            {forwardError && (
              <p className="mt-3 text-xs text-red-600">{forwardError}</p>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[#6fa63a]/15 pt-3">
              <button
                type="button"
                onClick={closeForwardModal}
                className="rounded-lg border border-[#6fa63a]/30 px-3 py-2 text-sm hover:bg-[#f3f9ee]"
                disabled={forwardSubmitting}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmForward}
                className="rounded-lg bg-[#4a7f4a] px-3 py-2 text-sm text-white hover:bg-[#3f6e3f] disabled:opacity-60"
                disabled={!selectedForwardChannelId || forwardSubmitting}
              >
                {forwardSubmitting ? "Forwarding..." : "Forward"}
              </button>
            </div>
          </div>
        </AppModal>
      )}
    </div>
  );
};

export default Channel;
