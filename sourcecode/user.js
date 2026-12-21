const mongoose = require("mongoose");

// username is unique, so two pods running createuser.js at once can't create
// the same user twice.
const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true }, // bcrypt hash
});

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
