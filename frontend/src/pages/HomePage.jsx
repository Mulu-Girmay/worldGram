import React, { useEffect, useMemo, useRef, useState } from "react";
import Nav from "../components/Nav";
import ContentList from "../components/ContentList";
import ChannelList from "../components/ChannelList";
import GroupList from "../components/GroupList";
import LoadingStream from "../components/LoadingStream";
import EmptyState from "../components/EmptyState";
import { MessageCircle, UsersRound, Megaphone, Search } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  getChannelUnreadCount,
  listChannel,
  searchChannels,
} from "../Redux/channelRedux/channelThunk";
import {
  selectChannels,
  selectChannelStatus,
  selectChannelError,
  selectChannelSearch,
  selectChannelSearchError,
  selectChannelSearchQuery,
  selectChannelSearchStatus,
  selectUnreadCountByChannel,
} from "../Redux/channelRedux/channelSelector";
import { selectIsAuthenticated, selectUser } from "../Redux/userRedux/authSelector";
import { listChats } from "../Redux/chatRedux/chatThunk";
import {
  selectChats,
  selectChatsStatus,
  selectChatError,
  selectUnreadCountByChat,
} from "../Redux/chatRedux/chatSelector";
import { listGroups } from "../Redux/groupRedux/groupThunk";
import {
  selectGroupError,
  selectGroups,
  selectGroupsStatus,
} from "../Redux/groupRedux/groupSelector";
import { listStories } from "../Redux/storyRedux/storyThunk";
import { selectStoriesStatus } from "../Redux/storyRedux/storySelector";
import { setCurrentChat } from "../Redux/chatRedux/chatSlice";
import AppModal from "../components/AppModal";
import { getUnreadCount } from "../Redux/chatRedux/chatThunk";
import {
  clearChannelSearch,
  setCurrentChannel,
} from "../Redux/channelRedux/channelSlice";

const Chat = React.lazy(() => import("../components/Chat"));
const Channel = React.lazy(() => import("../components/Channel"));
const SideBar = React.lazy(() => import("../components/SideBar"));
const NewGroupForm = React.lazy(() => import("../components/group/NewGroupForm"));
const NewChannelForm = React.lazy(() => import("../components/Channel/NewChannelForm"));
const Contacts = React.lazy(() => import("./Contacts"));
const MyProfile = React.lazy(() => import("../components/MyProfile"));
const Settings = React.lazy(() => import("./Settings"));
const Storycontent = React.lazy(() => import("../components/Storycontent"));

const LIST_REFRESH_MS = 2 * 60 * 1000;
const UNREAD_REFRESH_MS = 30 * 1000;

const shouldRefresh = (lastTs, ttlMs) =>
  Date.now() - Number(lastTs || 0) >= ttlMs;

