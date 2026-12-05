const Chat = require("../Models/Chat");
const mongoose = require("mongoose");
const Message = require("../Models/Message");
const Channel = require("../Models/Channel");
const ChannelPost = require("../Models/ChannelPost");
const { reactToEntity } = require("../utils/reaction");
const { addViewToEntity } = require("../utils/view");
const { forwardEntity } = require("../utils/forward");
const Group = require("../Models/Group");
const GroupAction = require("../Models/GroupAction");
const User = require("../Models/User");

const ids = (arr = []) => arr.map((id) => id?.toString?.() || String(id));
const isAdmin = (group, userId) =>
  ids(group?.members?.admins || []).includes(String(userId));
const effectivePermissions = (group, userId) => {
  const base = {
    canSendMessages: true,
    canSendMedia: true,
    canSendPhotos: true,
    canSendVideos: true,
    canSendStickers: true,
    canSendGifs: true,
    canSendVoiceVideo: true,
    canAddMembers: true,
    canPinMessages: true,
    canEmbedLinks: true,
    canCreatePolls: true,
    canChangeChatInfo: false,
    ...(group?.permissions || {}),
  };
  const ex = (group?.permissions?.exceptions || []).find(
    (item) => item?.userId?.toString?.() === String(userId),
  );
  return ex ? { ...base, ...(ex?.overrides || {}) } : base;
};

const sanitizeGroupReadBy = (messages, group) => {
  const size = (group?.members?.members || []).length;
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  return (messages || []).map((message) => {
    const createdAt = new Date(message?.createdAt || 0).getTime();
    const tooOld = Date.now() - createdAt > sevenDaysMs;
    if (size >= 100 || tooOld) {
      const senderId =
        message?.identity?.senderId?._id || message?.identity?.senderId;
      return {
        ...(message.toObject?.() || message),
        state: {
          ...(message?.state || {}),
          readBy: senderId ? [senderId] : [],
        },
      };
    }
    return message;
  });
};

const logGroupAction = async (
  groupId,
  actorId,
  action,
  targetType,
  targetId,
  meta,
) => {
  try {
    await GroupAction.create({
      groupId,
      actorId,
      action,
      targetType: targetType || null,
      targetId: targetId || null,
      meta: meta || null,
    });
  } catch (error) {
    console.error("group action log error:", error?.message || error);
  }
};

const withViewerState = (chatDoc, userId) => {
  if (!chatDoc) return null;
  const chat = chatDoc.toObject ? chatDoc.toObject() : { ...chatDoc };
  const viewer = (chat?.viewerSettings || []).find(
    (item) => String(item?.userId || "") === String(userId || ""),
  );
  chat.viewerState = {
    isPinned:
      typeof viewer?.isPinned === "boolean"
        ? viewer.isPinned
        : Boolean(chat?.isPinned),
    isMuted:
      typeof viewer?.isMuted === "boolean"
        ? viewer.isMuted
        : Boolean(chat?.isMuted),
  };
  return chat;
};

const ensureChatParticipant = async (chatId, userId) => {
  const chat = await Chat.findById(chatId).select("participants");
  if (!chat) return { chat: null, isParticipant: false };
  const isParticipant = (chat.participants || [])
    .map((id) => id.toString())
    .includes(String(userId || ""));
  return { chat, isParticipant };
};

const getDiscussionThreadAccess = async (chat, userId, query) => {
  const channelId = query?.discussionChannelId;
  const postId = query?.discussionPostId;
  const chatGroupId = chat?.groupId?._id || chat?.groupId;
  if (!channelId && !postId) return { requested: false, authorized: false };
  if (
    !channelId ||
    !postId ||
    !mongoose.Types.ObjectId.isValid(channelId) ||
    !mongoose.Types.ObjectId.isValid(postId) ||
    chat?.type !== "group" ||
    !chatGroupId
  ) {
    return { requested: true, authorized: false };
  }

  const channel = await Channel.findById(channelId).select(
    "settings.isPublic settings.allowComments settings.discussionGroupId audience.subscribers ownership.ownerId ownership.admins",
  );
  const isChannelViewer =
    channel?.settings?.isPublic ||
    ids(channel?.audience?.subscribers || []).includes(String(userId)) ||
    String(channel?.ownership?.ownerId || "") === String(userId) ||
    ids(channel?.ownership?.admins || []).includes(String(userId));
  if (
    !channel ||
    !isChannelViewer ||
    !channel.settings?.allowComments ||
    String(channel.settings?.discussionGroupId || "") !== String(chatGroupId)
  ) {
    return { requested: true, authorized: false };
  }

  const post = await ChannelPost.findOne({ _id: postId, channelId }).select(
    "discussionGroupId discussionMessageId comments",
  );
  if (
    !post?.discussionMessageId ||
    String(post.discussionGroupId || "") !== String(chatGroupId)
  ) {
    return { requested: true, authorized: false };
  }

  const messageCommentIds = new Map();
  const messageIds = [post.discussionMessageId];
  for (const comment of post.comments || []) {
    if (comment.discussionMessageId) {
      messageIds.push(comment.discussionMessageId);
      messageCommentIds.set(
        String(comment.discussionMessageId),
        String(comment._id),
      );
    }
    for (const reply of comment.replies || []) {
      if (!reply.discussionMessageId) continue;
      messageIds.push(reply.discussionMessageId);
      messageCommentIds.set(
        String(reply.discussionMessageId),
        String(comment._id),
      );
    }
  }

  return {
    requested: true,
    authorized: true,
    messageIds,
    messageCommentIds,
  };
};

