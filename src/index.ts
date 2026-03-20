import express, { Request, Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import bcrypt from "bcrypt";
import * as dotenv from "dotenv";
import cors from "cors";

import { authenticate, generateToken } from "./utils/middleware";
import { User, Team, Venue, JoinRequest } from "./utils/db";

dotenv.config();

const app = express();
app.use(express.json());
app.use(cors());

type AuthRequest = Request & {
  userId: string;
};

app.post("/api/v1/signup", async (req: Request, res: Response) => {
  const reqBody = z.object({
    email: z.string().email(),
    name: z.string().min(5).max(12),
    password: z.string().min(8).max(20),
  } as any);

  const parsed = reqBody.safeParse(req.body);

    console.log(parsed);

  if (!parsed.success) {
    return res.status(400).json({ message: "invalid creds" });
  }

  const { email, name, password } = parsed.data as {
        email: string;
        name: string;
        password: string;
    };  
    const hash_pwd = await bcrypt.hash(password, 10);

  try {
    const user = await User.create({
      email,
      name,
      password: hash_pwd,
    });

    const token = generateToken((user as any)._id.toString());

    return res.json({
      message: "signup successful",
      token,
    });
  } catch {
    return res.status(500).json({
      message: "User already exists",
    });
  }
});

app.post("/api/v1/signin", async (req: Request, res: Response) => {
  const { email, password } = req.body;

  try {
    const user = await User.findOne({ email });

    if (!user || !user.password) {
      return res.status(403).json({ message: "no user found" });
    }

    const pwd = await bcrypt.compare(password, user.password);

    if (!pwd) {
      return res.status(403).json({ message: "wrong password" });
    }

    const token = generateToken(user._id.toString());

    return res.json({ token });
  } catch {
    return res.status(500).json({
      message: "some issue with db",
    });
  }
});

app.use(authenticate);

app.get("/api/v1/user-details", async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId;

    const user = await User.findById(userId).select("-password");

    if (!user) {
      return res.status(404).json({ message: "user not found" });
    }

    return res.json({ user });
  } catch {
    return res.status(500).json({
      message: "error fetching user",
    });
  }
});

app.get("/api/v1/teams", async (req: Request, res: Response) => {
  try {
    const { city, venue } = req.query as {
      city?: string;
      venue?: string;
    };

    let filter: any = {};
    if (venue) filter.venueId = venue;

    let teams: any[];

    if (city) {
      teams = await Team.find(filter).populate({
        path: "venueId",
        match: { city },
      });

      teams = (teams as any[]).filter((t) => t.venueId !== null);
    } else {
      teams = await Team.find(filter).populate("venueId");
    }

    return res.json({ teams });
  } catch {
    return res.status(500).json({
      message: "error fetching teams",
    });
  }
});

app.post("/api/v1/create-team", async (req: Request, res: Response) => {
  const bodySchema = z.object({
    name: z.string().min(3),
    venueId: z.string(),
    date: z.string(),
    time: z.string(),
  });

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "invalid input" });
  }

  const { name, venueId, date, time } = parsed.data;

  try {
    const startAt = new Date(`${date}T${time}`);

    if (isNaN(startAt.getTime())) {
      return res.status(400).json({ message: "invalid date/time" });
    }

    if (startAt < new Date()) {
      return res.status(400).json({ message: "past time" });
    }

    const venueExists = await Venue.findById(venueId);
    if (!venueExists) {
      return res.status(404).json({ message: "venue not found" });
    }

    const userId = (req as AuthRequest).userId;

    const team = await Team.create({
      name,
      venueId,
      hostId: userId,
      members: [userId],
      startTime: startAt,
    });

    return res.json({
      message: "success",
      teamId: team._id,
    });
  } catch {
    return res.status(500).json({
      message: "error creating team",
    });
  }
});

