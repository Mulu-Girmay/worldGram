import { createAsyncThunk } from "@reduxjs/toolkit";
import {
  addAdminApi,
  addChannelApi,
  channelUnreadCountApi,
  deleteChannelApi,
  getChannelAnalyticsApi,
  getChannelInviteLinkApi,
  getChannelRecentActionsApi,
  listChannelApi,
  listMyChannelApi,
  joinChannelByInviteTokenApi,
  muteChannelApi,
  removeAdminApi,
  specificChannelApi,
  suggestPostApi,
  subscribeChannelApi,
  unmuteChannelApi,
  unsubscribeChannelApi,
  updateAdminPermissionsApi,
  updateChannelApi,
} from "../../api/channelApi";
import { shouldFetchWithCache } from "../../utils/cache";

export const listChannel = createAsyncThunk(
  "listChannel",
  async (params = {}, { getState, rejectWithValue }) => {
    try {
      const token = getState().auth?.accessToken;
      return await listChannelApi(token, params);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "fetching channels failed" },
      );
    }
  },
  {
    condition: (params = {}, { getState }) => {
      if (params?.cursor || params?.force) return true;
      const { channelStatus, channelFetchedAt } = getState().channel || {};
      return shouldFetchWithCache({
        status: channelStatus,
        fetchedAt: channelFetchedAt,
        force: params?.force,
      });
    },
  },
);
export const searchChannels = createAsyncThunk(
  "channel/searchChannels",
  async ({ q }, { getState, rejectWithValue }) => {
    try {
      const query = String(q || "").trim();
      if (query.length < 2) {
        return rejectWithValue({
          message: "Enter at least two characters to search channels.",
        });
      }
      const token = getState().auth?.accessToken;
      return await listChannelApi(token, { q: query, limit: 20 });
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "searching channels failed" },
      );
    }
  },
);
export const myChannel = createAsyncThunk(
  "myChannel",
  async (params = {}, { getState, rejectWithValue }) => {
    try {
      const token = getState().auth?.accessToken;
      return await listMyChannelApi(token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "fetching your channel failed" },
      );
    }
  },
  {
    condition: (params = {}, { getState }) => {
      if (params?.cursor || params?.force) return true;
      const { myChannelStatus, myChannelsFetchedAt } = getState().channel || {};
      return shouldFetchWithCache({
        status: myChannelStatus,
        fetchedAt: myChannelsFetchedAt,
        force: params?.force,
      });
    },
  },
);
export const findChannel = createAsyncThunk(
  "findChannel",
  async (id, { getState, rejectWithValue }) => {
    try {
      const token = getState().auth?.accessToken;
      return await specificChannelApi(id, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "fetching  channel failed" },
      );
    }
  },
  {
    condition: (id, { getState }) => {
      if (!id) return false;
      const { currentChannel, findStatus, currentChannelFetchedAt } =
        getState().channel || {};
      if (String(currentChannel?._id || "") !== String(id)) return true;
      return shouldFetchWithCache({
        status: findStatus,
        fetchedAt: currentChannelFetchedAt,
      });
    },
  },
);
export const subscribeChannel = createAsyncThunk(
  "subscribeChannel",
  async (id, { getState, rejectWithValue }) => {
    try {
      if (!id) {
        return rejectWithValue({ message: "channel id is required" });
      }
      const token = getState().auth?.accessToken;
      return await subscribeChannelApi(id, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "subscribing  channel failed" },
      );
    }
  },
);
export const unsubscribeChannel = createAsyncThunk(
  "unsubscribeChannel",
  async (id, { getState, rejectWithValue }) => {
    try {
      if (!id) {
        return rejectWithValue({ message: "channel id is required" });
      }
      const token = getState().auth?.accessToken;
      return await unsubscribeChannelApi(id, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "unsubscribing  channel failed" },
      );
    }
  },
);
export const muteChannel = createAsyncThunk(
  "muteChannel",
  async (id, { getState, rejectWithValue }) => {
    try {
      if (!id) return rejectWithValue({ message: "channel id is required" });
      const token = getState().auth?.accessToken;
      return await muteChannelApi(id, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "muting channel failed" },
      );
    }
  },
);
export const unmuteChannel = createAsyncThunk(
  "unmuteChannel",
  async (id, { getState, rejectWithValue }) => {
    try {
      if (!id) return rejectWithValue({ message: "channel id is required" });
      const token = getState().auth?.accessToken;
      return await unmuteChannelApi(id, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "unmuting channel failed" },
      );
    }
  },
);
export const createChannel = createAsyncThunk(
  "createChannel",
  async (payload, { getState, rejectWithValue }) => {
    try {
      const token = getState().auth?.accessToken;
      return await addChannelApi(payload, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "adding channel failed" },
      );
    }
  },
);
export const updateChannel = createAsyncThunk(
  "updateChannel",
  async ({ id, payload }, { getState, rejectWithValue }) => {
    try {
      const token = getState().auth?.accessToken;
      return await updateChannelApi(id, payload, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "updating channel failed" },
      );
    }
  },
);
export const deleteChannel = createAsyncThunk(
  "deleteChannel",
  async (id, { getState, rejectWithValue }) => {
    try {
      const token = getState().auth?.accessToken;
      return await deleteChannelApi(id, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "deleting channel failed" },
      );
    }
  },
);