// Create private or group chat

exports.createChat = async (req, res) => {
  try {
    const type = req.params.groupId ? "group" : req.body?.type;
    let { participants } = req.body;
    if (!type) {
      return res.status(400).json({
        err: "Please provide a chat type.",
      });
    }
    if (type === "private") {
      if (!Array.isArray(participants) || participants.length < 1) {
        return res.status(400).json({
          err: "Please provide at least one participant.",
        });
      }
      const uniqueParticipants = [...new Set(participants.map(String))];
      if (!uniqueParticipants.includes(req.userId)) {
        uniqueParticipants.push(req.userId);
      }
      if (uniqueParticipants.length !== 2) {
        return res.status(400).json({
          err: "Private chats must include you and exactly one other user.",
        });
      }
      const otherParticipantId = uniqueParticipants.find(
        (id) => String(id) !== String(req.userId),
      );
      if (!mongoose.Types.ObjectId.isValid(otherParticipantId)) {
        return res.status(400).json({
          err: "Invalid participant id for private chat.",
        });
      }
      if (String(otherParticipantId) === String(req.userId)) {
        return res.status(400).json({
          err: "You cannot create a private chat with yourself.",
        });
      }
      const otherUserExists = await User.exists({ _id: otherParticipantId });
      if (!otherUserExists) {
        return res.status(404).json({
          err: "Private chat participant not found.",
        });
      }
      const existingChat = await Chat.findOne({
        type: "private",
        participants: mongoose.trusted({
          $all: uniqueParticipants,
          $size: 2,
        }),
      });
      if (existingChat) {
        return res.status(409).json({
          err: "A private chat between these participants already exists.",
          chatId: existingChat._id,
        });
      }
      const chat = await Chat.create({
        type,
        participants: uniqueParticipants,
      });
      return res.status(201).json({
        message: "successfully created chat",
        chatId: chat._id,
      });
    } else if (type === "group") {
      let group = await Group.findOne({
        _id: req.params.groupId,
      });
      if (!group) {
        return res.status(404).json({ err: "Group not found" });
      }
      const existingGroupChat = await Chat.findOne({
        type: "group",
        groupId: req.params.groupId,
      }).select("_id");
      if (existingGroupChat?._id) {
        return res.status(409).json({
          err: "Group chat already exists.",
          chatId: existingGroupChat._id,
        });
      }
      participants = group.members.members;
      if (!participants) {
        return res.status(400).json({
          err: "failed to fetch members.",
        });
      }
      const isMember = participants
        .map((id) => id.toString())
        .includes(req.userId);
      if (!isMember) {
        return res.status(403).json({
          err: "Only group members can create/open group chats.",
        });
      }
      const chat = await Chat.create({
        type,
        participants: participants,
        groupId: req.params.groupId,
      });
      return res.status(201).json({
        message: "successfully created chat",
        chatId: chat._id,
      });
    }
    return res.status(400).json({ err: "Unsupported chat type." });
  } catch (err) {
    res.status(500).json({ err: "Failed to create chat. Please try again." });
  }
};
exports.sendMessage = async (req, res) => {
  try {
    const { chatId } = req.params;
    const { text, replyToMessageId, topicId } = req.body;
    const senderId = req.userId;
    const normalizedText = String(text || "").trim();
    if (!chatId || !senderId || !normalizedText) {
      return res.status(400).json({
        err: "chatId and text are required to send a message.",
      });
    }

    const chat = await Chat.findById(chatId).select(
      "participants type groupId",
    );
    if (!chat) return res.status(404).json({ err: "Chat not found." });
    const isParticipant = chat.participants
      .map((id) => id.toString())
      .includes(senderId);
    if (!isParticipant) {
      return res.status(403).json({ err: "Not allowed to send message." });
    }
    const isGroupChat = chat?.type === "group" && chat?.groupId;
    let group = null;
    if (isGroupChat) {
      group = await Group.findById(chat.groupId);
      if (!group) return res.status(404).json({ err: "Group not found." });
      const perms = effectivePermissions(group, senderId);
      if (group?.settings?.broadcastOnlyAdmins && !isAdmin(group, senderId)) {
        return res.status(403).json({
          err: "Only admins can send messages in this broadcast group.",
        });
      }
      if (!perms.canSendMessages && !isAdmin(group, senderId)) {
        return res
          .status(403)
          .json({ err: "You are not allowed to send messages in this group." });
      }
      if (!perms.canEmbedLinks && /https?:\/\/\S+/i.test(String(text || ""))) {
        return res
          .status(403)
          .json({ err: "Links are not allowed in this group." });
      }
      const slowModeSeconds = Number(group?.settings?.slowModeSeconds || 0);
      if (slowModeSeconds > 0 && !isAdmin(group, senderId)) {
        const lastOwnMessage = await Message.findOne({
          "identity.chatId": chatId,
          "identity.senderId": senderId,
        })
          .sort({ createdAt: -1 })
          .select("createdAt");
        if (lastOwnMessage) {
          const diffSec =
            (Date.now() - new Date(lastOwnMessage.createdAt).getTime()) / 1000;
          if (diffSec < slowModeSeconds) {
            return res.status(429).json({
              err: `Slow mode enabled. Wait ${Math.ceil(slowModeSeconds - diffSec)}s.`,
            });
          }
        }
      }
    }

    // Save message
    const message = await Message.create({
      identity: {
        chatId,
        senderId,
      },
      Relations: {
        replyToMessageId: replyToMessageId || null,
        topicId: topicId || null,
      },
      state: {
        readBy: [senderId],
      },
      content: {
        ContentType: "text",
        text: normalizedText,
      },
    });

    // Update last message
    await Chat.findByIdAndUpdate(chatId, {
      lastMessageId: message._id,
    });

    // Emit via socket
    const io = req.app.get("io");
    const hydratedMessage = await Message.findById(message._id).populate({
      path: "identity.senderId",
      select:
        "identity.firstName identity.lastName identity.username identity.profileUrl identity.phoneNumber identity.personalChannelUsername identity.Bio identity.emojiStatus privacySettings.privacyPhoneNumber privacySettings.privacyLastSeen AccountStatus.onlineStatus AccountStatus.lastSeenAt AccountStatus.isPremium",
    });
    io.to(chatId).emit("new-message", hydratedMessage);
    if (group?._id) {
      await logGroupAction(
        group._id,
        senderId,
        "message_sent",
        "message",
        message._id,
        {
          topicId: topicId || null,
        },
      );
    }

    res.status(201).json(hydratedMessage);
  } catch (err) {
    res.status(500).json({ err: "Failed to send message. Please try again." });
  }
};
exports.getMessages = async (req, res) => {
  try {
    const { chatId } = req.params;
    const { topicId } = req.query;
    if (!chatId) {
      return res.status(400).json({ err: "chatId is required." });
    }

    const chat = await Chat.findById(chatId).select(
      "participants type groupId",
    );
    if (!chat) return res.status(404).json({ err: "Chat not found." });
    const isParticipant = chat.participants
      .map((id) => id.toString())
      .includes(req.userId);
    const discussionAccess = await getDiscussionThreadAccess(
      chat,
      req.userId,
      req.query,
    );
    if (
      discussionAccess.requested &&
      !discussionAccess.authorized
    ) {
      return res.status(403).json({ err: "Not allowed to view messages." });
    }
    if (!isParticipant && !discussionAccess.authorized) {
      return res.status(403).json({ err: "Not allowed to view messages." });
    }

    if (discussionAccess.authorized) {
      const messages = await Message.find({
        _id: mongoose.trusted({ $in: discussionAccess.messageIds }),
        "identity.chatId": chatId,
        "state.isDeleted": false,
      })
        .sort({ createdAt: 1 })
        .populate({
          path: "identity.senderId",
          select:
            "identity.firstName identity.lastName identity.username identity.profileUrl identity.personalChannelUsername identity.Bio identity.emojiStatus AccountStatus.isPremium",
        });
      return res.json(
        messages.map((message) => {
          const item = message.toObject?.() || message;
          const senderId =
            item?.identity?.senderId?._id || item?.identity?.senderId;
          return {
            ...item,
            state: {
              ...(item.state || {}),
              readBy: senderId ? [senderId] : [],
            },
            discussionCommentId:
              discussionAccess.messageCommentIds.get(String(message._id)) ||
              null,
          };
        }),
      );
    }

    const query = {
      "identity.chatId": chatId,
      "state.isDeleted": false,
    };
    if (topicId && mongoose.Types.ObjectId.isValid(topicId)) {
      query["Relations.topicId"] = topicId;
    }

    const messages = await Message.find(query).sort({ createdAt: 1 }).populate({
      path: "identity.senderId",
      select:
        "identity.firstName identity.lastName identity.username identity.profileUrl identity.phoneNumber identity.personalChannelUsername identity.Bio identity.emojiStatus privacySettings.privacyPhoneNumber privacySettings.privacyLastSeen AccountStatus.onlineStatus AccountStatus.lastSeenAt AccountStatus.isPremium",
    });

    if (chat?.type === "group" && chat?.groupId) {
      const group = await Group.findById(chat.groupId).select(
        "members.members",
      );
      return res.json(sanitizeGroupReadBy(messages, group));
    }
    return res.json(messages);
  } catch (err) {
    res
      .status(500)
      .json({ err: "Failed to fetch messages. Please try again." });
  }
};

