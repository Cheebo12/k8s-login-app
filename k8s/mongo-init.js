// Runs once, when MongoDB starts with an empty data volume
// (files in /docker-entrypoint-initdb.d). Creates the app's own user, which can
// only read and write the app database. The root admin is not used by the app.
const dbName = process.env.MONGO_APP_DB || "simple-login-app";
db.getSiblingDB(dbName).createUser({
  user: process.env.MONGO_APP_USER,
  pwd: process.env.MONGO_APP_PASSWORD,
  roles: [{ role: "readWrite", db: dbName }],
});
print(`Created app user "${process.env.MONGO_APP_USER}" with readWrite on ${dbName}`);
