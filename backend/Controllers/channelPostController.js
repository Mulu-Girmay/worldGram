const Channel = require("../Models/Channel");
const ChannelPost = require("../Models/ChannelPost");
const ChannelAction = require("../Models/ChannelAction");
const Message = require("../Models/Message");
const Group = require("../Models/Group");
const mongoose = require("mongoose");
const { reactToEntity } = require("../utils/reaction");
const { addViewToEntity } = require("../utils/view");
const { forwardEntity } = require("../utils/forward");
const Chat = require("../Models/Chat");

const parseLimit = (value, fallback = 20, max = 50) => {
  const n = parseInt(value, 10);
  if (Number.isNaN(n) || n <= 0) return fallback;
  return Math.min(n, max);
};

const asStringIds = (arr = []) =>
  arr.map((id) => id?.toString?.() || String(id));
const POST_AUTHOR_SELECT =
  "_id identity.firstName identity.lastName identity.username";

const withPostAuthors = (query) =>
  query
    .populate("authorId", POST_AUTHOR_SELECT)
    .populate("comments.authorId", POST_AUTHOR_SELECT)
    .populate("comments.replies.authorId", POST_AUTHOR_SELECT);

const isChannelOwner = (channel, userId) =>
  Boolean(channel?.ownership?.ownerId?.toString?.() === String(userId));

const isChannelAdmin = (channel, userId) =>
  asStringIds(channel?.ownership?.admins || []).includes(String(userId));

const isOwnerOrAdmin = (channel, userId) =>
  isChannelOwner(channel, userId) || isChannelAdmin(channel, userId);

const hasAdminPermission = (channel, userId, key) => {
  if (isChannelOwner(channel, userId)) return true;
  if (!isChannelAdmin(channel, userId)) return false;
  const list = channel?.ownership?.adminPermissions || [];
  const found = list.find(
    (entry) => entry?.userId?.toString?.() === String(userId),
  );
  if (!found) return true;
  return Boolean(found?.permissions?.[key]);
};

const canViewChannel = (channel, userId) => {
  const isSubscriber = asStringIds(
    channel?.audience?.subscribers || [],
  ).includes(String(userId));
  return (
    channel?.settings?.isPublic ||
    isSubscriber ||
    isOwnerOrAdmin(channel, userId)
  );
};

const getPostDeepLink = (channel, postId) => {
  const publicBase = process.env.APP_PUBLIC_URL || "http://localhost:5173";
  return `${publicBase}/home?channel=${channel?._id}&post=${postId}`;
};

const logChannelAction = async ({
  channelId,
  actorId,
  action,
  targetType,
  targetId,
  meta,
}) => {
  try {
    await ChannelAction.create({
      channelId,
      actorId,
      action,
      targetType: targetType || null,
      targetId: targetId || null,
      meta: meta || null,
    });
  } catch (error) {
    console.error("channel action log error:", error?.message || error);
  }
};

const getDiscussionContext = async (channel) => {
  const groupId = channel?.settings?.discussionGroupId;
  if (!groupId) return null;
  const group = await Group.findById(groupId).select(
    "basicInfo.groupName members.members",
  );
  if (!group) return null;
  const chat = await Chat.findOne({ type: "group", groupId }).select("_id");
  if (!chat) return null;
  return { group, chat };
};

const createDiscussionMessage = async ({
  chatId,
  senderId,
  text,
  replyToMessageId = null,
}) =>
  Message.create({
    identity: { chatId, senderId },
    Relations: { replyToMessageId },
    state: { readBy: [senderId] },
    content: { ContentType: "text", text },
  });

const getPostDiscussionMessage = async ({
  channel,
  post,
  discussionGroupId,
  chatId,
}) => {
  if (
    String(post.discussionGroupId || "") === String(discussionGroupId) &&
    post.discussionMessageId
  ) {
    const existing = await Message.findById(post.discussionMessageId);
    if (existing) return { message: existing, created: false };
  }

  const senderId = post.authorId || channel.ownership?.ownerId;
  const media = post.media?.[0];
  const mediaType = String(media?.type || "").toLowerCase();
  const contentType = mediaType.startsWith("image/")
    ? "image"
    : mediaType.startsWith("video/")
      ? "video"
      : media
        ? "file"
        : "text";
  const message = await Message.create({
    identity: { chatId, senderId },
    state: { readBy: [senderId] },
    content: {
      ContentType: contentType,
      text: post.text || (media ? "" : "Channel post"),
      mediaURL: media?.url || null,
      fileSize: media?.size || null,
    },
  });

  post.discussionGroupId = discussionGroupId;
  post.discussionMessageId = message._id;
  await post.save();
  return { message, created: true };
};