exports.reactToMessage = async (req, res) => {
  try {
    const { chat, isParticipant } = await ensureChatParticipant(
      req.params.chatId,
      req.userId,
    );
    if (!chat) return res.status(404).json({ err: "Chat not found." });
    if (!isParticipant) return res.status(403).json({ err: "Not allowed." });

    const result = await reactToEntity({
      Model: Message,
      findQuery: {
        _id: req.params.messageId,
        "identity.chatId": req.params.chatId,
      },
      userId: req.userId,
      emoji: req.body.emoji,
      reactionsPath: "reactions",
    });

    if (result.status === 200) {
      const updatedMessage = await Message.findOne({
        _id: req.params.messageId,
        "identity.chatId": req.params.chatId,
      }).select("_id identity.chatId reactions");

      if (updatedMessage) {
        const io = req.app.get("io");
        io.to(req.params.chatId).emit("message-reaction-updated", {
          chatId: req.params.chatId,
          messageId: updatedMessage._id,
          reactions: updatedMessage.reactions || [],
        });
      }
    }

    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error(err);
    res.status(500).json({ err: err.message });
  }
};

exports.addViewToMessage = async (req, res) => {
  try {
    const { chat, isParticipant } = await ensureChatParticipant(
      req.params.chatId,
      req.userId,
    );
    if (!chat) return res.status(404).json({ err: "Chat not found." });
    if (!isParticipant) return res.status(403).json({ err: "Not allowed." });

    const result = await addViewToEntity({
      Model: Message,
      findQuery: {
        _id: req.params.messageId,
        "identity.chatId": req.params.chatId,
      },
      userId: req.userId,
      viewersPath: "state.readBy",
      notFoundMessage: "Message not found",
    });

    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error(err);
    res.status(500).json({ err: err.message });
  }
};