export const addAdmin = createAsyncThunk(
  "addAdmin",
  async ({ id, payload }, { getState, rejectWithValue }) => {
    try {
      const username = payload?.newAdminUsername?.trim();
      if (!id || !username) {
        return rejectWithValue({
          message: "channel id and newAdminUsername are required",
        });
      }
      const token = getState().auth?.accessToken;
      return await addAdminApi(id, { newAdminUsername: username }, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "adding admin failed" },
      );
    }
  },
);

export const removeAdmin = createAsyncThunk(
  "removeAdmin",
  async ({ id, payload }, { getState, rejectWithValue }) => {
    try {
      const username = payload?.adminUsername?.trim();
      if (!id || !username) {
        return rejectWithValue({
          message: "channel id and adminUsername are required",
        });
      }
      const token = getState().auth?.accessToken;
      return await removeAdminApi(id, { adminUsername: username }, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "removing admin failed" },
      );
    }
  },
);
export const updateAdminPermissions = createAsyncThunk(
  "updateAdminPermissions",
  async ({ id, payload }, { getState, rejectWithValue }) => {
    try {
      if (!id) return rejectWithValue({ message: "channel id is required" });
      const token = getState().auth?.accessToken;
      return await updateAdminPermissionsApi(id, payload, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "updating admin permissions failed" },
      );
    }
  },
);
export const getChannelRecentActions = createAsyncThunk(
  "getChannelRecentActions",
  async ({ id, params = {} }, { getState, rejectWithValue }) => {
    try {
      if (!id) return rejectWithValue({ message: "channel id is required" });
      const token = getState().auth?.accessToken;
      const data = await getChannelRecentActionsApi(id, params, token);
      return { id, items: data?.items || [] };
    } catch (err) {
      return rejectWithValue(
        err.response?.data || {
          message: "fetching channel recent actions failed",
        },
      );
    }
  },
);
export const getChannelAnalytics = createAsyncThunk(
  "getChannelAnalytics",
  async (id, { getState, rejectWithValue }) => {
    try {
      if (!id) return rejectWithValue({ message: "channel id is required" });
      const token = getState().auth?.accessToken;
      const data = await getChannelAnalyticsApi(id, token);
      return { id, data };
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "fetching channel analytics failed" },
      );
    }
  },
);
export const suggestPost = createAsyncThunk(
  "suggestPost",
  async ({ id, text }, { getState, rejectWithValue }) => {
    try {
      if (!id || !String(text || "").trim()) {
        return rejectWithValue({
          message: "channel id and suggestion text are required",
        });
      }
      const token = getState().auth?.accessToken;
      return await suggestPostApi(id, { text: String(text).trim() }, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "suggesting post failed" },
      );
    }
  },
);

export const getChannelInviteLink = createAsyncThunk(
  "getChannelInviteLink",
  async (id, { getState, rejectWithValue }) => {
    try {
      if (!id) return rejectWithValue({ message: "channel id is required" });
      const token = getState().auth?.accessToken;
      return await getChannelInviteLinkApi(id, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "fetching invite link failed" },
      );
    }
  },
);

export const joinChannelByInviteToken = createAsyncThunk(
  "joinChannelByInviteToken",
  async ({ inviteToken }, { getState, rejectWithValue }) => {
    try {
      if (!inviteToken) {
        return rejectWithValue({ message: "invite token is required" });
      }
      const token = getState().auth?.accessToken;
      return await joinChannelByInviteTokenApi(inviteToken, token);
    } catch (err) {
      return rejectWithValue(
        err.response?.data || { message: "joining channel failed" },
      );
    }
  },
);

export const getChannelUnreadCount = createAsyncThunk(
  "getChannelUnreadCount",
  async (id, { getState, rejectWithValue }) => {
    try {
      if (!id) {
        return rejectWithValue({ message: "channel id is required" });
      }
      const token = getState().auth?.accessToken;
      const data = await channelUnreadCountApi(id, token);
      return { id, unreadCount: Number(data?.unreadCount || 0) };
    } catch (err) {
      return rejectWithValue(
        err.response?.data || {
          message: "fetching channel unread count failed",
        },
      );
    }
  },
);
