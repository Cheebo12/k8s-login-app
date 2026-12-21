// Runs once per pod as a Kubernetes initContainer, before server.js starts.
// Makes sure the web login user (LOGIN_USER / LOGIN_PASSWORD) exists with the
// current password. It connects as the app's own MongoDB user, not as root.
// Exits non-zero on failure, so the pod doesn't start and Kubernetes retries.
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const { mongoUri } = require("./db");
const User = require("./user");

const loginUser = process.env.LOGIN_USER;
const loginPass = process.env.LOGIN_PASSWORD;

const MAX_TRIES = 20;
const RETRY_MS = 3000;

async function connectWithRetry() {
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(mongoUri(), { serverSelectionTimeoutMS: 5000 });
      return;
    } catch (err) {
      if (/auth/i.test(err.message)) {
        // Retrying won't help: MongoDB rejects the app user's credentials.
        console.error(
          "MongoDB rejected the app user from mongo-secret. MongoDB only creates users " +
          "when its volume is empty, so changing the Secret alone is not enough. " +
          "See 'Change the credentials' in README.md."
        );
        throw err;
      }
      if (attempt >= MAX_TRIES) throw err;
      console.log(`MongoDB not reachable yet (try ${attempt}/${MAX_TRIES}): ${err.message}`);
      await new Promise((r) => setTimeout(r, RETRY_MS));
    }
  }
}

async function syncLoginUser() {
  const user = await User.findOne({ username: loginUser });
  if (user && (await bcrypt.compare(loginPass, user.password))) {
    console.log(`Login user "${loginUser}" is up to date`);
    return;
  }
  const hash = await bcrypt.hash(loginPass, 10);
  await User.updateOne({ username: loginUser }, { $set: { password: hash } }, { upsert: true });
  console.log(`${user ? "Updated password of" : "Created"} login user "${loginUser}"`);
}

async function main() {
  if (!loginUser || !loginPass) throw new Error("LOGIN_USER and LOGIN_PASSWORD must be set");
  await connectWithRetry();
  console.log("MongoDB connected");
  await User.init(); // build the unique index on username

  for (let attempt = 1; ; attempt++) {
    try {
      return await syncLoginUser();
    } catch (err) {
      // Another pod created the user at the same moment: check again.
      if (err.code === 11000 && attempt < 3) continue;
      throw err;
    }
  }
}

main()
  .catch((err) => {
    console.error("createuser failed:", err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