exports.forwardMessage = async (req, res) => {
  try {
    const { chat, isParticipant } = await ensureChatParticipant(
      req.params.chatId,
      req.userId,
    );
    if (!chat) return res.status(404).json({ err: "Chat not found." });
    if (!isParticipant) return res.status(403).json({ err: "Not allowed." });

    const targ = req.body.destination;
    if (!targ || !targ.type || !targ.id) {
      return res.status(400).json({ err: "Destination required!" });
    }
    if (!mongoose.Types.ObjectId.isValid(targ.id)) {
      return res.status(400).json({ err: "Invalid destination id." });
    }

    let targetModel;
    if (targ.type === "channel") {
      targetModel = ChannelPost;
    } else if (targ.type === "chat" || targ.type === "group") {
      targetModel = Message;
    } else {
      return res.status(400).json({ err: "Invalid destination type" });
    }

    if (targetModel === Message) {
      const destinationChat = await Chat.findById(targ.id).select(
        "participants type",
      );
      if (!destinationChat) {
        return res.status(404).json({ err: "Destination chat not found." });
      }
      if (
        !destinationChat.participants
          .map((id) => id.toString())
          .includes(req.userId)
      ) {
        return res.status(403).json({ err: "Not allowed to forward to this chat." });
      }
      const expectedType = targ.type === "group" ? "group" : "private";
      if (destinationChat.type !== expectedType) {
        return res.status(400).json({ err: "Invalid destination chat type." });
      }
    } else {
      const destinationChannel = await Channel.findById(targ.id).select(
        "ownership",
      );
      if (!destinationChannel) {
        return res.status(404).json({ err: "Destination channel not found." });
      }
      const isOwner =
        destinationChannel.ownership?.ownerId?.toString() === req.userId;
      const isAdmin = (destinationChannel.ownership?.admins || [])
        .map((id) => id.toString())
        .includes(req.userId);
      if (!isOwner && !isAdmin) {
        return res
          .status(403)
          .json({ err: "Only channel admins can forward messages to a channel." });
      }
      if (isAdmin && !isOwner) {
        const permissions =
          destinationChannel.ownership?.adminPermissions?.find(
            (entry) => entry.userId?.toString() === req.userId,
          )?.permissions;
        if (permissions && permissions.canPostMessages === false) {
          return res
            .status(403)
            .json({ err: "You cannot post messages to this channel." });
        }
      }
    }

    const forwardedMessage = await Message.findOne({
      _id: req.params.messageId,
      "identity.chatId": req.params.chatId,
    });
    if (!forwardedMessage) {
      return res.status(404).json({ err: "Message not found" });
    }

    const hasText = Boolean(forwardedMessage.content?.text);
    const hasMedia = Boolean(forwardedMessage.content?.mediaURL);
    if (!hasText && !hasMedia) {
      return res.status(400).json({ err: "Cannot forward empty message" });
    }

    const original = {
      type: "message",
      id: forwardedMessage._id,
      authorId: forwardedMessage.identity?.senderId,
    };

    let snapshot;
    if (targetModel === ChannelPost) {
      snapshot = {
        channelId: targ.id,
        authorId: req.userId,
        text: forwardedMessage.content?.text || null,
        media: hasMedia
          ? [
              {
                url: forwardedMessage.content.mediaURL,
                type: forwardedMessage.content.ContentType || null,
                size: forwardedMessage.content.fileSize || null,
              },
            ]
          : [],
      };
    } else {
      snapshot = {
        identity: { chatId: targ.id, senderId: req.userId },
        content: {
          ContentType: forwardedMessage.content?.ContentType || "text",
          text: forwardedMessage.content?.text || null,
          mediaURL: forwardedMessage.content?.mediaURL || null,
          fileName: forwardedMessage.content?.fileName || null,
          fileSize: forwardedMessage.content?.fileSize || null,
          duration: forwardedMessage.content?.duration || null,
        },
      };
    }

    const result = await forwardEntity({
      SourceModel: Message,
      TargetModel: targetModel,
      findQuery: {
        _id: req.params.messageId,
        "identity.chatId": req.params.chatId,
      },
      userId: req.userId,
      destination: targ,
      original,
      snapshot,
    });
    if (result.status === 201 && targetModel === Message) {
      await Chat.findByIdAndUpdate(targ.id, {
        lastMessageId: result.body._id,
      });
      const io = req.app.get("io");
      const hydratedMessage = await Message.findById(result.body._id).populate({
        path: "identity.senderId",
        select:
          "identity.firstName identity.lastName identity.username identity.profileUrl identity.phoneNumber identity.personalChannelUsername identity.Bio identity.emojiStatus privacySettings.privacyPhoneNumber privacySettings.privacyLastSeen AccountStatus.onlineStatus AccountStatus.lastSeenAt AccountStatus.isPremium",
      });
      io.to(targ.id).emit("new-message", hydratedMessage);
      return res.status(result.status).json(hydratedMessage);
    }
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error(err);
    res.status(500).json({ err: err.message });
  }
};

