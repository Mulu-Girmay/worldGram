const User = require("../Models/User");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const { generateAccessToken, generateRefreshToken } = require("../utils/token");
const sanitizeUser = (user) => {
  const u = user.toObject ? user.toObject() : user;
  if (u.identity) {
    delete u.identity.password;
    delete u.identity.refreshToken;
  }
  delete u.refreshToken;
  return u;
};
let hashPassword = async (plainPassword) => {
  const saltRounds = 10;
  const hash = await bcrypt.hash(plainPassword, saltRounds);
  return hash;
};

const escapeRegex = (value = "") =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ALLOWED_PRIVACY_VALUES = new Set(["everyone", "contacts", "nobody"]);
exports.RegisterUser = async (req, res) => {
  const { phoneNumber, password, username, firstName, lastName, Bio } =
    req.body;
  let hashedPassword = await hashPassword(password);
  try {
    const isProd = process.env.NODE_ENV === "production";
    let newUser = new User({
      identity: {
        phoneNumber: phoneNumber,
        password: hashedPassword,
        username: username,
        firstName: firstName,
        lastName: lastName,
        Bio: Bio,
      },
    });
    const accessToken = generateAccessToken(newUser._id);
    const refreshToken = generateRefreshToken(newUser._id);
    newUser.identity.refreshToken = refreshToken;
    await newUser.save();

    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax",
    });

    res.cookie("accessToken", accessToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax",
    });

    return res.status(201).json({
      user: sanitizeUser(newUser),
      accessToken,
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};
exports.login = async (req, res) => {
  try {
    const isProd = process.env.NODE_ENV === "production";
    const { phoneNumber, password } = req.body;
    const user = await User.findOne({
      "identity.phoneNumber": phoneNumber,
    });
    if (!user) {
      return res.status(404).json({ message: "Phone Number Not found" });
    }
    const isMatch = await bcrypt.compare(password, user.identity.password);
    if (!isMatch) {
      return res.status(401).json({ message: "Wrong Password" });
    }
    const accessToken = generateAccessToken(user._id);
    const refreshToken = generateRefreshToken(user._id);
    user.identity.refreshToken = refreshToken;
    await user.save();
    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax",
    });

    res.cookie("accessToken", accessToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax",
    });

    return res.status(200).json({
      user: sanitizeUser(user),
      accessToken,
      message: "Login Successful",
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

// sanitizeUser moved to top

exports.getMe = async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ err: "User not found" });
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    res.status(500).json({ err: "Failed to fetch profile" });
  }
};

exports.getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ err: "User not found" });
    res.json(sanitizeUser(user));
  } catch (err) {
    res.status(500).json({ err: "Failed to fetch user" });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      username,
      Bio,
      profileUrl,
      phoneNumber,
      bioLink,
      personalChannelUsername,
      emojiStatus,
    } = req.body;
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ err: "User not found" });

    if (typeof firstName === "string") user.identity.firstName = firstName;
    if (typeof lastName === "string") user.identity.lastName = lastName;
    if (typeof username === "string") user.identity.username = username;
    if (typeof phoneNumber === "string")
      user.identity.phoneNumber = phoneNumber;
    if (typeof Bio === "string") user.identity.Bio = Bio;
    if (typeof bioLink === "string") user.identity.bioLink = bioLink;
    if (typeof personalChannelUsername === "string") {
      user.identity.personalChannelUsername = personalChannelUsername;
    }
    if (typeof emojiStatus === "string") {
      user.identity.emojiStatus = emojiStatus;
    }
    if (req.file?.filename) {
      user.identity.profileUrl = req.file.filename;
    } else if (typeof profileUrl === "string") {
      user.identity.profileUrl = profileUrl;
    }

    await user.save();
    res.json({ message: "Profile updated", user: sanitizeUser(user) });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ err: "Username already exists" });
    }
    res.status(500).json({ err: "Failed to update profile" });
  }
};

exports.updatePrivacy = async (req, res) => {
  try {
    const { privacyLastSeen, privacyProfilePhoto, privacyPhoneNumber } =
      req.body;
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ err: "User not found" });

    const updates = [
      ["privacyLastSeen", privacyLastSeen],
      ["privacyProfilePhoto", privacyProfilePhoto],
      ["privacyPhoneNumber", privacyPhoneNumber],
    ];

    let changed = false;
    for (const [field, value] of updates) {
      if (typeof value !== "string") continue;
      const normalized = value.trim();
      if (!ALLOWED_PRIVACY_VALUES.has(normalized)) {
        return res.status(400).json({
          err: `Invalid value for ${field}. Use everyone, contacts, or nobody.`,
        });
      }
      user.privacySettings[field] = normalized;
      changed = true;
    }

    if (!changed) {
      return res.status(400).json({
        err: "No privacy settings were provided to update.",
      });
    }

    await user.save();
    res.json({
      message: "Privacy updated",
      privacy: user.privacySettings,
      user: sanitizeUser(user),
    });
  } catch (err) {
    res.status(500).json({ err: "Failed to update privacy" });
  }
};

exports.searchUsers = async (req, res) => {
  try {
    const q = (req.query.q || "").trim();
    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || 20, 1),
      50,
    );
    const query = {
      _id: mongoose.trusted({ $ne: req.userId }),
    };

    if (q && q.length < 2) {
      return res.json([]);
    }

    if (q) {
      const safeQ = escapeRegex(q);
      const digitsOnly = q.replace(/\D/g, "");
      query.$or = [
        {
          "identity.username": mongoose.trusted({
            $regex: safeQ,
            $options: "i",
          }),
        },
        {
          "identity.firstName": mongoose.trusted({
            $regex: safeQ,
            $options: "i",
          }),
        },
        {
          "identity.lastName": mongoose.trusted({
            $regex: safeQ,
            $options: "i",
          }),
        },
      ];

      if (digitsOnly.length >= 7) {
        query.$or.push({
          $and: [
            { "privacySettings.privacyPhoneNumber": "everyone" },
            {
              "identity.phoneNumber": mongoose.trusted({
                $regex: escapeRegex(digitsOnly),
              }),
            },
          ],
        });
      }
    }

    // With no search term this endpoint supplies the registered-user directory
    // used to start a DM. Keep search results bounded, but don't silently hide
    // every user after the first page when loading the directory.
    let usersQuery = User.find(query)
      .select(
        "identity.username identity.firstName identity.lastName identity.profileUrl AccountStatus.onlineStatus privacySettings.privacyLastSeen privacySettings.privacyProfilePhoto",
      )
      .sort({ _id: -1 });
    if (q) usersQuery = usersQuery.limit(limit);
    const users = await usersQuery;
    res.json(users.map(sanitizeUser));
  } catch (err) {
    res.status(500).json({ err: "Failed to search users" });
  }
};

exports.blockUser = async (req, res) => {
  try {
    const { userId } = req.body;
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ err: "User not found" });
    if (!user.security.blockedUsers) user.security.blockedUsers = [];
    if (!user.security.blockedUsers.includes(userId)) {
      user.security.blockedUsers.push(userId);
    }
    await user.save();
    res.json({ message: "User blocked" });
  } catch (err) {
    res.status(500).json({ err: "Failed to block user" });
  }
};

exports.unblockUser = async (req, res) => {
  try {
    const { userId } = req.body;
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ err: "User not found" });
    user.security.blockedUsers = (user.security.blockedUsers || []).filter(
      (id) => id.toString() !== userId,
    );
    await user.save();
    res.json({ message: "User unblocked" });
  } catch (err) {
    res.status(500).json({ err: "Failed to unblock user" });
  }
};
