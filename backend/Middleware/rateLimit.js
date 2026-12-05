const RateLimitBucket = require("../Models/RateLimitBucket");

const defaultKeyBuilder = (req) => `${req.ip}:${req.baseUrl}:${req.path}`;

const createRateLimiter = ({
  windowMs = 60 * 1000,
  max = 60,
  keyBuilder = defaultKeyBuilder,
} = {}) => {
  if (windowMs <= 0 || max <= 0) {
    throw new Error("windowMs and max must be greater than zero");
  }

  return async (req, res, next) => {
    const now = new Date();
    const windowStart = new Date(
      Math.floor(now.getTime() / windowMs) * windowMs,
    );
    const windowEnd = new Date(windowStart.getTime() + windowMs);

    const updateBucket = () =>
      RateLimitBucket.findOneAndUpdate(
        { key: keyBuilder(req) },
        [
          {
            $set: {
              windowStart: {
                $cond: [
                  { $eq: ["$windowStart", windowStart] },
                  "$windowStart",
                  windowStart,
                ],
              },
              count: {
                $cond: [
                  { $eq: ["$windowStart", windowStart] },
                  { $add: [{ $ifNull: ["$count", 0] }, 1] },
                  1,
                ],
              },
              expiresAt: windowEnd,
            },
          },
        ],
        { new: true, upsert: true, updatePipeline: true },
      );

    try {
      let bucket;
      try {
        bucket = await updateBucket();
      } catch (err) {
        if (err?.code !== 11000) throw err;
        bucket = await updateBucket();
      }

      if (bucket.count > max) {
        res.set(
          "Retry-After",
          String(Math.max(1, Math.ceil((windowEnd.getTime() - now.getTime()) / 1000))),
        );
        return res.status(429).json({
          err: "Too many requests. Please try again later.",
        });
      }

      return next();
    } catch (err) {
      console.error("rate limiter store error:", err.message);
      return res.status(503).json({
        err: "Request protection is temporarily unavailable. Please retry.",
      });
    }
  };
};

module.exports = { createRateLimiter };