const parseLimit = (value, fallback = 20, max = 50) => {
  const n = parseInt(value, 10);
  if (Number.isNaN(n) || n <= 0) return fallback;
  return Math.min(n, max);
};

exports.listChats = async (req, res) => {
  try {
    const { cursor } = req.query;
    const limit = parseLimit(req.query.limit);
    const query = { participants: req.userId };
    if (cursor && mongoose.Types.ObjectId.isValid(cursor)) {
      query._id = { $lt: cursor };
    }

    const chats = await Chat.find(query)
      .sort({ _id: -1 })
      .limit(limit)
      .populate({
        path: "lastMessageId",
        populate: {
          path: "identity.senderId",
          select:
            "identity.firstName identity.lastName identity.username identity.profileUrl identity.phoneNumber identity.personalChannelUsername identity.Bio identity.emojiStatus privacySettings.privacyPhoneNumber privacySettings.privacyLastSeen AccountStatus.onlineStatus AccountStatus.lastSeenAt AccountStatus.isPremium",
        },
      })
      .populate({
        path: "participants",
        model: "User",
        select:
          "identity.firstName identity.lastName identity.username identity.profileUrl identity.phoneNumber identity.personalChannelUsername identity.Bio identity.emojiStatus privacySettings.privacyPhoneNumber privacySettings.privacyLastSeen AccountStatus.onlineStatus AccountStatus.lastSeenAt AccountStatus.isPremium",
      })
      .lean();

    const nextCursor =
      chats.length === limit ? chats[chats.length - 1]._id : null;

    const items = chats.map((chat) => withViewerState(chat, req.userId));
    res.json({ items, nextCursor });
  } catch (err) {
    res.status(500).json({ err: "Failed to list chats." });
  }
};

