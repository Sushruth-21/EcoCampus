import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import Database from "better-sqlite3";
import cors from "cors";
import { createServer } from "http";
import { Server } from "socket.io";

const db = new Database("campus_nexus.db");
db.pragma('foreign_keys = ON');

// Initialize Database with the provided schema
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    email TEXT UNIQUE,
    dept TEXT,
    year INTEGER,
    verified BOOLEAN DEFAULT 0,
    role TEXT DEFAULT 'student',
    merit_score INTEGER DEFAULT 0,
    tier TEXT DEFAULT 'none',
    academic_score REAL DEFAULT 0,
    academic_data TEXT, -- JSON structure of performance
    skills TEXT, -- JSON array
    photo_url TEXT,
    usn TEXT,
    password TEXT
  );

  CREATE TABLE IF NOT EXISTS listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    title TEXT,
    category TEXT,
    condition TEXT,
    price REAL,
    is_donation BOOLEAN,
    photo_url TEXT,
    status TEXT DEFAULT 'active',
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS lost_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    title TEXT,
    description TEXT,
    tags TEXT,
    photo_url TEXT,
    location_text TEXT,
    status TEXT DEFAULT 'lost',
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS found_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    title TEXT,
    description TEXT,
    tags TEXT,
    photo_url TEXT,
    location_text TEXT,
    status TEXT DEFAULT 'found',
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

// Migration: Add columns if they don't exist (for existing databases)
try {
  db.exec("ALTER TABLE users ADD COLUMN tier TEXT DEFAULT 'none'");
} catch (e) {}
try {
  db.exec("ALTER TABLE users ADD COLUMN academic_score REAL DEFAULT 0");
} catch (e) {}
try {
  db.exec("ALTER TABLE users ADD COLUMN academic_data TEXT");
} catch (e) {}
try {
  db.exec("ALTER TABLE users ADD COLUMN skills TEXT");
} catch (e) {}

try {
  const lostItemsInfo = db.prepare("PRAGMA table_info(lost_items)").all() as any[];
  if (!lostItemsInfo.some(col => col.name === 'title')) {
    db.exec("ALTER TABLE lost_items ADD COLUMN title TEXT");
  }
  const foundItemsInfo = db.prepare("PRAGMA table_info(found_items)").all() as any[];
  if (!foundItemsInfo.some(col => col.name === 'title')) {
    db.exec("ALTER TABLE found_items ADD COLUMN title TEXT");
  }
} catch (e) {
  console.error("Migration error:", e);
}

try {
  db.exec("ALTER TABLE meetups ADD COLUMN user_id INTEGER");
} catch (e) {}
try {
  db.exec("ALTER TABLE meetups ADD COLUMN purpose TEXT");
} catch (e) {}