const getCommentDiscussionMessage = async ({
  comment,
  discussionGroupId,
  chatId,
  postMessageId,
}) => {
  if (
    String(comment.discussionGroupId || "") === String(discussionGroupId) &&
    comment.discussionMessageId
  ) {
    const existing = await Message.findById(comment.discussionMessageId);
    if (existing) return { message: existing, created: false };
  }

  const message = await createDiscussionMessage({
    chatId,
    senderId: comment.authorId,
    text: comment.text,
    replyToMessageId: postMessageId,
  });
  comment.discussionGroupId = discussionGroupId;
  comment.discussionMessageId = message._id;
  return { message, created: true };
};

const publishDiscussionMessage = async (req, chatId, message) => {
  const hydrated = await Message.findById(message._id).populate({
    path: "identity.senderId",
    select: POST_AUTHOR_SELECT,
  });
  const io = req.app.get("io");
  if (io) io.to(String(chatId)).emit("new-message", hydrated);
};

exports.addPost = async (req, res) => {
  try {
    const { text, signatureTitle, isSilent } = req.body;
    const userId = req.userId;
    const channelId = req.params.id;
    const channel = await Channel.findById(channelId);

    // TEMP DEBUG: log incoming file and permission state to diagnose channel-only upload failures
    try {
      console.info("addPost debug: incoming", {
        userId,
        channelId,
        hasFile: Boolean(req.file),
        file: req.file
          ? {
              filename: req.file.filename,
              originalname: req.file.originalname,
              mimetype: req.file.mimetype,
              size: req.file.size,
              path: req.file.path || null,
            }
          : null,
      });
    } catch (dbgErr) {
      console.error("addPost debug log failed:", dbgErr?.message || dbgErr);
    }

    if (!channel) return res.status(404).json({ err: "Channel not found" });
    if (!hasAdminPermission(channel, userId, "canPostMessages")) {
      return res
        .status(403)
        .json({ err: "You are not authorized to post in this channel" });
    }

    const media =
      req.file && req.file.filename
        ? [
            {
              url: req.file.filename,
              type: req.file.mimetype || "file",
              size: req.file.size || 0,
            },
          ]
        : [];

    // TEMP DEBUG: inspect media variable before saving
    try {
      console.info("addPost debug: mediaVar", {
        type: typeof media,
        isArray: Array.isArray(media),
        json: (() => {
          try {
            return JSON.stringify(media);
          } catch (e) {
            return String(media);
          }
        })(),
      });
    } catch (dbgErr) {
      console.error("addPost media debug failed:", dbgErr?.message || dbgErr);
    }

    // Normalize media to ensure it's an array of plain objects (not stringified)
    let normalizedMedia = [];
    try {
      if (Array.isArray(media)) {
        normalizedMedia = media.map((item) => {
          if (typeof item === "string") {
            try {
              return JSON.parse(item);
            } catch (e) {
              try {
                return JSON.parse(item.replace(/'/g, '"'));
              } catch (e2) {
                return item;
              }
            }
          }
          return item;
        });
      } else if (typeof media === "string") {
        try {
          normalizedMedia = JSON.parse(media);
        } catch (e) {
          try {
            normalizedMedia = JSON.parse(media.replace(/'/g, '"'));
          } catch (e2) {
            normalizedMedia = [media];
          }
        }
      } else {
        normalizedMedia = media || [];
      }
    } catch (normErr) {
      console.error("media normalization failed:", normErr?.message || normErr);
      normalizedMedia = media || [];
    }

    const newPost = new ChannelPost({
      channelId,
      authorId: userId,
      text: String(text || "").trim() || null,
      media: normalizedMedia,
      isSilent: Boolean(isSilent),
      authorSignature: {
        show: Boolean(channel?.settings?.showAuthorSignatures),
        title: signatureTitle ? String(signatureTitle).trim() : null,
      },
    });
    newPost.deepLink = getPostDeepLink(channel, newPost._id);
    await newPost.save();
    await logChannelAction({
      channelId,
      actorId: userId,
      action: "post_created",
      targetType: "post",
      targetId: newPost._id,
      meta: { isSilent: Boolean(isSilent) },
    });

    res.json({
      message: "post created successfully",
      post: newPost,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ err: "Post creation failed" });
  }
};

exports.editPost = async (req, res) => {
  try {
    const { text, isPinned, isSilent, signatureTitle } = req.body;
    const userId = req.userId;
    const { channelId, postId } = req.params;

    const channel = await Channel.findById(channelId);
    if (!channel) return res.status(404).json({ err: "Channel not found" });

    const post = await ChannelPost.findById(postId);
    if (!post) return res.status(404).json({ err: "Post not found" });
    if (post.channelId.toString() !== channelId) {
      return res.status(403).json({ err: "You are in the wrong channel" });
    }

    const canEditOwn = post.authorId?.toString?.() === String(userId);
    const canEditAny = hasAdminPermission(
      channel,
      userId,
      "canEditMessagesOfOthers",
    );
    if (!canEditOwn && !canEditAny) {
      return res
        .status(403)
        .json({ err: "You are not allowed to edit this post" });
    }

    const mediaUpdate =
      req.file && req.file.filename
        ? [
            {
              url: req.file.filename,
              type: req.file.mimetype || "file",
              size: req.file.size || 0,
            },
          ]
        : post.media;

    const updatedPost = await ChannelPost.findByIdAndUpdate(
      postId,
      {
        text: text ?? post.text,
        media: mediaUpdate,
        isPinned: isPinned ?? post.isPinned,
        isSilent: isSilent ?? post.isSilent,
        authorSignature: {
          show: Boolean(channel?.settings?.showAuthorSignatures),
          title: signatureTitle ?? post?.authorSignature?.title ?? null,
        },
      },
      { new: true },
    );
    await logChannelAction({
      channelId,
      actorId: userId,
      action: "post_edited",
      targetType: "post",
      targetId: postId,
    });

    res
      .status(200)
      .json({ message: "Post edited successfully", post: updatedPost });
  } catch (err) {
    console.error(err);
    res.status(500).json({ err: err.message });
  }
};

exports.reactToPost = async (req, res) => {
  try {
    const channel = await Channel.findById(req.params.channelId);
    if (!channel) return res.status(404).json({ err: "Channel not found" });
    if (!canViewChannel(channel, req.userId)) {
      return res.status(403).json({ err: "Not allowed to react to this post" });
    }

    const emoji = String(req.body?.emoji || "").trim();
    if (!emoji) return res.status(400).json({ err: "Emoji is required" });

    const allowed = channel?.settings?.allowedReactions || [];
    if (
      Array.isArray(allowed) &&
      allowed.length > 0 &&
      !allowed.includes(emoji)
    ) {
      return res
        .status(400)
        .json({ err: "Reaction is not allowed in this channel" });
    }

    const result = await reactToEntity({
      Model: ChannelPost,
      findQuery: { _id: req.params.postId, channelId: req.params.channelId },
      userId: req.userId,
      emoji,
      reactionsPath: "reactions",
    });

    if (result.status === 200) {
      const updatedPost = await ChannelPost.findOne({
        _id: req.params.postId,
        channelId: req.params.channelId,
      }).select("_id channelId reactions");

      if (updatedPost) {
        const io = req.app.get("io");
        io.to(`channel:${req.params.channelId}`).emit(
          "channel-post-reaction-updated",
          {
            channelId: req.params.channelId,
            postId: updatedPost._id,
            reactions: updatedPost.reactions || [],
          },
        );
      }
    }

    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error(err);
    res.status(500).json({ err: err.message });
  }
};

exports.addViewToPost = async (req, res) => {
  try {
    const result = await addViewToEntity({
      Model: ChannelPost,
      findQuery: { _id: req.params.postId, channelId: req.params.channelId },
      userId: req.userId,
      viewersPath: "viewedBy",
      notFoundMessage: "Post not found",
    });

    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error(err);
    res.status(500).json({ err: err.message });
  }
};

exports.addCommentToPost = async (req, res) => {
  try {
    const { channelId, postId } = req.params;
    const { text } = req.body;
    const userId = req.userId;

    if (!text || !text.trim()) {
      return res.status(400).json({ err: "Comment text required" });
    }

    const channel = await Channel.findById(channelId);
    if (!channel) return res.status(404).json({ err: "Channel not found" });
    if (!canViewChannel(channel, userId)) {
      return res.status(403).json({ err: "Not allowed to comment" });
    }
    if (
      !channel?.settings?.allowComments ||
      !channel?.settings?.discussionGroupId
    ) {
      return res.status(403).json({
        err: "Comments require an enabled discussion group",
      });
    }

    const post = await ChannelPost.findOne({ _id: postId, channelId });
    if (!post) return res.status(404).json({ err: "Post not found" });

    const discussion = await getDiscussionContext(channel);
    if (!discussion) {
      return res.status(409).json({
        err: "The linked discussion group is unavailable. Relink the group to enable comments.",
      });
    }
    const { message: postMessage, created: postMessageCreated } =
      await getPostDiscussionMessage({
        channel,
        post,
        discussionGroupId: discussion.group._id,
        chatId: discussion.chat._id,
      });
    const commentId = new mongoose.Types.ObjectId();
    const commentMessage = await createDiscussionMessage({
      chatId: discussion.chat._id,
      senderId: userId,
      text: text.trim(),
      replyToMessageId: postMessage._id,
    });
    const comment = {
      _id: commentId,
      authorId: userId,
      text: text.trim(),
      createdAt: new Date(),
      discussionGroupId: discussion.group._id,
      discussionMessageId: commentMessage._id,
      replies: [],
    };
    post.comments.push(comment);
    try {
      await post.save();
    } catch (error) {
      await Message.deleteOne({ _id: commentMessage._id });
      throw error;
    }
    await Chat.findByIdAndUpdate(discussion.chat._id, {
      lastMessageId: commentMessage._id,
    });
    if (postMessageCreated) {
      await publishDiscussionMessage(req, discussion.chat._id, postMessage);
    }
    await publishDiscussionMessage(req, discussion.chat._id, commentMessage);
    await logChannelAction({
      channelId,
      actorId: userId,
      action: "post_comment_added",
      targetType: "post",
      targetId: postId,
      meta: { discussionGroupId: discussion.group._id },
    });

    return res.status(201).json({ message: "Comment added" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ err: err.message });
  }
};

exports.replyToComment = async (req, res) => {
  try {
    const { channelId, postId, commentId } = req.params;
    const { text } = req.body;
    const userId = req.userId;

    if (!text || !text.trim()) {
      return res.status(400).json({ err: "Reply text required" });
    }

    const channel = await Channel.findById(channelId);
    if (!channel) return res.status(404).json({ err: "Channel not found" });
    if (!canViewChannel(channel, userId)) {
      return res.status(403).json({ err: "Not allowed to reply" });
    }
    if (
      !channel?.settings?.allowComments ||
      !channel?.settings?.discussionGroupId
    ) {
      return res.status(403).json({
        err: "Replies require an enabled discussion group",
      });
    }

    const post = await ChannelPost.findOne({ _id: postId, channelId });
    if (!post) return res.status(404).json({ err: "Post not found" });

    const comment = post.comments.id(commentId);
    if (!comment) return res.status(404).json({ err: "Comment not found" });

    const discussion = await getDiscussionContext(channel);
    if (!discussion) {
      return res.status(409).json({
        err: "The linked discussion group is unavailable. Relink the group to enable replies.",
      });
    }
    const { message: postMessage, created: postMessageCreated } =
      await getPostDiscussionMessage({
        channel,
        post,
        discussionGroupId: discussion.group._id,
        chatId: discussion.chat._id,
      });
    const {
      message: commentMessage,
      created: commentMessageCreated,
    } = await getCommentDiscussionMessage({
      comment,
      discussionGroupId: discussion.group._id,
      chatId: discussion.chat._id,
      postMessageId: postMessage._id,
    });
    if (commentMessageCreated || postMessageCreated) await post.save();
    const reply = {
      _id: new mongoose.Types.ObjectId(),
      authorId: userId,
      text: text.trim(),
      createdAt: new Date(),
    };
    const replyMessage = await createDiscussionMessage({
      chatId: discussion.chat._id,
      senderId: userId,
      text: text.trim(),
      replyToMessageId: commentMessage._id,
    });
    reply.discussionGroupId = discussion.group._id;
    reply.discussionMessageId = replyMessage._id;
    comment.replies.push(reply);
    try {
      await post.save();
    } catch (error) {
      await Message.deleteOne({ _id: replyMessage._id });
      throw error;
    }
    await Chat.findByIdAndUpdate(discussion.chat._id, {
      lastMessageId: replyMessage._id,
    });
    if (postMessageCreated) {
      await publishDiscussionMessage(req, discussion.chat._id, postMessage);
    }
    if (commentMessageCreated) {
      await publishDiscussionMessage(req, discussion.chat._id, commentMessage);
    }
    await publishDiscussionMessage(req, discussion.chat._id, replyMessage);
    await logChannelAction({
      channelId,
      actorId: userId,
      action: "post_comment_replied",
      targetType: "post",
      targetId: postId,
      meta: { discussionGroupId: discussion.group._id },
    });

    return res.status(201).json({ message: "Reply added" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ err: err.message });
  }
};

exports.openPostDiscussion = async (req, res) => {
  try {
    const { channelId, postId } = req.params;
    const channel = await Channel.findById(channelId);
    if (!channel) return res.status(404).json({ err: "Channel not found" });
    if (!canViewChannel(channel, req.userId)) {
      return res.status(403).json({ err: "Not allowed to view this discussion" });
    }
    if (
      !channel.settings?.allowComments ||
      !channel.settings?.discussionGroupId
    ) {
      return res.status(403).json({
        err: "This channel has no enabled discussion group",
      });
    }

    const post = await ChannelPost.findOne({ _id: postId, channelId });
    if (!post) return res.status(404).json({ err: "Post not found" });
    const discussion = await getDiscussionContext(channel);
    if (!discussion) {
      return res.status(409).json({
        err: "The linked discussion group is unavailable. Relink the group to enable comments.",
      });
    }

    const { message, created: postMessageCreated } = await getPostDiscussionMessage({
      channel,
      post,
      discussionGroupId: discussion.group._id,
      chatId: discussion.chat._id,
    });
    let postChanged = postMessageCreated;
    for (const comment of post.comments || []) {
      const {
        message: commentMessage,
        created: commentMessageCreated,
      } = await getCommentDiscussionMessage({
        comment,
        discussionGroupId: discussion.group._id,
        chatId: discussion.chat._id,
        postMessageId: message._id,
      });
      postChanged = postChanged || commentMessageCreated;
      for (const reply of comment.replies || []) {
        const existingReply =
          String(reply.discussionGroupId || "") ===
            String(discussion.group._id) && reply.discussionMessageId
            ? await Message.findById(reply.discussionMessageId)
            : null;
        if (existingReply) continue;
        const replyMessage = await createDiscussionMessage({
          chatId: discussion.chat._id,
          senderId: reply.authorId,
          text: reply.text,
          replyToMessageId: commentMessage._id,
        });
        reply.discussionGroupId = discussion.group._id;
        reply.discussionMessageId = replyMessage._id;
        postChanged = true;
      }
    }
    if (postChanged) await post.save();

    return res.json({
      chatId: discussion.chat._id,
      groupId: discussion.group._id,
      groupName: discussion.group.basicInfo?.groupName || "Discussion group",
      messageId: message._id,
    });
  } catch (err) {
    console.error("Failed to open post discussion:", err);
    return res.status(500).json({ err: "Failed to open post discussion" });
  }
};

exports.forwardPost = async (req, res) => {
  try {
    const { type, id } = req.body;
    if (!type || !id) {
      return res.status(400).json({ err: "Destination type and id required" });
    }

    let targetModel;
    if (type === "channel") {
      targetModel = ChannelPost;
    } else if (type === "chat") {
      targetModel = Chat;
    } else {
      return res.status(400).json({ err: "Invalid destination type" });
    }

    const forwardedPost = await ChannelPost.findById(req.params.postId);
    if (!forwardedPost) {
      return res.status(404).json({ err: "Post not found" });
    }
    const hasText = Boolean(forwardedPost.text);
    const hasMedia =
      Array.isArray(forwardedPost.media) && forwardedPost.media.length > 0;
    if (!hasText && !hasMedia) {
      return res.status(400).json({ err: "Cannot forward empty post" });
    }

    const result = await forwardEntity({
      SourceModel: ChannelPost,
      TargetModel: targetModel,
      findQuery: { _id: req.params.postId, channelId: req.params.channelId },
      userId: req.userId,
      destination: { type, id },
      original: {
        channelId: req.params.channelId,
        postId: req.params.postId,
      },
      snapshot: {
        text: forwardedPost.text || null,
        media: forwardedPost.media || [],
        authorId: req.userId,
        channelId: id,
      },
    });
    await logChannelAction({
      channelId: req.params.channelId,
      actorId: req.userId,
      action: "post_forwarded",
      targetType: "post",
      targetId: req.params.postId,
      meta: { destinationType: type, destinationId: id },
    });
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error(err);
    res.status(500).json({ err: err.message });
  }
};

exports.getChannelPosts = async (req, res) => {
  try {
    const { channelId } = req.params;
    const { cursor } = req.query;
    const limit = parseLimit(req.query.limit);

    const channel = await Channel.findById(channelId);
    if (!channel) return res.status(404).json({ err: "Channel not found" });
    if (!canViewChannel(channel, req.userId)) {
      return res.status(403).json({ err: "Not allowed to view posts" });
    }

    const query = { channelId };
    if (cursor && mongoose.Types.ObjectId.isValid(cursor)) {
      query._id = { $lt: cursor };
    }

    const posts = await withPostAuthors(
      ChannelPost.find(query).sort({ _id: -1 }).limit(limit),
    );
    const nextCursor =
      posts.length === limit ? posts[posts.length - 1]._id : null;

    res.json({
      items: posts,
      nextCursor,
      channelSettings: {
        allowComments: Boolean(channel?.settings?.allowComments),
        hasDiscussionGroup: Boolean(channel?.settings?.discussionGroupId),
        allowedReactions: channel?.settings?.allowedReactions || [],
        contentProtection: Boolean(channel?.settings?.contentProtection),
      },
    });
  } catch (err) {
    res.status(500).json({ err: "Failed to fetch posts" });
  }
};

exports.getChannelPostById = async (req, res) => {
  try {
    const { channelId, postId } = req.params;
    const channel = await Channel.findById(channelId);
    if (!channel) return res.status(404).json({ err: "Channel not found" });
    if (!canViewChannel(channel, req.userId)) {
      return res.status(403).json({ err: "Not allowed to view post" });
    }

    const post = await withPostAuthors(ChannelPost.findById(postId));
    if (!post) return res.status(404).json({ err: "Post not found" });
    if (post.channelId.toString() !== channelId) {
      return res.status(400).json({ err: "Post not in this channel" });
    }

    res.json(post);
  } catch (err) {
    res.status(500).json({ err: "Failed to fetch post" });
  }
};

exports.deletePost = async (req, res) => {
  try {
    const { channelId, postId } = req.params;
    const channel = await Channel.findById(channelId);
    if (!channel) return res.status(404).json({ err: "Channel not found" });

    const post = await ChannelPost.findById(postId);
    if (!post) return res.status(404).json({ err: "Post not found" });
    if (post.channelId.toString() !== channelId) {
      return res.status(400).json({ err: "Post not in this channel" });
    }

    const canDeleteOwn = post.authorId?.toString?.() === String(req.userId);
    const canDeleteAny = hasAdminPermission(
      channel,
      req.userId,
      "canDeleteMessages",
    );
    if (!canDeleteOwn && !canDeleteAny) {
      return res
        .status(403)
        .json({ err: "You are not allowed to delete this post" });
    }

    await ChannelPost.findByIdAndDelete(postId);
    await logChannelAction({
      channelId,
      actorId: req.userId,
      action: "post_deleted",
      targetType: "post",
      targetId: postId,
    });
    res.json({ message: "Post deleted" });
  } catch (err) {
    res.status(500).json({ err: "Failed to delete post" });
  }
};

exports.pinPost = async (req, res) => {
  try {
    const { channelId, postId } = req.params;
    const channel = await Channel.findById(channelId);
    if (!channel) return res.status(404).json({ err: "Channel not found" });
    if (!isOwnerOrAdmin(channel, req.userId)) {
      return res.status(403).json({ err: "You are not admin here" });
    }

    const post = await ChannelPost.findByIdAndUpdate(
      postId,
      { isPinned: true },
      { new: true },
    );
    if (!post) return res.status(404).json({ err: "Post not found" });
    await logChannelAction({
      channelId,
      actorId: req.userId,
      action: "post_pinned",
      targetType: "post",
      targetId: postId,
    });

    res.json({ message: "Post pinned", post });
  } catch (err) {
    res.status(500).json({ err: "Failed to pin post" });
  }
};

exports.unpinPost = async (req, res) => {
  try {
    const { channelId, postId } = req.params;
    const channel = await Channel.findById(channelId);
    if (!channel) return res.status(404).json({ err: "Channel not found" });
    if (!isOwnerOrAdmin(channel, req.userId)) {
      return res.status(403).json({ err: "You are not admin here" });
    }

    const post = await ChannelPost.findByIdAndUpdate(
      postId,
      { isPinned: false },
      { new: true },
    );
    if (!post) return res.status(404).json({ err: "Post not found" });
    await logChannelAction({
      channelId,
      actorId: req.userId,
      action: "post_unpinned",
      targetType: "post",
      targetId: postId,
    });

    res.json({ message: "Post unpinned", post });
  } catch (err) {
    res.status(500).json({ err: "Failed to unpin post" });
  }
};
