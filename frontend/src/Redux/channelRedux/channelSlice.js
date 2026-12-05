import { createSlice } from "@reduxjs/toolkit";
import {
  listChannel,
  searchChannels,
  myChannel,
  findChannel,
  subscribeChannel,
  unsubscribeChannel,
  muteChannel,
  unmuteChannel,
  createChannel,
  updateChannel,
  deleteChannel,
  addAdmin,
  removeAdmin,
  updateAdminPermissions,
  getChannelRecentActions,
  getChannelAnalytics,
  suggestPost,
  getChannelUnreadCount,
} from "./channelThunk";
const initialState = {
  channel: [],
  channelSearch: [],
  channelSearchStatus: "idle",
  channelSearchError: null,
  channelSearchQuery: "",
  channelSearchRequestId: null,
  status: "idle",
  accessToken: null,
  error: null,
  channelStatus: "idle",
  myChannelStatus: "idle",
  findStatus: "idle",
  subscribeStatus: "idle",
  unsubscribeStatus: "idle",
  createStatus: "idle",
  updateStatus: "idle",
  deleteStatus: "idle",
  adminStatus: "idle",
  addAdminStatus: "idle",
  removeAdminStatus: "idle",
  initialized: false,
  nextCursor: null,
  channelFetchedAt: 0,
  myChannels: [],
  myNextCursor: null,
  myChannelsFetchedAt: 0,
  currentChannel: null,
  currentChannelFetchedAt: 0,
  lastMessage: null,
  unreadCountByChannel: {},
  unreadRequestByChannel: {},
  unreadStatus: "idle",
  muteStatus: "idle",
  unmuteStatus: "idle",
  adminPermissionsStatus: "idle",
  recentActions: [],
  recentActionsStatus: "idle",
  analyticsByChannel: {},
  analyticsStatus: "idle",
  suggestPostStatus: "idle",
};
const channelSlice = createSlice({
  name: "channel",
  initialState,
  reducers: {
    clearAuthError(state) {
      state.error = null;
    },
    setAccessToken(state, action) {
      state.accessToken = action.payload;
    },
    setCurrentChannel(state, action) {
      state.currentChannel = action.payload;
    },
    clearChannelSearch(state) {
      state.channelSearch = [];
      state.channelSearchStatus = "idle";
      state.channelSearchError = null;
      state.channelSearchQuery = "";
      state.channelSearchRequestId = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(listChannel.pending, (state) => {
        state.channelStatus = "loading";
        state.error = null;
      })
      .addCase(listChannel.fulfilled, (state, action) => {
        state.channelStatus = "succeeded";

        const payloadData = action.payload?.data ?? action.payload;

        const items =
          payloadData?.items || (Array.isArray(payloadData) ? payloadData : []);

        if (action.meta?.arg && action.meta.arg.cursor) {
          state.channel = [...(state.channel || []), ...items];
        } else {
          state.channel = items;
        }

        state.nextCursor = payloadData?.nextCursor || null;
        state.channelFetchedAt = Date.now();
        state.initialized = true;
      })
      .addCase(listChannel.rejected, (state, action) => {
        state.channelStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.error?.message ||
          "fetching failed";
        state.initialized = true;
      })

      .addCase(searchChannels.pending, (state, action) => {
        state.channelSearchStatus = "loading";
        state.channelSearchError = null;
        state.channelSearchQuery = String(action.meta.arg?.q || "").trim();
        state.channelSearchRequestId = action.meta.requestId;
      })
      .addCase(searchChannels.fulfilled, (state, action) => {
        if (state.channelSearchRequestId !== action.meta.requestId) return;
        state.channelSearchStatus = "succeeded";
        const payloadData = action.payload?.data ?? action.payload;
        state.channelSearch =
          payloadData?.items ||
          (Array.isArray(payloadData) ? payloadData : []);
        state.channelSearchRequestId = null;
      })
      .addCase(searchChannels.rejected, (state, action) => {
        if (state.channelSearchRequestId !== action.meta.requestId) return;
        state.channelSearchStatus = "failed";
        state.channelSearchError =
          action.payload?.err ||
          action.payload?.error ||
          action.payload?.message ||
          action.error?.message ||
          "Searching channels failed.";
        state.channelSearchRequestId = null;
      })

      // myChannel (user-owned/admin channels)
      .addCase(myChannel.pending, (state) => {
        state.myChannelStatus = "loading";
        state.error = null;
      })
      .addCase(myChannel.fulfilled, (state, action) => {
        state.myChannelStatus = "succeeded";
        const items =
          action.payload?.items ||
          (Array.isArray(action.payload) ? action.payload : []);
        if (action.meta?.arg && action.meta.arg.cursor) {
          state.myChannels = [...(state.myChannels || []), ...items];
        } else {
          state.myChannels = items;
        }
        state.myNextCursor = action.payload?.nextCursor || null;
        state.myChannelsFetchedAt = Date.now();
      })
      .addCase(myChannel.rejected, (state, action) => {
        state.myChannelStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.error?.message ||
          "fetching failed";
      })

      // findChannel (fetch single channel)
      .addCase(findChannel.pending, (state) => {
        state.findStatus = "loading";
        state.error = null;
      })
      .addCase(findChannel.fulfilled, (state, action) => {
        state.findStatus = "succeeded";
        state.currentChannel = action.payload || null;
        state.currentChannelFetchedAt = Date.now();
      })
      .addCase(findChannel.rejected, (state, action) => {
        state.findStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.error?.message ||
          "fetching failed";
      })

      // subscribe / unsubscribe (no channel object returned by backend, store message/status)
      .addCase(subscribeChannel.pending, (state) => {
        state.subscribeStatus = "loading";
        state.error = null;
      })
      .addCase(subscribeChannel.fulfilled, (state, action) => {
        state.subscribeStatus = "succeeded";
        state.lastMessage = action.payload?.message || null;
      })
      .addCase(subscribeChannel.rejected, (state, action) => {
        state.subscribeStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.error?.message ||
          "subscribe failed";
      })

      .addCase(unsubscribeChannel.pending, (state) => {
        state.unsubscribeStatus = "loading";
        state.error = null;
      })
      .addCase(unsubscribeChannel.fulfilled, (state, action) => {
        state.unsubscribeStatus = "succeeded";
        state.lastMessage = action.payload?.message || null;
      })
      .addCase(unsubscribeChannel.rejected, (state, action) => {
        state.unsubscribeStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.error?.message ||
          "unsubscribe failed";
      })
      .addCase(muteChannel.pending, (state) => {
        state.muteStatus = "loading";
        state.error = null;
      })
      .addCase(muteChannel.fulfilled, (state, action) => {
        state.muteStatus = "succeeded";
        state.lastMessage = action.payload?.message || null;
        if (state.currentChannel) {
          state.currentChannel.viewerState = {
            ...(state.currentChannel.viewerState || {}),
            isMuted: true,
          };
        }
      })
      .addCase(muteChannel.rejected, (state, action) => {
        state.muteStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.payload?.message ||
          action.error?.message ||
          "mute failed";
      })
      .addCase(unmuteChannel.pending, (state) => {
        state.unmuteStatus = "loading";
        state.error = null;
      })
      .addCase(unmuteChannel.fulfilled, (state, action) => {
        state.unmuteStatus = "succeeded";
        state.lastMessage = action.payload?.message || null;
        if (state.currentChannel) {
          state.currentChannel.viewerState = {
            ...(state.currentChannel.viewerState || {}),
            isMuted: false,
          };
        }
      })
      .addCase(unmuteChannel.rejected, (state, action) => {
        state.unmuteStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.payload?.message ||
          action.error?.message ||
          "unmute failed";
      })

      // createChannel
      .addCase(createChannel.pending, (state) => {
        state.createStatus = "loading";
        state.error = null;
      })
      .addCase(createChannel.fulfilled, (state, action) => {
        state.createStatus = "succeeded";
        state.lastMessage = action.payload?.message || null;
      })
      .addCase(createChannel.rejected, (state, action) => {
        state.createStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.error?.message ||
          "create failed";
      })

      // updateChannel
      .addCase(updateChannel.pending, (state) => {
        state.updateStatus = "loading";
        state.error = null;
      })
      .addCase(updateChannel.fulfilled, (state, action) => {
        state.updateStatus = "succeeded";
        state.lastMessage = action.payload?.message || null;
        if (action.payload?.updatedChannel) {
          // reflect update in currentChannel if it's the same
          if (
            state.currentChannel &&
            state.currentChannel._id === action.payload.updatedChannel._id
          ) {
            state.currentChannel = action.payload.updatedChannel;
          }
          // also update in channel list
          if (state.channel) {
            state.channel = state.channel.map((c) =>
              c._id === action.payload.updatedChannel._id
                ? action.payload.updatedChannel
                : c,
            );
          }
          if (state.myChannels) {
            state.myChannels = state.myChannels.map((c) =>
              c._id === action.payload.updatedChannel._id
                ? action.payload.updatedChannel
                : c,
            );
          }
        }
      })
      .addCase(updateChannel.rejected, (state, action) => {
        state.updateStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.error?.message ||
          "update failed";
      })

      // deleteChannel
      .addCase(deleteChannel.pending, (state) => {
        state.deleteStatus = "loading";
        state.error = null;
      })
      .addCase(deleteChannel.fulfilled, (state, action) => {
        state.deleteStatus = "succeeded";
        state.lastMessage = action.payload?.message || null;
        // remove from lists if id provided in meta arg
        const id = action.meta?.arg;
        if (id) {
          if (state.channel)
            state.channel = state.channel.filter((c) => c._id !== id);
          if (state.myChannels)
            state.myChannels = state.myChannels.filter((c) => c._id !== id);
          if (state.currentChannel && state.currentChannel._id === id)
            state.currentChannel = null;
        }
      })
      .addCase(deleteChannel.rejected, (state, action) => {
        state.deleteStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.error?.message ||
          "delete failed";
      })

      // addAdmin / removeAdmin
      .addCase(addAdmin.pending, (state) => {
        state.adminStatus = "loading";
        state.addAdminStatus = "loading";
        state.error = null;
      })
      .addCase(addAdmin.fulfilled, (state, action) => {
        state.adminStatus = "succeeded";
        state.addAdminStatus = "succeeded";
        state.lastMessage = action.payload?.message || null;
      })
      .addCase(addAdmin.rejected, (state, action) => {
        state.adminStatus = "failed";
        state.addAdminStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.payload?.message ||
          action.error?.message ||
          "admin action failed";
      })

      .addCase(removeAdmin.pending, (state) => {
        state.adminStatus = "loading";
        state.removeAdminStatus = "loading";
        state.error = null;
      })
      .addCase(removeAdmin.fulfilled, (state, action) => {
        state.adminStatus = "succeeded";
        state.removeAdminStatus = "succeeded";
        state.lastMessage = action.payload?.message || null;
      })
      .addCase(removeAdmin.rejected, (state, action) => {
        state.adminStatus = "failed";
        state.removeAdminStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.payload?.message ||
          action.error?.message ||
          "admin action failed";
      })
      .addCase(updateAdminPermissions.pending, (state) => {
        state.adminPermissionsStatus = "loading";
        state.error = null;
      })
      .addCase(updateAdminPermissions.fulfilled, (state, action) => {
        state.adminPermissionsStatus = "succeeded";
        state.lastMessage = action.payload?.message || null;
      })
      .addCase(updateAdminPermissions.rejected, (state, action) => {
        state.adminPermissionsStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.payload?.message ||
          action.error?.message ||
          "update admin permissions failed";
      })
      .addCase(getChannelRecentActions.pending, (state) => {
        state.recentActionsStatus = "loading";
      })
      .addCase(getChannelRecentActions.fulfilled, (state, action) => {
        state.recentActionsStatus = "succeeded";
        state.recentActions = action.payload?.items || [];
      })
      .addCase(getChannelRecentActions.rejected, (state, action) => {
        state.recentActionsStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.payload?.message ||
          action.error?.message ||
          "fetch recent actions failed";
      })
      .addCase(getChannelAnalytics.pending, (state) => {
        state.analyticsStatus = "loading";
      })
      .addCase(getChannelAnalytics.fulfilled, (state, action) => {
        state.analyticsStatus = "succeeded";
        const id = action.payload?.id;
        if (id) {
          state.analyticsByChannel[id] = action.payload?.data || {};
        }
      })
      .addCase(getChannelAnalytics.rejected, (state, action) => {
        state.analyticsStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.payload?.message ||
          action.error?.message ||
          "fetch analytics failed";
      })
      .addCase(suggestPost.pending, (state) => {
        state.suggestPostStatus = "loading";
      })
      .addCase(suggestPost.fulfilled, (state, action) => {
        state.suggestPostStatus = "succeeded";
        state.lastMessage = action.payload?.message || null;
      })
      .addCase(suggestPost.rejected, (state, action) => {
        state.suggestPostStatus = "failed";
        state.error =
          action.payload?.err ||
          action.payload?.error ||
          action.payload?.message ||
          action.error?.message ||
          "suggest post failed";
      })

      .addCase(getChannelUnreadCount.pending, (state, action) => {
        state.unreadStatus = "loading";
        state.unreadRequestByChannel[action.meta.arg] = action.meta.requestId;
      })
      .addCase(getChannelUnreadCount.fulfilled, (state, action) => {
        const id = action.payload?.id;
        if (state.unreadRequestByChannel[id] !== action.meta.requestId) return;
        state.unreadStatus = "succeeded";
        if (id) {
          state.unreadCountByChannel[id] = Number(
            action.payload?.unreadCount || 0,
          );
        }
        delete state.unreadRequestByChannel[id];
      })
      .addCase(getChannelUnreadCount.rejected, (state, action) => {
        if (
          state.unreadRequestByChannel[action.meta.arg] !== action.meta.requestId
        ) {
          return;
        }
        state.unreadStatus = "failed";
        delete state.unreadRequestByChannel[action.meta.arg];
      });
  },
});

export const {
  clearAuthError,
  setAccessToken,
  setCurrentChannel,
  clearChannelSearch,
} =
  channelSlice.actions;
export default channelSlice.reducer;