exports.getChatById = async (req, res) => {
  try {
    const { chatId } = req.params;
    const chat = await Chat.findById(chatId)
      .populate({
        path: "lastMessageId",
        populate: {
          path: "identity.senderId",
          select:
            "identity.firstName identity.lastName identity.username identity.profileUrl identity.phoneNumber identity.personalChannelUsername identity.Bio identity.emojiStatus privacySettings.privacyPhoneNumber privacySettings.privacyLastSeen AccountStatus.onlineStatus AccountStatus.lastSeenAt AccountStatus.isPremium",
        },
      })
      .populate({
        path: "participants",
        model: "User",
        select:
          "identity.firstName identity.lastName identity.username identity.profileUrl identity.phoneNumber identity.personalChannelUsername identity.Bio identity.emojiStatus privacySettings.privacyPhoneNumber privacySettings.privacyLastSeen AccountStatus.onlineStatus AccountStatus.lastSeenAt AccountStatus.isPremium",
      })
      .populate({
        path: "groupId",
        select: "basicInfo.groupName basicInfo.groupPhoto",
      });
    if (!chat) return res.status(404).json({ err: "Chat not found." });

    const isParticipant = chat.participants
      .map((p) => (p?._id ? p._id.toString() : p.toString()))
      .includes(req.userId);
    const discussionAccess = await getDiscussionThreadAccess(
      chat,
      req.userId,
      req.query,
    );
    if (
      (discussionAccess.requested && !discussionAccess.authorized) ||
      (!isParticipant && !discussionAccess.authorized)
    ) {
      return res.status(403).json({ err: "Not allowed to view this chat." });
    }

    const responseChat = withViewerState(chat, req.userId);
    if (!isParticipant) {
      responseChat.participants = [];
      responseChat.lastMessageId = null;
      responseChat.viewerSettings = [];
      responseChat.isPinned = false;
      responseChat.isMuted = false;
      responseChat.viewerState = { isPinned: false, isMuted: false };
    }
    res.json(responseChat);
  } catch (err) {
    res.status(500).json({ err: "Failed to get chat." });
  }
};

exports.getMessagesPaged = async (req, res) => {
  try {
    const { chatId } = req.params;
    const { cursor, topicId } = req.query;
    const limit = parseLimit(req.query.limit);

    const chat = await Chat.findById(chatId).select(
      "participants type groupId",
    );
    if (!chat) return res.status(404).json({ err: "Chat not found." });
    const isParticipant = chat.participants
      .map((id) => id.toString())
      .includes(req.userId);
    if (!isParticipant) {
      return res.status(403).json({ err: "Not allowed to view messages." });
    }

    const query = {
      "identity.chatId": chatId,
      "state.isDeleted": false,
    };
    if (topicId && mongoose.Types.ObjectId.isValid(topicId)) {
      query["Relations.topicId"] = topicId;
    }
    if (cursor && mongoose.Types.ObjectId.isValid(cursor)) {
      query._id = { $lt: cursor };
    }

    const messages = await Message.find(query)
      .sort({ _id: -1 })
      .limit(limit)
      .populate({
        path: "identity.senderId",
        select:
          "identity.firstName identity.lastName identity.username identity.profileUrl identity.phoneNumber identity.personalChannelUsername identity.Bio identity.emojiStatus privacySettings.privacyPhoneNumber privacySettings.privacyLastSeen AccountStatus.onlineStatus AccountStatus.lastSeenAt AccountStatus.isPremium",
      })
      .lean();

    const nextCursor =
      messages.length === limit ? messages[messages.length - 1]._id : null;

    if (chat?.type === "group" && chat?.groupId) {
      const group = await Group.findById(chat.groupId).select(
        "members.members",
      );
      return res.json({
        items: sanitizeGroupReadBy(messages, group),
        nextCursor,
      });
    }
    return res.json({ items: messages, nextCursor });
  } catch (err) {
    res.status(500).json({ err: "Failed to fetch messages." });
  }
};