const HomePage = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [activeFilter, setActiveFilter] = useState("all");
  const [searchValue, setSearchValue] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [creationModal, setCreationModal] = useState(null);
  const [accountModal, setAccountModal] = useState(() =>
    location.state?.openAccountModal === "profile" ||
    location.state?.openAccountModal === "settings"
      ? location.state.openAccountModal
      : null,
  );
  const [storyModal, setStoryModal] = useState(() =>
    location.state?.openStoryModal
      ? {
          storyId: location.state.storyId || null,
          authorId: location.state.authorId || null,
        }
      : null,
  );
  const [sidebarWidth, setSidebarWidth] = useState(() =>
    typeof window === "undefined"
      ? 520
      : Math.min(
          650,
          Math.max(300, Math.min(window.innerWidth * 0.52, window.innerWidth - 404)),
        ),
  );
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const layoutRef = useRef(null);
  const [isDesktop, setIsDesktop] = useState(
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 768px)").matches
      : false,
  );
  const [selectedPane, setSelectedPane] = useState({ type: null, id: null });
  const lastListFetchRef = useRef({
    channels: 0,
    chats: 0,
    groups: 0,
    stories: 0,
  });
  const unreadFetchRef = useRef({
    chats: new Map(),
    channels: new Map(),
  });

  useEffect(() => {
    if (!isResizingSidebar) return undefined;
    const handlePointerMove = (event) => {
      const bounds = layoutRef.current?.getBoundingClientRect();
      if (!bounds) return;
      const maxWidth = Math.max(300, Math.min(760, bounds.width - 360 - 12));
      setSidebarWidth(Math.min(maxWidth, Math.max(300, event.clientX - bounds.left)));
    };
    const stopResize = () => setIsResizingSidebar(false);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopResize);
    window.addEventListener("pointercancel", stopResize);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopResize);
      window.removeEventListener("pointercancel", stopResize);
    };
  }, [isResizingSidebar]);

  const channels = useSelector(selectChannels);
  const channelStatus = useSelector(selectChannelStatus);
  const channelError = useSelector(selectChannelError);
  const channelSearchResults = useSelector(selectChannelSearch);
  const channelSearchStatus = useSelector(selectChannelSearchStatus);
  const channelSearchError = useSelector(selectChannelSearchError);
  const channelSearchQuery = useSelector(selectChannelSearchQuery);
  const unreadCountByChannel = useSelector(selectUnreadCountByChannel);
  const isAuthenticated = useSelector(selectIsAuthenticated);
  const currentUser = useSelector(selectUser);
  const chats = useSelector(selectChats);
  const chatsStatus = useSelector(selectChatsStatus);
  const chatsError = useSelector(selectChatError);
  const unreadCountByChat = useSelector(selectUnreadCountByChat);
  const groups = useSelector(selectGroups);
  const groupsStatus = useSelector(selectGroupsStatus);
  const groupsError = useSelector(selectGroupError);
  const storiesStatus = useSelector(selectStoriesStatus);

  useEffect(() => {
    const requestedChatId = location.state?.chatId;
    if (!requestedChatId) return;
    setSelectedPane({
      type: "chat",
      id: requestedChatId,
      discussion: location.state?.discussion || null,
    });
    navigate("/home", { replace: true, state: null });
  }, [location.key, location.state, navigate]);

  useEffect(() => {
    const requestedModal = location.state?.openCreationModal;
    if (requestedModal !== "group" && requestedModal !== "channel") return;
    setCreationModal(requestedModal);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.key, location.pathname, location.state, navigate]);

  useEffect(() => {
    const requestedModal = location.state?.openAccountModal;
    if (requestedModal !== "profile" && requestedModal !== "settings") return;
    setAccountModal(requestedModal);
    navigate("/home", { replace: true, state: null });
  }, [location.key, location.state, navigate]);

  useEffect(() => {
    if (!location.state?.openStoryModal) return;
    navigate("/home", { replace: true, state: null });
  }, [location.key, location.state, navigate]);

  const openCreationModal = (type) => {
    setIsMenuOpen(false);
    setCreationModal(type);
  };

  const openAccountModal = (type) => {
    setIsMenuOpen(false);
    setAccountModal(type);
  };

  useEffect(() => {
    if (!isMenuOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setIsMenuOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isMenuOpen]);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (
      channelStatus === "idle" ||
      shouldRefresh(lastListFetchRef.current.channels, LIST_REFRESH_MS)
    ) {
      lastListFetchRef.current.channels = Date.now();
      dispatch(listChannel({ limit: 20 }));
    }
  }, [dispatch, channelStatus, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || !Array.isArray(channels) || channels.length === 0)
      return;
    const now = Date.now();
    const validIds = new Set(
      channels.map((channel) => String(channel?._id || "")),
    );
    unreadFetchRef.current.channels.forEach((_, key) => {
      if (!validIds.has(String(key)))
        unreadFetchRef.current.channels.delete(key);
    });

    channels.forEach((channel) => {
      const id = String(channel?._id || "");
      if (id) {
        const last = unreadFetchRef.current.channels.get(id) || 0;
        if (!shouldRefresh(last, UNREAD_REFRESH_MS)) return;
        unreadFetchRef.current.channels.set(id, now);
        dispatch(getChannelUnreadCount(channel._id));
      }
    });
  }, [dispatch, channels, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (
      chatsStatus === "idle" ||
      shouldRefresh(lastListFetchRef.current.chats, LIST_REFRESH_MS)
    ) {
      lastListFetchRef.current.chats = Date.now();
      dispatch(listChats({ limit: 20 }));
    }
  }, [dispatch, chatsStatus, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || !Array.isArray(chats) || chats.length === 0) return;
    const now = Date.now();
    const validIds = new Set(chats.map((chat) => String(chat?._id || "")));
    unreadFetchRef.current.chats.forEach((_, key) => {
      if (!validIds.has(String(key))) unreadFetchRef.current.chats.delete(key);
    });

    chats.forEach((chat) => {
      const id = String(chat?._id || "");
      if (id) {
        const last = unreadFetchRef.current.chats.get(id) || 0;
        if (!shouldRefresh(last, UNREAD_REFRESH_MS)) return;
        unreadFetchRef.current.chats.set(id, now);
        dispatch(getUnreadCount(chat._id));
      }
    });
  }, [dispatch, chats, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const refreshUnreadCounts = () => {
      const now = Date.now();
      (chats || []).forEach((chat) => {
        const id = String(chat?._id || "");
        if (!id) return;
        unreadFetchRef.current.chats.set(id, now);
        dispatch(getUnreadCount(id));
      });
      (channels || []).forEach((channel) => {
        const id = String(channel?._id || "");
        if (!id) return;
        unreadFetchRef.current.channels.set(id, now);
        dispatch(getChannelUnreadCount(id));
      });
    };
    const timer = window.setInterval(
      refreshUnreadCounts,
      UNREAD_REFRESH_MS,
    );
    return () => window.clearInterval(timer);
  }, [channels, chats, dispatch, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (
      groupsStatus === "idle" ||
      shouldRefresh(lastListFetchRef.current.groups, LIST_REFRESH_MS)
    ) {
      lastListFetchRef.current.groups = Date.now();
      dispatch(listGroups({ limit: 20 }));
    }
  }, [dispatch, groupsStatus, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (
      storiesStatus === "idle" ||
      shouldRefresh(lastListFetchRef.current.stories, LIST_REFRESH_MS)
    ) {
      lastListFetchRef.current.stories = Date.now();
      dispatch(listStories({ limit: 20, force: true }));
    }
  }, [dispatch, storiesStatus, isAuthenticated]);

  useEffect(() => {
    const mql = window.matchMedia("(min-width: 768px)");
    const onChange = (event) => setIsDesktop(event.matches);
    setIsDesktop(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const fitSidebar = () => {
      const availableWidth = layoutRef.current?.clientWidth || window.innerWidth - 32;
      const maxWidth = Math.max(300, Math.min(760, availableWidth - 372));
      setSidebarWidth((width) => Math.min(width, maxWidth));
    };
    window.addEventListener("resize", fitSidebar);
    return () => window.removeEventListener("resize", fitSidebar);
  }, []);

  const visibleChats = useMemo(() => {
    if (activeFilter === "groups" || activeFilter === "channels") return [];
    return (chats || []).filter((chat) => chat?.type === "private");
  }, [activeFilter, chats]);

  const visibleGroups = useMemo(() => {
    if (activeFilter === "groups" || activeFilter === "all") return groups;
    return [];
  }, [activeFilter, groups]);

  const visibleChannels = useMemo(() => {
    if (activeFilter === "channels" || activeFilter === "all") return channels;
    return [];
  }, [activeFilter, channels]);

  const normalizedSearch = searchValue.trim().toLowerCase();
  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(normalizedSearch),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [normalizedSearch]);

  useEffect(() => {
    if (
      !isAuthenticated ||
      activeFilter === "groups" ||
      debouncedSearch.length < 2
    ) {
      dispatch(clearChannelSearch());
      return;
    }
    dispatch(searchChannels({ q: debouncedSearch }));
  }, [activeFilter, debouncedSearch, dispatch, isAuthenticated]);

  const channelSearchActive =
    activeFilter !== "groups" && normalizedSearch.length >= 2;
  const channelSearchLoading =
    channelSearchActive &&
    (channelSearchStatus === "loading" ||
      channelSearchQuery !== normalizedSearch);
  const channelSearchReady =
    channelSearchActive &&
    channelSearchStatus === "succeeded" &&
    channelSearchQuery === normalizedSearch;
  const channelsToFilter = channelSearchActive
    ? channelSearchReady
      ? channelSearchResults
      : []
    : visibleChannels;
  const filteredChats = visibleChats.filter((chat) => {
    if (!normalizedSearch) return true;
    const participant = (chat?.participants || []).find(
      (entry) => String(entry?._id || entry) !== String(currentUser?._id || currentUser?.id || ""),
    );
    const name = `${participant?.identity?.firstName || ""} ${participant?.identity?.lastName || ""} ${participant?.identity?.username || ""}`;
    const message = chat?.lastMessageId?.content?.text || "";
    return `${name} ${message}`.toLowerCase().includes(normalizedSearch);
  });
  const filteredGroups = visibleGroups.filter((group) =>
    `${group?.basicInfo?.groupName || ""} ${group?.basicInfo?.description || ""}`
      .toLowerCase()
      .includes(normalizedSearch),
  );
  const filteredChannels = channelsToFilter.filter((channel) =>
    `${channel?.basicInfo?.name || ""} ${channel?.basicInfo?.description || ""}`
      .toLowerCase()
      .includes(normalizedSearch),
  );
  const findGroupChat = (groupId) =>
    (chats || []).find(
      (chat) =>
        String(chat?.groupId?._id || chat?.groupId || "") === String(groupId),
    );
  const activityTime = (value) => {
    const timestamp = value ? new Date(value).getTime() : 0;
    return Number.isFinite(timestamp) ? timestamp : 0;
  };
  const allActivityItems = [
    ...filteredChats.map((chat) => ({
      kind: "chat",
      item: chat,
      activityAt:
        chat?.lastMessageId?.createdAt || chat?.updatedAt || chat?.createdAt,
    })),
    ...filteredGroups.map((group) => {
      const chat = findGroupChat(group?._id);
      return {
        kind: "group",
        item: group,
        chat,
        activityAt:
          chat?.lastMessageId?.createdAt ||
          chat?.updatedAt ||
          group?.updatedAt ||
          group?.createdAt,
      };
    }),
    ...filteredChannels.map((channel) => ({
      kind: "channel",
      item: channel,
      activityAt:
        channel?.latestActivityAt || channel?.updatedAt || channel?.createdAt,
    })),
  ].sort((a, b) => activityTime(b.activityAt) - activityTime(a.activityAt));

  const handlePrivateChatSelect = (chat) => {
    if (!chat?._id) return;
    dispatch(setCurrentChat(chat));
    if (!isDesktop) {
      navigate("/chat", { state: { chatId: chat._id } });
      return;
    }
    setSelectedPane({ type: "chat", id: chat._id });
  };

  const handleGroupChatSelect = (chatId, chatObj = null) => {
    if (!chatId) return;
    if (chatObj) dispatch(setCurrentChat(chatObj));
    if (!isDesktop) {
      navigate("/chat", { state: { chatId } });
      return;
    }
    setSelectedPane({ type: "chat", id: chatId });
  };

  const handleDiscussionSelect = ({ chatId, discussion }) => {
    if (!chatId || !discussion) return;
    if (!isDesktop) {
      navigate("/chat", { state: { chatId, discussion } });
      return;
    }
    setSelectedPane({ type: "chat", id: chatId, discussion });
  };

  const handleChannelSelect = (channel) => {
    if (!channel?._id) return;
    dispatch(setCurrentChannel(channel));
    if (!isDesktop) {
      navigate("/channel");
      return;
    }
    setSelectedPane({ type: "channel", id: channel._id });
  };

  return (
    <div className="min-h-screen p-0 md:p-4">
      <div
        ref={layoutRef}
        className={`relative mx-auto grid h-screen max-w-[1400px] grid-cols-1 gap-0 md:h-[calc(100vh-2rem)] md:gap-3 ${isResizingSidebar ? "select-none cursor-col-resize" : ""}`}
        style={isDesktop ? { gridTemplateColumns: `${sidebarWidth}px minmax(0, 1fr)` } : undefined}
      >
        <aside className={`relative min-h-0 min-w-0 flex-col border-r border-[var(--border-color)] bg-[var(--surface-color)] p-3 shadow-[0_12px_30px_rgba(74,127,74,0.12)] md:rounded-2xl md:border ${!isDesktop && selectedPane.type ? "hidden" : "flex"}`}>
          <Nav
            onMenuClick={() => setIsMenuOpen(true)}
            onCreateGroup={() => openCreationModal("group")}
            onCreateChannel={() => openCreationModal("channel")}
            onOpenContacts={() => openCreationModal("contacts")}
            onSearchChange={setSearchValue}
          />

          <div className="mt-3 flex items-center gap-2 px-1">
            {[
              { id: "all", label: "All" },
              { id: "groups", label: "Groups" },
              { id: "channels", label: "Channels" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveFilter(item.id)}
                aria-pressed={activeFilter === item.id}
                aria-label={`Show ${item.label.toLowerCase()} conversations`}
                className={`rounded-full border px-5 py-2 text-sm font-semibold transition ${
                  activeFilter === item.id
                    ? "border-[#4a7f4a] bg-[#4a7f4a] text-white shadow-sm"
                    : "border-[var(--border-color)] bg-white/80 text-[#2f5b2f] hover:bg-[#eef6e8]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain rounded-xl bg-transparent p-0.5">
            {activeFilter === "all" && (
              <section className="rounded-2xl border border-[var(--border-color)] bg-white/90 p-2 shadow-sm">
                {(chatsStatus === "loading" ||
                  groupsStatus === "loading" ||
                  (channelSearchActive
                    ? channelSearchLoading
                    : channelStatus === "loading")) && (
                  <LoadingStream
                    label={channelSearchActive ? "Searching channels" : "Loading conversations"}
                    lines={3}
                    className="mb-2 rounded-xl border border-[var(--border-color)] bg-white/80 p-3"
                  />
                )}
                {chatsStatus === "failed" && <p className="px-2 py-2 text-xs text-red-600">{chatsError}</p>}
                {groupsStatus === "failed" && <p className="px-2 py-2 text-xs text-red-600">{groupsError}</p>}
                {channelSearchActive &&
                  !channelSearchLoading &&
                  channelSearchStatus === "failed" && (
                    <p className="px-2 py-2 text-xs text-red-600">{channelSearchError}</p>
                  )}
                {!channelSearchActive && channelStatus === "failed" && <p className="px-2 py-2 text-xs text-red-600">{channelError}</p>}
                {allActivityItems.map((entry) => {
                  if (entry.kind === "chat") {
                    return (
                      <ContentList
                        key={`chat-${entry.item._id}`}
                        chat={entry.item}
                        onSelect={handlePrivateChatSelect}
                        unreadCount={unreadCountByChat?.[entry.item._id] || 0}
                      />
                    );
                  }
                  if (entry.kind === "group") {
                    return (
                      <GroupList
                        key={`group-${entry.item._id}`}
                        group={entry.item}
                        onOpenChat={handleGroupChatSelect}
                        activityAt={entry.activityAt}
                        unreadCount={unreadCountByChat?.[entry.chat?._id || ""] || 0}
                      />
                    );
                  }
                  return (
                    <ChannelList
                      key={`channel-${entry.item._id}`}
                      channel={entry.item}
                      onSelect={handleChannelSelect}
                      activityAt={entry.activityAt}
                      unreadCount={unreadCountByChannel?.[entry.item._id] || 0}
                    />
                  );
                })}
                {chatsStatus !== "loading" &&
                  groupsStatus !== "loading" &&
                  !(channelSearchActive
                    ? channelSearchLoading || channelSearchStatus === "failed"
                    : channelStatus === "loading") &&
                  allActivityItems.length === 0 && (
                  <EmptyState
                    icon={normalizedSearch ? Search : MessageCircle}
                    title={normalizedSearch ? "No matching conversations" : "No conversations yet"}
                    description={normalizedSearch ? "Try a different name or message." : "Find someone to start a private conversation."}
                    actionLabel={normalizedSearch ? undefined : "Find contacts"}
                    onAction={() => openCreationModal("contacts")}
                    className="min-h-52"
                  />
                )}
              </section>
            )}

            {activeFilter === "groups" && <section className="rounded-2xl border border-[var(--border-color)] bg-white/90 p-2 shadow-sm">
            {groupsStatus === "loading" && (
              <LoadingStream
                label="Loading groups"
                lines={3}
                className="mb-2 rounded-xl border border-[var(--border-color)] bg-white/80 p-3"
              />
            )}
            {groupsStatus === "failed" && (
              <p className="px-2 py-2 text-xs text-red-600">{groupsError}</p>
            )}
            {filteredGroups.map((group) => (
              <GroupList
                key={group._id}
                group={group}
                onOpenChat={handleGroupChatSelect}
                activityAt={findGroupChat(group?._id)?.lastMessageId?.createdAt || findGroupChat(group?._id)?.updatedAt || group?.updatedAt || group?.createdAt}
                unreadCount={
                  unreadCountByChat?.[
                    (chats || []).find(
                      (chat) =>
                        String(chat?.groupId?._id || chat?.groupId || "") ===
                        String(group?._id || ""),
                    )?._id || ""
                  ] || 0
                }
              />
            ))}
            {groupsStatus !== "loading" && filteredGroups.length === 0 && (
              <EmptyState
                icon={normalizedSearch ? Search : UsersRound}
                title={normalizedSearch ? "No matching groups" : "No groups yet"}
                description={normalizedSearch ? "Try another search." : "Create a group to bring a conversation together."}
                actionLabel={normalizedSearch ? undefined : "Create group"}
                onAction={() => openCreationModal("group")}
              />
            )}
            </section>}

            {activeFilter === "channels" && <section className="rounded-2xl border border-[var(--border-color)] bg-white/90 p-2 shadow-sm">
            {(channelSearchActive ? channelSearchLoading : channelStatus === "loading") && (
              <LoadingStream
                label={channelSearchActive ? "Searching channels" : "Loading channels"}
                lines={3}
                className="mb-2 rounded-xl border border-[var(--border-color)] bg-white/80 p-3"
              />
            )}
            {channelSearchActive && !channelSearchLoading && channelSearchStatus === "failed" && (
              <p className="px-2 py-2 text-xs text-red-600">{channelSearchError}</p>
            )}
            {!channelSearchActive && channelStatus === "failed" && (
              <p className="px-2 py-2 text-xs text-red-600">{channelError}</p>
            )}
            {filteredChannels.map((channel) => (
              <ChannelList
                key={channel._id}
                channel={channel}
                onSelect={handleChannelSelect}
                activityAt={channel?.latestActivityAt || channel?.updatedAt || channel?.createdAt}
                unreadCount={unreadCountByChannel?.[channel._id] || 0}
              />
            ))}
            {!(channelSearchActive ? channelSearchLoading : channelStatus === "loading") &&
              !(channelSearchActive && channelSearchStatus === "failed") &&
              filteredChannels.length === 0 && (
              <EmptyState
                icon={normalizedSearch ? Search : Megaphone}
                title={normalizedSearch ? "No matching channels" : "No channels yet"}
                description={
                  normalizedSearch
                    ? "Try another name. Open a public channel to subscribe and join."
                    : "Create a channel to share updates with subscribers."
                }
                actionLabel={normalizedSearch ? undefined : "Create channel"}
                onAction={() => openCreationModal("channel")}
              />
            )}
            </section>}
          </div>
          <button
            type="button"
            role="separator"
            aria-label="Resize sidebar"
            aria-orientation="vertical"
            aria-valuemin={300}
            aria-valuemax={760}
            aria-valuenow={sidebarWidth}
            tabIndex={0}
            onPointerDown={(event) => {
              event.preventDefault();
              setIsResizingSidebar(true);
            }}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              const direction = event.key === "ArrowRight" ? 1 : -1;
              setSidebarWidth((width) => {
                const maxWidth = Math.max(300, Math.min(760, (layoutRef.current?.clientWidth || window.innerWidth) - 372));
                return Math.min(maxWidth, Math.max(300, width + direction * 20));
              });
            }}
            className="absolute right-[-8px] top-0 z-20 hidden h-full w-4 cursor-col-resize touch-none items-center justify-center bg-transparent outline-none after:h-12 after:w-1 after:rounded-full after:bg-transparent hover:after:bg-[#6fa63a]/50 focus-visible:after:bg-[#4a7f4a] md:flex"
          />
        </aside>

        <main className={`chat-wallpaper min-h-0 shadow-[0_12px_30px_rgba(74,127,74,0.12)] md:flex md:flex-col md:rounded-2xl md:border md:border-[var(--border-color)] ${selectedPane.type ? "flex flex-col" : "hidden"}`}>
          {selectedPane.type === "chat" && selectedPane.id ? (
            <React.Suspense
              fallback={
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
                  <LoadingStream
                    label="Loading chat"
                    lines={4}
                    className="rounded-2xl border border-[var(--border-color)] bg-white/75 p-4"
                  />
                </div>
              }
            >
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <Chat
                  chatId={selectedPane.id}
                  discussion={selectedPane.discussion}
                  onBack={() => setSelectedPane({ type: null, id: null })}
                />
              </div>
            </React.Suspense>
          ) : selectedPane.type === "channel" && selectedPane.id ? (
            <React.Suspense
              fallback={
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
                  <LoadingStream
                    label="Loading channel"
                    lines={4}
                    className="rounded-2xl border border-[var(--border-color)] bg-white/75 p-4"
                  />
                </div>
              }
            >
              <div className="min-h-0 flex-1 overflow-hidden">
                <Channel
                  onBack={() => setSelectedPane({ type: null, id: null })}
                  onOpenDiscussion={handleDiscussionSelect}
                />
              </div>
            </React.Suspense>
          ) : (
            <EmptyState
              icon={MessageCircle}
              title="Select a chat to view the conversation"
              description="Choose a conversation from the list, or find a contact to start chatting."
              actionLabel="Find contacts"
              onAction={() => openCreationModal("contacts")}
              className="flex-1"
            />
          )}
        </main>
      </div>
      {isMenuOpen && (
        <div className="fixed inset-0 z-[100] flex" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-black/35 backdrop-blur-[1px]"
            aria-label="Close menu"
            onClick={() => setIsMenuOpen(false)}
          />
          <div
            className="relative z-10 ml-0 h-full w-[min(22rem,calc(100vw-1rem))] max-w-full animate-[drawer-in_180ms_ease-out] shadow-2xl md:ml-[max(1rem,calc((100vw-1400px)/2+1rem))]"
            role="dialog"
            aria-modal="true"
            aria-label="Main menu"
          >
            <SideBar
              overlay
              onClose={() => setIsMenuOpen(false)}
              onOpenContacts={() => openCreationModal("contacts")}
              onCreateGroup={() => openCreationModal("group")}
              onCreateChannel={() => openCreationModal("channel")}
              onOpenProfile={() => openAccountModal("profile")}
              onOpenSettings={() => openAccountModal("settings")}
            />
          </div>
        </div>
      )}
      {creationModal === "group" && (
        <NewGroupForm onClose={() => setCreationModal(null)} />
      )}
      {creationModal === "channel" && (
        <NewChannelForm onClose={() => setCreationModal(null)} />
      )}
      {creationModal === "contacts" && (
        <Contacts modal onClose={() => setCreationModal(null)} />
      )}
      {accountModal && (
        <AppModal
          title={accountModal === "profile" ? "Profile" : "Privacy & Security"}
          onClose={() => setAccountModal(null)}
          size="lg"
        >
          <React.Suspense fallback={<LoadingStream label="Loading" lines={4} />}>
            {accountModal === "profile" ? (
              <MyProfile
                modal
                onClose={() => setAccountModal(null)}
                onOpenSettings={() => setAccountModal("settings")}
              />
            ) : (
              <Settings
                modal
                onOpenProfile={() => setAccountModal("profile")}
              />
            )}
          </React.Suspense>
        </AppModal>
      )}
      {storyModal && (
        <React.Suspense fallback={<LoadingStream label="Loading story" lines={4} />}>
          <Storycontent
            modal
            initialStoryId={storyModal.storyId}
            onClose={() => setStoryModal(null)}
          />
        </React.Suspense>
      )}
    </div>
  );
};

export default HomePage;
