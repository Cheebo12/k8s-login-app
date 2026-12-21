const request = require("supertest");
const bcrypt = require("bcryptjs");
const { createApp, LOGIN_FAILED } = require("../app");
const { mongoUri } = require("../db");

const HASH = bcrypt.hashSync("correct-password", 4);

function setup({ dbReady = true, users = { alice: HASH } } = {}) {
  const User = {
    findOne: jest.fn(async ({ username }) =>
      users[username] ? { username, password: users[username] } : null
    ),
  };
  return { app: createApp({ User, isDbReady: () => dbReady }), User };
}

const login = (app, body) => request(app).post("/login").type("form").send(body);

describe("health endpoints", () => {
  test("/healthz answers ok", async () => {
    const res = await request(setup().app).get("/healthz");
    expect(res.status).toBe(200);
  });

  test("/readyz is 200 when the database is connected", async () => {
    expect((await request(setup({ dbReady: true }).app).get("/readyz")).status).toBe(200);
  });

  test("/readyz is 503 when the database is not connected", async () => {
    expect((await request(setup({ dbReady: false }).app).get("/readyz")).status).toBe(503);
  });
});

describe("login", () => {
  test("GET / shows the login form", async () => {
    const res = await request(setup().app).get("/");
    expect(res.status).toBe(200);
    expect(res.text).toContain('<form method="POST" action="/login">');
  });

  test("right password logs in", async () => {
    const res = await login(setup().app, { username: "alice", password: "correct-password" });
    expect(res.status).toBe(200);
    expect(res.text).toBe("Login successful!");
  });

  test("wrong password and unknown user get the same answer", async () => {
    const { app } = setup();
    const wrongPass = await login(app, { username: "alice", password: "nope" });
    const noUser = await login(app, { username: "mallory", password: "nope" });
    expect(wrongPass.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(wrongPass.text).toBe(LOGIN_FAILED);
    expect(noUser.text).toBe(LOGIN_FAILED);
  });

  test("query operators in the form are not passed to MongoDB", async () => {
    const { app, User } = setup();
    // With extended parsing this would arrive as { username: { $ne: "x" } }
    // and match the first user in the collection.
    const res = await login(app, "username[$ne]=x&password=nope");
    expect(res.status).toBe(400);
    expect(User.findOne).not.toHaveBeenCalled();
  });

  test("missing fields are rejected without a database lookup", async () => {
    const { app, User } = setup();
    const res = await login(app, { username: "alice" });
    expect(res.status).toBe(400);
    expect(User.findOne).not.toHaveBeenCalled();
  });
});

describe("mongoUri", () => {
  test("uses the app user and escapes special characters", () => {
    const uri = mongoUri({ MONGO_APP_USER: "app", MONGO_APP_PASSWORD: "p@ss/w:rd", MONGO_HOST: "db" });
    expect(uri).toBe("mongodb://app:p%40ss%2Fw%3Ard@db:27017/simple-login-app");
  });
});
