const mongoose = require("mongoose");
const { createApp } = require("./app");
const { mongoUri } = require("./db");
const User = require("./user");

const PORT = Number(process.env.PORT) || 3000;

const app = createApp({
  User,
  isDbReady: () => mongoose.connection.readyState === 1,
});

mongoose
  .connect(mongoUri())
  .then(() => console.log("MongoDB connected"))
  .catch((err) => {
    // Exit so Kubernetes restarts the pod instead of leaving it never ready.
    console.error("MongoDB connection error:", err.message);
    process.exit(1);
  });

const server = app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

// Graceful shutdown (SIGTERM)
process.on("SIGTERM", () => {
  console.log("SIGTERM signal received: closing HTTP server");
  server.close(() => {
    console.log("HTTP server closed");
    mongoose.connection
      .close(false)
      .then(() => {
        console.log("MongoDB connection closed");
        process.exit(0);
      })
      .catch((err) => {
        console.error("MongoDB close error:", err);
        process.exit(1);
      });
  });
});