db.exec(`
  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_a INTEGER,
    user_b INTEGER,
    listing_id INTEGER,
    FOREIGN KEY(user_a) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(user_b) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(listing_id) REFERENCES listings(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id INTEGER,
    receiver_id INTEGER, -- null for global chat
    room_id TEXT, -- for 1-on-1 chats
    content TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(receiver_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS meetups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    conversation_id INTEGER,
    location_name TEXT,
    purpose TEXT,
    scheduled_at DATETIME,
    status TEXT DEFAULT 'pending',
    confirmed_a BOOLEAN DEFAULT 0,
    confirmed_b BOOLEAN DEFAULT 0,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS bids (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER,
    bidder_id INTEGER,
    amount REAL,
    income_percentage REAL,
    duration_months INTEGER,
    status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(student_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(bidder_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS bonds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bid_id INTEGER,
    student_id INTEGER,
    bidder_id INTEGER,
    amount REAL,
    income_percentage REAL,
    duration_months INTEGER,
    status TEXT DEFAULT 'active',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(bid_id) REFERENCES bids(id) ON DELETE CASCADE,
    FOREIGN KEY(student_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(bidder_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

async function startServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: "*" }
  });
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  // --- Socket.io ---
  io.on("connection", (socket) => {
    console.log("User connected:", socket.id);

    socket.on("join_room", (roomId) => {
      socket.join(roomId);
      console.log(`User joined room: ${roomId}`);
    });

    socket.on("send_message", (data) => {
      const { sender_id, receiver_id, room_id, content } = data;
      const result = db.prepare(`
        INSERT INTO messages (sender_id, receiver_id, room_id, content)
        VALUES (?, ?, ?, ?)
      `).run(sender_id, receiver_id, room_id, content);
      
      const message = {
        id: result.lastInsertRowid,
        sender_id,
        receiver_id,
        room_id,
        content,
        timestamp: new Date().toISOString()
      };

      io.to(room_id).emit("receive_message", message);
    });

    socket.on("send_global_message", (data) => {
      const { sender_id, content, sender_name } = data;
      const result = db.prepare(`
        INSERT INTO messages (sender_id, content)
        VALUES (?, ?)
      `).run(sender_id, content);
      
      const message = {
        id: result.lastInsertRowid,
        sender_id,
        content,
        sender_name,
        timestamp: new Date().toISOString()
      };

      io.emit("receive_global_message", message);
    });

    socket.on("send_enquiry", (data) => {
      const { sender_id, sender_name, receiver_id, item_title } = data;
      // In a real app, we'd store this in a notifications table
      io.emit(`notification_${receiver_id}`, {
        text: `${sender_name} enquired about your item: ${item_title}`
      });
    });

    socket.on("disconnect", () => {
      console.log("User disconnected");
    });
  });

  try {
  db.exec("ALTER TABLE users ADD COLUMN password TEXT");
} catch (e) {}

// --- API ROUTES ---

  // Auth: Admin/Bidder simple login
  app.post("/api/auth/login", (req, res) => {
    const { username, password, role, email } = req.body;
    
    if (role === "admin" && username === "admin" && password === "admin") {
      return res.json({ success: true, user: { id: 0, name: "Admin", role: "admin", email: "admin@campus.edu", meritScore: 0, skills: [] } });
    }

    if (role === "student") {
      const user = db.prepare("SELECT id, name, email, role, merit_score AS meritScore, tier, academic_score AS academicScore, academic_data AS academicData, skills, photo_url AS photoURL, usn FROM users WHERE email = ? AND password = ? AND role = 'student'").get(email, password) as any;
      if (user) {
        user.skills = user.skills ? JSON.parse(user.skills) : [];
        return res.json({ success: true, user });
      }
      return res.status(401).json({ success: false, message: "Invalid email or password" });
    }

    // For bidders, let's allow a simple login for now as requested
    if (role === "bidder") {
      // Check if bidder exists or create one
      let user = db.prepare("SELECT id, name, email, role, merit_score AS meritScore, tier, academic_score AS academicScore, academic_data AS academicData, skills, photo_url AS photoURL, usn FROM users WHERE name = ? AND role = 'bidder'").get(username) as any;
      if (!user) {
        const result = db.prepare("INSERT INTO users (name, email, role) VALUES (?, ?, 'bidder')").run(username, `${username}@bidder.com`);
        user = { id: result.lastInsertRowid, name: username, role: "bidder", email: `${username}@bidder.com`, meritScore: 0, tier: 'none', academicScore: 0, academicData: null, skills: [] };
      } else {
        user.skills = user.skills ? JSON.parse(user.skills) : [];
      }
      return res.json({ success: true, user });
    }
    res.status(401).json({ success: false, message: "Invalid credentials" });
  });

  // Register Student
  app.post("/api/auth/register", (req, res) => {
    const { name, email, password } = req.body;
    try {
      const result = db.prepare("INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, 'student')").run(name, email, password);
      const user = { id: result.lastInsertRowid, name, email, role: 'student', meritScore: 0, tier: 'none', academicScore: 0, academicData: null, skills: [] };
      res.json({ success: true, user });
    } catch (error: any) {
      if (error.message.includes('UNIQUE constraint failed: users.email')) {
        return res.status(400).json({ success: false, message: "Email already registered" });
      }
      res.status(500).json({ success: false, message: error.message });
    }
  });

  // Sync Student (from Firebase Auth)
  app.post("/api/auth/sync-student", (req, res) => {
    const { name, email, photo_url } = req.body;
    let user = db.prepare("SELECT id, name, email, role, merit_score AS meritScore, tier, academic_score AS academicScore, academic_data AS academicData, skills, photo_url AS photoURL, usn FROM users WHERE email = ?").get(email) as any;
    if (!user) {
      const result = db.prepare("INSERT INTO users (name, email, role, photo_url) VALUES (?, ?, 'student', ?)").run(name, email, photo_url);
      user = { id: result.lastInsertRowid, name, email, role: 'student', photoURL: photo_url, meritScore: 0, tier: 'none', academicScore: 0, academicData: null, skills: [] };
    } else {
      if (photo_url && !user.photoURL) {
        db.prepare("UPDATE users SET photo_url = ? WHERE id = ?").run(photo_url, user.id);
        user.photoURL = photo_url;
      }
      user.skills = user.skills ? JSON.parse(user.skills) : [];
    }
    res.json({ success: true, user });
  });

  // Get Users (with role filter)
  app.get("/api/users", (req, res) => {
    const { role } = req.query;
    let users;
    if (role) {
      users = db.prepare("SELECT id, name, email, role, merit_score AS meritScore, tier, academic_score AS academicScore, academic_data AS academicData, skills, photo_url AS photoURL, usn FROM users WHERE role = ?").all(role);
    } else {
      users = db.prepare("SELECT id, name, email, role, merit_score AS meritScore, tier, academic_score AS academicScore, academic_data AS academicData, skills, photo_url AS photoURL, usn FROM users").all();
    }
    users = users.map((u: any) => ({
      ...u,
      skills: u.skills ? JSON.parse(u.skills) : []
    }));
    res.json(users);
  });

  app.patch("/api/users/:id", (req, res) => {
    const { name, dept, year, meritScore, tier, skills, photoURL, usn } = req.body;
    const id = req.params.id;
    
    // Build update query dynamically
    const updates: string[] = [];
    const values: any[] = [];
    
    if (name !== undefined) { updates.push("name = ?"); values.push(name); }
    if (dept !== undefined) { updates.push("dept = ?"); values.push(dept); }
    if (year !== undefined) { updates.push("year = ?"); values.push(year); }
    if (meritScore !== undefined) { updates.push("merit_score = ?"); values.push(meritScore); }
    if (tier !== undefined) { updates.push("tier = ?"); values.push(tier); }
    if (skills !== undefined) { updates.push("skills = ?"); values.push(JSON.stringify(skills)); }
    if (photoURL !== undefined) { updates.push("photo_url = ?"); values.push(photoURL); }
    if (usn !== undefined) { updates.push("usn = ?"); values.push(usn); }
    
    if (updates.length === 0) return res.json({ success: true });
    
    const query = `UPDATE users SET ${updates.join(", ")} WHERE id = ?`;
    values.push(id);
    
    db.prepare(query).run(...values);
    res.json({ success: true });
  });

  app.delete("/api/users/:id", (req, res) => {
    const { id } = req.params;
    try {
      db.transaction(() => {
        // Delete in reverse order of dependencies to maintain integrity
        db.prepare("DELETE FROM messages WHERE sender_id = ? OR receiver_id = ?").run(id, id);
        db.prepare("DELETE FROM meetups WHERE conversation_id IN (SELECT id FROM conversations WHERE user_a = ? OR user_b = ?)").run(id, id);
        db.prepare("DELETE FROM conversations WHERE user_a = ? OR user_b = ?").run(id, id);
        db.prepare("DELETE FROM listings WHERE user_id = ?").run(id);
        db.prepare("DELETE FROM lost_items WHERE user_id = ?").run(id);
        db.prepare("DELETE FROM found_items WHERE user_id = ?").run(id);
        db.prepare("DELETE FROM bonds WHERE student_id = ? OR bidder_id = ?").run(id, id);
        db.prepare("DELETE FROM bids WHERE student_id = ? OR bidder_id = ?").run(id, id);
        db.prepare("DELETE FROM users WHERE id = ?").run(id);
      })();
      res.json({ success: true });
    } catch (error: any) {
      console.error("Delete user error:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Admin: Get all data
  app.get("/api/admin/users", (req, res) => {
    const users = db.prepare("SELECT id, name, email, dept, year, verified, role, merit_score AS meritScore, tier, academic_score AS academicScore, academic_data AS academicData, skills, photo_url AS photoURL, usn FROM users").all();
    res.json(users.map((u: any) => ({ ...u, verified: !!u.verified, skills: u.skills ? JSON.parse(u.skills) : [] })));
  });

  app.get("/api/admin/listings", (req, res) => {
    const listings = db.prepare(`
      SELECT l.*, u.name as owner_name 
      FROM listings l 
      JOIN users u ON l.user_id = u.id
    `).all();
    res.json(listings);
  });

  app.get("/api/admin/bids", (req, res) => {
    const bids = db.prepare(`
      SELECT b.*, s.name as student_name, bi.name as bidder_name 
      FROM bids b 
      JOIN users s ON b.student_id = s.id
      JOIN users bi ON b.bidder_id = bi.id
    `).all();
    res.json(bids);
  });

  // Listings CRUD
  app.get("/api/listings", (req, res) => {
    const listings = db.prepare(`
      SELECT l.*, u.name as owner_name 
      FROM listings l 
      JOIN users u ON l.user_id = u.id
      WHERE l.status = 'active'
    `).all();
    res.json(listings);
  });

  app.post("/api/listings", (req, res) => {
    const { user_id, title, category, condition, price, is_donation, photo_url } = req.body;
    const result = db.prepare(`
      INSERT INTO listings (user_id, title, category, condition, price, is_donation, photo_url)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(user_id, title, category, condition, price, is_donation ? 1 : 0, photo_url);
    res.json({ success: true, id: result.lastInsertRowid });
  });

  app.delete("/api/listings/:id", (req, res) => {
    const { id } = req.params;
    try {
      db.transaction(() => {
        // Delete associated data first
        db.prepare("DELETE FROM meetups WHERE conversation_id IN (SELECT id FROM conversations WHERE listing_id = ?)").run(id);
        db.prepare("DELETE FROM conversations WHERE listing_id = ?").run(id);
        db.prepare("DELETE FROM listings WHERE id = ?").run(id);
      })();
      res.json({ success: true });
    } catch (error: any) {
      console.error("Delete listing error:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Lost & Found CRUD
  app.get("/api/lost-items", (req, res) => {
    const items = db.prepare(`
      SELECT l.*, u.name as user_name 
      FROM lost_items l
      JOIN users u ON l.user_id = u.id
    `).all() as any[];
    res.json(items.map(i => ({ ...i, type: 'lost' })));
  });

  app.get("/api/found-items", (req, res) => {
    const items = db.prepare(`
      SELECT f.*, u.name as user_name 
      FROM found_items f
      JOIN users u ON f.user_id = u.id
    `).all() as any[];
    res.json(items.map(i => ({ ...i, type: 'found' })));
  });

  app.post("/api/lost-items", (req, res) => {
    const { user_id, title, description, tags, photo_url, location_text } = req.body;
    db.prepare(`
      INSERT INTO lost_items (user_id, title, description, tags, photo_url, location_text)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(user_id, title, description, tags, photo_url, location_text);
    res.json({ success: true });
  });

  app.post("/api/found-items", (req, res) => {
    const { user_id, title, description, tags, photo_url, location_text } = req.body;
    db.prepare(`
      INSERT INTO found_items (user_id, title, description, tags, photo_url, location_text)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(user_id, title, description, tags, photo_url, location_text);
    res.json({ success: true });
  });

  app.get("/api/messages/global", (req, res) => {
    const messages = db.prepare(`
      SELECT m.*, u.name as sender_name 
      FROM messages m
      JOIN users u ON m.sender_id = u.id
      WHERE m.receiver_id IS NULL
      ORDER BY m.timestamp ASC
      LIMIT 100
    `).all();
    res.json(messages);
  });

  app.get("/api/messages/:roomId", (req, res) => {
    const { roomId } = req.params;
    const messages = db.prepare(`
      SELECT m.*, u.name as sender_name 
      FROM messages m
      JOIN users u ON m.sender_id = u.id
      WHERE m.room_id = ?
      ORDER BY m.timestamp ASC
    `).all(roomId);
    res.json(messages);
  });

  app.delete("/api/lost-found/:type/:id", (req, res) => {
    const { type, id } = req.params;
    const table = type === "lost" ? "lost_items" : "found_items";
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    res.json({ success: true });
  });

  // Conversations CRUD
  app.get("/api/conversations", (req, res) => {
    const { user_id } = req.query;
    if (!user_id) return res.status(400).json({ error: "user_id is required" });
    
    const conversations = db.prepare(`
      SELECT c.*, 
             ua.name as user_a_name, 
             ub.name as user_b_name,
             l.title as listing_title
      FROM conversations c
      JOIN users ua ON c.user_a = ua.id
      JOIN users ub ON c.user_b = ub.id
      LEFT JOIN listings l ON c.listing_id = l.id
      WHERE c.user_a = ? OR c.user_b = ?
    `).all(user_id, user_id);
    res.json(conversations);
  });

  app.post("/api/conversations", (req, res) => {
    const { user_a, user_b, listing_id } = req.body;
    
    // Check if conversation already exists
    let conv = db.prepare(`
      SELECT * FROM conversations 
      WHERE ((user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?))
      AND (listing_id = ? OR (listing_id IS NULL AND ? IS NULL))
    `).get(user_a, user_b, user_b, user_a, listing_id, listing_id);

    if (!conv) {
      const result = db.prepare(`
        INSERT INTO conversations (user_a, user_b, listing_id)
        VALUES (?, ?, ?)
      `).run(user_a, user_b, listing_id);
      conv = { id: result.lastInsertRowid, user_a, user_b, listing_id };
    }
    
    res.json(conv);
  });

  // Meetups CRUD
  app.get("/api/meetups", (req, res) => {
    const { user_id } = req.query;
    let meetups;
    if (user_id) {
      meetups = db.prepare(`
        SELECT m.*, c.user_a, c.user_b 
        FROM meetups m
        LEFT JOIN conversations c ON m.conversation_id = c.id
        WHERE m.user_id = ? OR c.user_a = ? OR c.user_b = ?
      `).all(user_id, user_id, user_id);
    } else {
      meetups = db.prepare("SELECT * FROM meetups").all();
    }
    res.json(meetups);
  });

  app.post("/api/meetups", (req, res) => {
    const { user_id, conversation_id, location_name, purpose, scheduled_at } = req.body;
    db.prepare(`
      INSERT INTO meetups (user_id, conversation_id, location_name, purpose, scheduled_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(user_id, conversation_id || null, location_name, purpose, scheduled_at);
    res.json({ success: true });
  });

  app.patch("/api/meetups/:id", (req, res) => {
    const { id } = req.params;
    const { status } = req.body;
    db.prepare("UPDATE meetups SET status = ? WHERE id = ?").run(status, id);
    res.json({ success: true });
  });

  app.delete("/api/meetups/:id", (req, res) => {
    const { id } = req.params;
    db.prepare("DELETE FROM meetups WHERE id = ?").run(id);
    res.json({ success: true });
  });

  // Bids CRUD
  app.get("/api/bids", (req, res) => {
    const { student_id, bidder_id } = req.query;
    let query = `
      SELECT b.*, s.name as student_name, bi.name as bidder_name 
      FROM bids b
      JOIN users s ON b.student_id = s.id
      JOIN users bi ON b.bidder_id = bi.id
    `;
    let params = [];
    if (student_id) {
      query += " WHERE b.student_id = ?";
      params.push(student_id);
    } else if (bidder_id) {
      query += " WHERE b.bidder_id = ?";
      params.push(bidder_id);
    }
    const bids = db.prepare(query).all(...params);
    res.json(bids);
  });

  app.post("/api/bids", (req, res) => {
    const { student_id, bidder_id, amount, income_percentage, duration_months } = req.body;
    db.prepare(`
      INSERT INTO bids (student_id, bidder_id, amount, income_percentage, duration_months)
      VALUES (?, ?, ?, ?, ?)
    `).run(student_id, bidder_id, amount, income_percentage, duration_months);
    res.json({ success: true });
  });

  app.post("/api/bids/:id/accept", (req, res) => {
    const { id } = req.params;
    const bid = db.prepare("SELECT * FROM bids WHERE id = ?").get(id) as any;
    if (!bid) return res.status(404).json({ error: "Bid not found" });

    db.transaction(() => {
      db.prepare("UPDATE bids SET status = 'accepted' WHERE id = ?").run(id);
      db.prepare(`
        INSERT INTO bonds (bid_id, student_id, bidder_id, amount, income_percentage, duration_months)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(bid.id, bid.student_id, bid.bidder_id, bid.amount, bid.income_percentage, bid.duration_months);
    })();

    res.json({ success: true });
  });

  app.post("/api/bids/:id/reject", (req, res) => {
    const { id } = req.params;
    db.prepare("UPDATE bids SET status = 'rejected' WHERE id = ?").run(id);
    res.json({ success: true });
  });

  // Bonds CRUD
  app.get("/api/bonds", (req, res) => {
    const { student_id, bidder_id } = req.query;
    let bonds;
    if (student_id) {
      bonds = db.prepare(`
        SELECT b.*, s.name as student_name, bi.name as bidder_name 
        FROM bonds b
        JOIN users s ON b.student_id = s.id
        JOIN users bi ON b.bidder_id = bi.id
        WHERE b.student_id = ?
      `).all(student_id);
    } else if (bidder_id) {
      bonds = db.prepare(`
        SELECT b.*, s.name as student_name, bi.name as bidder_name 
        FROM bonds b
        JOIN users s ON b.student_id = s.id
        JOIN users bi ON b.bidder_id = bi.id
        WHERE b.bidder_id = ?
      `).all(bidder_id);
    } else {
      bonds = db.prepare(`
        SELECT b.*, s.name as student_name, bi.name as bidder_name 
        FROM bonds b
        JOIN users s ON b.student_id = s.id
        JOIN users bi ON b.bidder_id = bi.id
      `).all();
    }
    res.json(bonds);
  });

  // Academic Data
  app.post("/api/users/:id/academic-data", (req, res) => {
    const { id } = req.params;
    const { academic_data, academic_score } = req.body;
    db.prepare(`
      UPDATE users 
      SET academic_data = ?, academic_score = ?
      WHERE id = ?
    `).run(JSON.stringify(academic_data), academic_score, id);
    res.json({ success: true });
  });

  // Global Error Handler
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error("Unhandled Error:", err);
    res.status(500).json({ 
      success: false, 
      error: err.message || "Internal Server Error" 
    });
  });

  // --- VITE MIDDLEWARE ---

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