app.post("/api/v1/add-team", async (req: Request, res: Response) => {
  const { teamId, userId } = req.body;

  try {
    const team = await Team.findById(teamId);
    if (!team) return res.status(404).json({ message: "team not found" });

    const requesterId = (req as AuthRequest).userId;

    if (team.hostId!.toString() !== requesterId) {
      return res.status(403).json({ message: "not authorized" });
    }

    if (team.isLocked) {
      return res.status(400).json({ message: "team locked" });
    }

    if (!team.startTime || team.startTime < new Date()) {
      return res.status(400).json({ message: "match started" });
    }

    const already = team.members.some(
      (id: any) => id.toString() === userId
    );

    if (already) {
      return res.status(400).json({ message: "already in team" });
    }

    team.members.push(userId as any);
    await team.save();

    await JoinRequest.findOneAndUpdate(
      { teamId: teamId as any, userId: userId as any },
      { status: "accepted" }
    );

    return res.json({ message: "success" });
  } catch {
    return res.status(500).json({ message: "error adding member" });
  }
});

app.get("/api/v1/lock-team", async (req: Request, res: Response) => {
  const { teamId } = req.query as { teamId: string };

  try {
    const team = await Team.findById(teamId);
    if (!team) return res.status(404).json({ message: "team not found" });

    const userId = (req as AuthRequest).userId;

    if (team.hostId!.toString() !== userId) {
      return res.status(403).json({ message: "not authorized" });
    }

    if (!team.startTime || team.startTime < new Date()) {
      return res.status(400).json({ message: "match started" });
    }

    team.isLocked = true;
    await team.save();

    return res.json({ message: "success" });
  } catch {
    return res.status(500).json({ message: "error locking team" });
  }
});

app.get("/api/v1/join-team", async (req: Request, res: Response) => {
  const { teamId } = req.query as { teamId: string };

  try {
    const team = await Team.findById(teamId);
    if (!team) return res.status(404).json({ message: "team not found" });

    const userId = (req as AuthRequest).userId;

    if (!team.startTime || team.startTime < new Date()) {
      return res.status(400).json({ message: "match started" });
    }

    const already = team.members.some(
      (id: any) => id.toString() === userId
    );

    if (already) {
      return res.status(400).json({ message: "already in team" });
    }

    const existingTeam = await Team.findOne({
      members: userId,
      startTime: { $gt: new Date() },
    });

    if (existingTeam) {
      return res.status(400).json({
        message: "already in another team",
      });
    }

    const existingRequest = await JoinRequest.findOne({
      teamId: teamId as any,
      userId: userId as any,
    });

    if (existingRequest) {
      return res.status(400).json({
        message: "request exists",
      });
    }

    await JoinRequest.create({
      teamId,
      userId,
    });

    return res.json({ message: "request sent" });
  } catch {
    return res.status(500).json({ message: "error joining team" });
  }
});

app.get("/api/v1/status", async (req: Request, res: Response) => {
  const { teamId } = req.query as { teamId: string };

  try {
    const userId = (req as AuthRequest).userId;

    const team = await Team.findById(teamId);
    if (!team) return res.status(404).json({ message: "team not found" });

    const already = team.members.some(
      (id: any) => id.toString() === userId
    );

    if (already) {
      return res.json({ status: "accepted" });
    }

    const request = await JoinRequest.findOne({
      teamId: teamId as any,
      userId: userId as any,
    });

    if (!request) {
      return res.json({ status: "not_requested" });
    }

    return res.json({ status: request.status });
  } catch {
    return res.status(500).json({
      message: "error checking status",
    });
  }
});

app.post("/api/v1/reject", async (req: Request, res: Response) => {
  const { teamId, userId } = req.body;

  try {
    const team = await Team.findById(teamId);
    if (!team) return res.status(404).json({ message: "team not found" });

    const requesterId = (req as AuthRequest).userId;

    if (team.hostId!.toString() !== requesterId) {
      return res.status(403).json({ message: "not authorized" });
    }

    const request = await JoinRequest.findOne({
      teamId: teamId as any,
      userId: userId as any,
    });

    if (!request) {
      return res.status(404).json({ message: "request not found" });
    }

    request.status = "rejected";
    await request.save();

    return res.json({ message: "rejected" });
  } catch {
    return res.status(500).json({
      message: "error rejecting request",
    });
  }
});

async function main() {
  try {
    await mongoose.connect(process.env.DB_CONNECTION_URL!);
    app.listen(3000);
    console.log("listening on port 3000");
  } catch (err) {
    console.log(err);
  }
}

main();

export default app;
