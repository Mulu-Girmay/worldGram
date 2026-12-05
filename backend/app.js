const express = require("express");
const path = require("path");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");

const app = express();
const isProd = process.env.NODE_ENV === "production";

// Render terminates TLS at one trusted proxy. Override TRUST_PROXY when the
// deployment topology uses a different number of trusted proxy hops.
const trustProxy = process.env.TRUST_PROXY;
const trustedProxySetting =
  trustProxy === undefined
    ? isProd
      ? 1
      : false
    : trustProxy === "false"
      ? false
      : Number(trustProxy);
app.set(
  "trust proxy",
  trustedProxySetting,
);

app.disable("x-powered-by");
app.use(
  helmet({
    crossOriginResourcePolicy: false,
    contentSecurityPolicy: isProd ? undefined : false,
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));

const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
app.use(cookieParser());

app.use("/uploads", express.static(path.join(__dirname, "uploads")));

module.exports = app;
