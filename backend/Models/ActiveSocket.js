const mongoose = require("mongoose");

const activeSocketSchema = new mongoose.Schema(
  {
    socketId: { type: String, required: true, unique: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
  },
  { versionKey: false },
);

module.exports = mongoose.model("ActiveSocket", activeSocketSchema);
