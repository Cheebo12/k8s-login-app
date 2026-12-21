// MongoDB connection string for the app's own database user (not the root admin).
// The user lives in the app database, so that database is also the authSource.
function mongoUri(env = process.env) {
  const user = encodeURIComponent(env.MONGO_APP_USER ?? "");
  const pass = encodeURIComponent(env.MONGO_APP_PASSWORD ?? "");
  const host = env.MONGO_HOST || "mongodb-service";
  const port = env.MONGO_PORT || "27017";
  const db = env.MONGO_DB || "simple-login-app";
  return `mongodb://${user}:${pass}@${host}:${port}/${db}`;
}

module.exports = { mongoUri };