exports.editMessage = async (req, res) => {
  try {
    const { chatId, messageId } = req.params;
    const normalizedText = String(req.body?.text || "").trim();
    if (!normalizedText)
      return res.status(400).json({ err: "Text is required." });

    const message = await Message.findById(messageId);
    if (!message) return res.status(404).json({ err: "Message not found." });
    if (message.identity.chatId.toString() !== chatId) {
      return res.status(400).json({ err: "Message not in this chat." });
    }
    if (message.identity.senderId.toString() !== req.userId) {
      return res.status(403).json({ err: "Not allowed to edit." });
    }

    message.content.text = normalizedText;
    message.state.isEdited = true;
    await message.save();
    const chat = await Chat.findById(chatId).select("groupId type");
    if (chat?.type === "group" && chat?.groupId) {
      await logGroupAction(
        chat.groupId,
        req.userId,
        "message_edited",
        "message",
        messageId,
      );
    }

    const io = req.app.get("io");
    const hydrated = await Message.findById(message._id).populate({
      path: "identity.senderId",
      select:
        "identity.firstName identity.lastName identity.username identity.profileUrl identity.phoneNumber identity.personalChannelUsername identity.Bio identity.emojiStatus privacySettings.privacyPhoneNumber privacySettings.privacyLastSeen AccountStatus.onlineStatus AccountStatus.lastSeenAt AccountStatus.isPremium",
    });
    if (io) io.to(chatId).emit("message-edited", hydrated);

    res.json({ message: "Message edited.", data: message });
  } catch (err) {
    res.status(500).json({ err: "Failed to edit message." });
  }
};

exports.deleteMessage = async (req, res) => {
  try {
    const { chatId, messageId } = req.params;
    const message = await Message.findById(messageId);
    if (!message) return res.status(404).json({ err: "Message not found." });
    if (message.identity.chatId.toString() !== chatId) {
      return res.status(400).json({ err: "Message not in this chat." });
    }
    if (message.identity.senderId.toString() !== req.userId) {
      return res.status(403).json({ err: "Not allowed to delete." });
    }

    message.state.isDeleted = true;
    message.content.text = null;
    message.content.mediaURL = null;
    await message.save();
    const chat = await Chat.findById(chatId).select("groupId type");
    if (chat?.type === "group" && chat?.groupId) {
      await logGroupAction(
        chat.groupId,
        req.userId,
        "message_deleted",
        "message",
        messageId,
      );
    }

    const io = req.app.get("io");
    if (io) io.to(chatId).emit("message-deleted", { chatId, messageId });

    res.json({ message: "Message deleted." });
  } catch (err) {
    res.status(500).json({ err: "Failed to delete message." });
  }
};

exports.sendMediaMessage = async (req, res) => {
  try {
    const { chatId } = req.params;
    const { text, replyToMessageId, topicId } = req.body;
    if (!req.file && !text) {
      return res.status(400).json({ err: "Text or media is required." });
    }

    const chat = await Chat.findById(chatId).select(
      "participants type groupId",
    );
    if (!chat) return res.status(404).json({ err: "Chat not found." });
    const isParticipant = chat.participants
      .map((id) => id.toString())
      .includes(req.userId);
    if (!isParticipant) {
      return res.status(403).json({ err: "Not allowed to send message." });
    }
    const isGroupChat = chat?.type === "group" && chat?.groupId;
    let group = null;
    if (isGroupChat) {
      group = await Group.findById(chat.groupId);
      if (!group) return res.status(404).json({ err: "Group not found." });
      const perms = effectivePermissions(group, req.userId);
      if (group?.settings?.broadcastOnlyAdmins && !isAdmin(group, req.userId)) {
        return res.status(403).json({
          err: "Only admins can send messages in this broadcast group.",
        });
      }
      if (!perms.canSendMedia && !isAdmin(group, req.userId)) {
        return res
          .status(403)
          .json({ err: "You are not allowed to send media in this group." });
      }
      if (req.file?.mimetype?.startsWith("image/") && !perms.canSendPhotos) {
        return res
          .status(403)
          .json({ err: "Sending photos is disabled in this group." });
      }
      if (req.file?.mimetype?.startsWith("video/") && !perms.canSendVideos) {
        return res
          .status(403)
          .json({ err: "Sending videos is disabled in this group." });
      }
    }

    const message = await Message.create({
      identity: { chatId, senderId: req.userId },
      Relations: {
        replyToMessageId: replyToMessageId || null,
        topicId: topicId || null,
      },
      state: {
        readBy: [req.userId],
      },
      content: {
        ContentType: req.file
          ? req.file.mimetype.startsWith("image/")
            ? "image"
            : req.file.mimetype.startsWith("video/")
              ? "video"
              : "file"
          : "text",
        text: text || null,
        mediaURL: (() => {
          if (!req.file) return null;
          const candidate = req.file.filename || null;
          if (
            typeof candidate === "string" &&
            /^https?:\/\//i.test(candidate)
          ) {
            return candidate;
          }
          if (req.file.destination && req.file.filename) {
            return `/${req.file.destination.replace(/\\\\/g, "/")}/${req.file.filename}`;
          }
          return candidate;
        })(),
        fileName: req.file ? req.file.originalname : null,
        fileSize: req.file ? req.file.size : null,
      },
    });

    await Chat.findByIdAndUpdate(chatId, {
      lastMessageId: message._id,
    });

    const io = req.app.get("io");
    const hydratedMessage = await Message.findById(message._id).populate({
      path: "identity.senderId",
      select:
        "identity.firstName identity.lastName identity.username identity.profileUrl identity.phoneNumber identity.personalChannelUsername identity.Bio identity.emojiStatus privacySettings.privacyPhoneNumber privacySettings.privacyLastSeen AccountStatus.onlineStatus AccountStatus.lastSeenAt AccountStatus.isPremium",
    });
    io.to(chatId).emit("new-message", hydratedMessage);
    if (group?._id) {
      await logGroupAction(
        group._id,
        req.userId,
        "media_message_sent",
        "message",
        message._id,
        {
          topicId: topicId || null,
        },
      );
    }

    res.status(201).json(hydratedMessage);
  } catch (err) {
    res.status(500).json({ err: "Failed to send media message." });
  }
};

