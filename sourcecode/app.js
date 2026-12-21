// Express app without any database connection or port, so tests can load it
// with a fake User model. server.js wires in the real one.
const express = require("express");
const bcrypt = require("bcryptjs");

// One message for every failed login, so it doesn't reveal which usernames exist.
const LOGIN_FAILED = "Invalid username or password";

// Compared against when the user doesn't exist, so a missing user takes as
// long to reject as a wrong password.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

function createApp({ User, isDbReady }) {
  const app = express();
  app.disable("x-powered-by");

  // extended: false keeps every field a plain string. With extended: true,
  // username[$ne]=x would become a MongoDB query operator.
  app.use(express.urlencoded({ extended: false }));

  // Liveness: the process is up and answering.
  app.get("/healthz", (req, res) => res.send("ok"));

  // Readiness: only take traffic while the database connection is open.
  app.get("/readyz", (req, res) =>
    isDbReady() ? res.send("ready") : res.status(503).send("database not connected")
  );

  app.get("/", (req, res) => {
    res.send(`
    <h2>Login</h2>
    <form method="POST" action="/login">
      <input name="username" placeholder="Username" required /><br/>
      <input name="password" type="password" placeholder="Password" required /><br/>
      <button type="submit">Login</button>
    </form>
  `);
  });

  app.post("/login", async (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== "string" || typeof password !== "string") {
      return res.status(400).send(LOGIN_FAILED);
    }

    const user = await User.findOne({ username });
    const valid = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);

    if (!user || !valid) {
      return res.status(401).send(LOGIN_FAILED);
    }
    res.send("Login successful!");
  });

  return app;
}

module.exports = { createApp, LOGIN_FAILED };
