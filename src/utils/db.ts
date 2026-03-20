// schemas

import { model, Schema, Types } from "mongoose";

const ranks = ["beginner", "mediocre", "advanced"];

const userSchema = new Schema({
    email: { type: String, unique: true },
    name: { type: String, unique: true },
    password: { type: String },
    gender: { type: String },
    phone: { type: String, unique: true },
    atchesPlayed: { type: Number, default: 0 },
    ranking: { type: Number, default: 0 },

    city: { type: String },
    isVenueManager: { type: Boolean, default: false },
});

const venueSchema = new Schema({
  name: { type: String },
  location: { type: String },
  city: { type: String },

  mapsLink: { type: String },
  phoneNumber: { type: String },
});

const teamSchema = new Schema({
  name: { type: String },

  hostId: { type: Types.ObjectId, ref: "user" },
  venueId: { type: Types.ObjectId, ref: "venue" },

  members: [{ type: Types.ObjectId, ref: "user" }],

  startTime: { type: Date, required: true }, // ✅ proper timestamp
  date: { type: Date }, // (optional now, kinda redundant)

  isLocked: { type: Boolean, default: false },
}, { timestamps: true }); // adds createdAt & updatedAt


const historySchema = new Schema({
  userId: { type: Types.ObjectId, ref: "user" },

  matches: [
    {
      type: Object, // snapshot of team
    },
  ],
});

const joinRequestSchema = new Schema({
  teamId: { type: Types.ObjectId, ref: "team" },
  userId: { type: Types.ObjectId, ref: "user" },
  status: { type: String, default: "pending" },
});

export const User = model("user", userSchema);
export const Venue = model("venue", venueSchema);
export const Team = model("team", teamSchema);
export const History = model("history", historySchema);
export const JoinRequest = model("join-request", joinRequestSchema);