exports.markChatRead = async (req, res) => {
  try {
    const { chatId } = req.params;
    const chat = await Chat.findById(chatId).select("participants");
    if (!chat) return res.status(404).json({ err: "Chat not found." });
    const isParticipant = chat.participants
      .map((id) => id.toString())
      .includes(req.userId);
    if (!isParticipant) {
      return res.status(403).json({ err: "Not allowed." });
    }

    await Message.updateMany(
      {
        "identity.chatId": chatId,
        "state.isDeleted": false,
        "state.readBy": mongoose.trusted({ $ne: req.userId }),
      },
      { $addToSet: { "state.readBy": req.userId } },
    );

    const io = req.app.get("io");
    io.to(chatId).emit("chat-read", {
      chatId,
      userId: req.userId,
    });

    res.json({ message: "Chat marked as read.", chatId, userId: req.userId });
  } catch (err) {
    res.status(500).json({ err: "Failed to mark read." });
  }
};

exports.getUnreadCount = async (req, res) => {
  try {
    const { chatId } = req.params;
    const chat = await Chat.findById(chatId).select("participants");
    if (!chat) return res.status(404).json({ err: "Chat not found." });
    const isParticipant = chat.participants
      .map((id) => id.toString())
      .includes(req.userId);
    if (!isParticipant) {
      return res.status(403).json({ err: "Not allowed." });
    }

    const count = await Message.countDocuments({
      "identity.chatId": chatId,
      "state.isDeleted": false,
      "state.readBy": mongoose.trusted({ $ne: req.userId }),
      "identity.senderId": mongoose.trusted({ $ne: req.userId }),
    });

    res.json({ count });
  } catch (err) {
    res.status(500).json({ err: "Failed to get unread count." });
  }
};

exports.updateChatSettings = async (req, res) => {
  try {
    const { chatId } = req.params;
    const { isPinned, isMuted } = req.body;
    const chat = await Chat.findById(chatId);
    if (!chat) return res.status(404).json({ err: "Chat not found." });
    const isParticipant = chat.participants
      .map((id) => id.toString())
      .includes(req.userId);
    if (!isParticipant) {
      return res.status(403).json({ err: "Not allowed." });
    }

    chat.viewerSettings = Array.isArray(chat.viewerSettings)
      ? chat.viewerSettings
      : [];
    const idx = chat.viewerSettings.findIndex(
      (item) => String(item?.userId || "") === String(req.userId),
    );
    const current =
      idx >= 0
        ? chat.viewerSettings[idx]
        : {
            userId: req.userId,
            isPinned: Boolean(chat.isPinned),
            isMuted: Boolean(chat.isMuted),
          };
    const next = {
      ...current,
      userId: req.userId,
      isPinned:
        typeof isPinned === "boolean" ? isPinned : Boolean(current.isPinned),
      isMuted:
        typeof isMuted === "boolean" ? isMuted : Boolean(current.isMuted),
    };
    if (idx >= 0) chat.viewerSettings[idx] = next;
    else chat.viewerSettings.push(next);
    await chat.save();

    res.json({
      message: "Chat settings updated.",
      chat: withViewerState(chat, req.userId),
    });
  } catch (err) {
    res.status(500).json({ err: "Failed to update chat settings." });
  }
};
