require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const connectDB = require("./db");

const app = express();
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "avonhousingadmin2026@gmail.com").toLowerCase();
const PROPERTY_CATEGORIES = ["assured-resale", "under-construction", "featured"];

// middleware
app.use(cors({
  origin(origin, callback) {
    if (!origin) {
      callback(null, true);
      return;
    }

    const allowedOrigins = new Set([
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost:4173",
      "http://127.0.0.1:4173",
      process.env.CLIENT_ORIGIN,
    ].filter(Boolean));

    try {
      const url = new URL(origin);
      if (allowedOrigins.has(origin) || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) {
        callback(null, true);
        return;
      }
    } catch {
      // Fall through to the CORS error.
    }

    callback(new Error("Not allowed by CORS"));
  },
}));
app.use(express.json());

// connect DB
const dbReady = connectDB();

const propertySchema = new mongoose.Schema({
  title: String,
  price: Number,
  location: String,
  type: String,
  bhk: String,
  area: String,
  description: String,
  amenities: [String],
  images: [String],
  videoUrl: String,
  mapLocation: {
    lat: Number,
    lng: Number,
  },
  insightDetails: {
    floorPlanImage: String,
    floorPlanSummary: String,
    facing: String,
    vastuImage: String,
    naturalLight: String,
    naturalLightNote: String,
    ventilation: String,
    ventilationNote: String,
    bestSeason: String,
    agreementValue: String,
    pricePerSqft: String,
    includes: [String],
    expenses: [{
      label: String,
      value: String,
    }],
  },
  category: {
    type: String,
    enum: PROPERTY_CATEGORIES,
    default: "assured-resale",
  },
  featured: {
    type: Boolean,
    default: false,
  },
  views: {
    type: Number,
    default: 0,
  },
  inquiryCount: {
    type: Number,
    default: 0,
  },
  status: {
    type: String,
    enum: ["active", "sold", "rented"],
    default: "active",
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

const Property = mongoose.models.Property || mongoose.model("Property", propertySchema);

const requiredString = (value, fieldName) => {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${fieldName} is required.`);
  }

  return value.trim();
};

const normalizeStringArray = value => {
  if (Array.isArray(value)) {
    return value.map(String).map(item => item.trim()).filter(Boolean);
  }

  if (typeof value === "string") {
    return value.split(",").map(item => item.trim()).filter(Boolean);
  }

  return [];
};

const normalizeExpenses = value => {
  if (!Array.isArray(value)) return [];

  return value
    .map(item => ({
      label: typeof item?.label === "string" ? item.label.trim() : "",
      value: typeof item?.value === "string" ? item.value.trim() : "",
    }))
    .filter(item => item.label || item.value);
};

const getInsightDetailsPayload = value => {
  const details = value && typeof value === "object" ? value : {};

  return {
    floorPlanImage: typeof details.floorPlanImage === "string" ? details.floorPlanImage.trim() : "",
    floorPlanSummary: typeof details.floorPlanSummary === "string" ? details.floorPlanSummary.trim() : "",
    facing: typeof details.facing === "string" ? details.facing.trim() : "",
    vastuImage: typeof details.vastuImage === "string" ? details.vastuImage.trim() : "",
    naturalLight: typeof details.naturalLight === "string" ? details.naturalLight.trim() : "",
    naturalLightNote: typeof details.naturalLightNote === "string" ? details.naturalLightNote.trim() : "",
    ventilation: typeof details.ventilation === "string" ? details.ventilation.trim() : "",
    ventilationNote: typeof details.ventilationNote === "string" ? details.ventilationNote.trim() : "",
    bestSeason: typeof details.bestSeason === "string" ? details.bestSeason.trim() : "",
    agreementValue: typeof details.agreementValue === "string" ? details.agreementValue.trim() : "",
    pricePerSqft: typeof details.pricePerSqft === "string" ? details.pricePerSqft.trim() : "",
    includes: normalizeStringArray(details.includes),
    expenses: normalizeExpenses(details.expenses),
  };
};

const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toFiniteNumber = value => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const getBhkFilterValues = value => {
  const bhk = String(value).trim();
  const lowerBhk = bhk.toLowerCase();
  const compactBhk = lowerBhk.replace(/\s+/g, "");
  const legacyBhk = compactBhk.replace("+", "-plus");
  const bhkNumber = compactBhk.match(/^\d+/)?.[0] || "";
  const values = [bhk, lowerBhk, compactBhk, legacyBhk];

  if (bhkNumber) {
    values.push(bhkNumber, `${bhkNumber} BHK`, `${bhkNumber}BHK`, `${bhkNumber} bhk`, `${bhkNumber}bhk`);
  }

  if (compactBhk.includes("+") && bhkNumber) {
    values.push(`${bhkNumber}+`, `${bhkNumber} BHK+`, `${bhkNumber}BHK+`, `${bhkNumber}-plus`, `${bhkNumber}bhk-plus`);
  }

  return Array.from(new Set(values.filter(Boolean)));
};

const applyPropertyFilters = (queryParams, query) => {
  if (queryParams.category) query.category = queryParams.category;
  if (queryParams.status) query.status = queryParams.status;
  if (queryParams.type) {
    const type = String(queryParams.type).trim();

    if (type === "Residential Purchase") {
      query.type = { $in: ["Residential Purchase", "Flat", "Villa"] };
    } else if (type === "Commercial Spaces") {
      query.type = { $in: ["Commercial Spaces", "Office"] };
    } else if (type === "Under Construction") {
      query.$or = [{ type: "Under Construction" }, { category: "under-construction" }];
    } else {
      query.type = type;
    }
  }
  if (queryParams.bhk) {
    query.bhk = { $in: getBhkFilterValues(queryParams.bhk) };
  }
  if (queryParams.location) query.location = new RegExp(escapeRegex(queryParams.location), "i");
  if (queryParams.featured === "true") query.featured = true;
  if (queryParams.search) query.title = new RegExp(escapeRegex(queryParams.search), "i");

  const minPrice = toFiniteNumber(queryParams.minPrice);
  const maxPrice = toFiniteNumber(queryParams.maxPrice);

  if (minPrice !== null || maxPrice !== null) {
    query.price = {};

    if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
      query.price.$gte = maxPrice;
      query.price.$lte = minPrice;
    } else {
      if (minPrice !== null) query.price.$gte = minPrice;
      if (maxPrice !== null) query.price.$lte = maxPrice;
    }
  }
};

const getPropertyPayload = payload => {
  const price = Number(payload.price);

  if (!Number.isFinite(price)) {
    throw new Error("price must be a valid number.");
  }

  return {
    title: requiredString(payload.title, "title"),
    price,
    location: requiredString(payload.location, "location"),
    type: requiredString(payload.type, "type"),
    bhk: typeof payload.bhk === "string" ? payload.bhk.trim() : "",
    area: typeof payload.area === "string" ? payload.area.trim() : "",
    description: typeof payload.description === "string" ? payload.description.trim() : "",
    amenities: normalizeStringArray(payload.amenities),
    images: normalizeStringArray(payload.images),
    videoUrl: typeof payload.videoUrl === "string" ? payload.videoUrl.trim() : "",
    mapLocation: {
      lat: Number(payload.mapLat) || Number(payload.mapLocation?.lat) || 0,
      lng: Number(payload.mapLng) || Number(payload.mapLocation?.lng) || 0,
    },
    insightDetails: getInsightDetailsPayload(payload.insightDetails),
    category: PROPERTY_CATEGORIES.includes(payload.category) ? payload.category : "assured-resale",
    featured: Boolean(payload.featured) || payload.category === "featured",
    status: ["active", "sold", "rented"].includes(payload.status) ? payload.status : "active",
  };
};

const resolveUserRoles = (email, existingRoles = [], existingRole = "") => {
  const normalizedRoles = Array.isArray(existingRoles)
    ? existingRoles.filter(role => role === "admin" || role === "user")
    : [];
  const normalizedRole = existingRole === "admin" || existingRole === "user" ? existingRole : "";

  if (normalizedRole && !normalizedRoles.includes(normalizedRole)) {
    normalizedRoles.push(normalizedRole);
  }

  if (email === ADMIN_EMAIL) {
    return Array.from(new Set([...normalizedRoles, "admin", "user"]));
  }

  return normalizedRoles.includes("user") ? normalizedRoles : ["user"];
};

const resolvePrimaryRole = roles => (Array.isArray(roles) && roles.includes("admin") ? "admin" : "user");

const getPublicErrorMessage = error => {
  const message = error instanceof Error ? error.message : "";
  const lowerMessage = message.toLowerCase();

  if (
    lowerMessage.includes("ssl") ||
    lowerMessage.includes("tls") ||
    lowerMessage.includes("openssl") ||
    lowerMessage.includes("mongo")
  ) {
    return "Server database connection failed. Please restart the backend and try again.";
  }

  return message || "Request failed.";
};

const requireAdmin = async (req, res, next) => {
  const email = String(req.headers["x-admin-email"] || "").toLowerCase();

  if (!email) {
    res.status(403).json({ error: "Admin access denied." });
    return;
  }

  try {
    if (email === ADMIN_EMAIL) {
      next();
      return;
    }

    const db = await getDb();
    const user = await db.collection("users").findOne({ email });
    const roles = resolveUserRoles(email, user?.roles, user?.role);
    const primaryRole = typeof user?.role === "string" ? user.role : "";

    if (!roles.includes("admin") && primaryRole !== "admin") {
      res.status(403).json({ error: "Admin access denied." });
      return;
    }

    next();
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Admin access check failed." });
  }
};

const getDb = async () => {
  await dbReady;
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error("Database is not connected yet.");
  }

  return db;
};

// test route
app.get("/", (req, res) => {
  res.send("API Running");
});

app.get("/api/health", async (req, res) => {
  try {
    await getDb();
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Database is not connected." });
  }
});

app.post("/api/users", async (req, res) => {
  try {
    const payload = req.body;
    const firebaseUid = requiredString(payload.firebaseUid, "firebaseUid");
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    const fullName = typeof payload.fullName === "string" ? payload.fullName.trim() : "";
    const mobileNumber = typeof payload.mobileNumber === "string" ? payload.mobileNumber.trim() : "";
    const now = new Date();

    const db = await getDb();
    const existingUser = await db.collection("users").findOne({ firebaseUid });
    const roles = resolveUserRoles(email, existingUser?.roles, existingUser?.role);
    const role = resolvePrimaryRole(roles);

    await db.collection("users").updateOne(
      { firebaseUid },
      {
        $set: {
          firebaseUid,
          email,
          fullName,
          displayName: typeof payload.displayName === "string" ? payload.displayName.trim() : fullName,
          mobileNumber,
          phoneNumber: typeof payload.phoneNumber === "string" ? payload.phoneNumber.trim() : mobileNumber,
          photoURL: typeof payload.photoURL === "string" ? payload.photoURL : "",
          providers: Array.isArray(payload.providers) ? payload.providers : [],
          role,
          roles,
          lastLoginAt: now,
          updatedAt: now,
        },
        $setOnInsert: {
          createdAt: now,
        },
      },
      { upsert: true }
    );

    res.json({ ok: true });
  } catch (error) {
    console.error("User profile save failed:", error);
    res.status(400).json({ error: getPublicErrorMessage(error) });
  }
});

app.get("/api/users/access", async (req, res) => {
  try {
    const email = typeof req.query.email === "string" ? req.query.email.trim().toLowerCase() : "";

    if (!email) {
      res.status(400).json({ error: "email is required." });
      return;
    }

    const db = await getDb();
    const user = await db.collection("users").findOne({ email });
    const roles = resolveUserRoles(email, user?.roles, user?.role);
    const role = typeof user?.role === "string" ? user.role : resolvePrimaryRole(roles);

    res.json({
      ok: true,
      role,
      roles,
      isAdmin: role === "admin" || roles.includes("admin"),
    });
  } catch (error) {
    console.error("User access lookup failed:", error);
    res.status(400).json({ error: getPublicErrorMessage(error) });
  }
});

app.post("/api/consultations", async (req, res) => {
  try {
    const payload = req.body;
    const now = new Date();

    const db = await getDb();

    await db.collection("consultations").insertOne({
      name: requiredString(payload.name, "name"),
      phone: requiredString(payload.phone, "phone"),
      email: typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "",
      purpose: requiredString(payload.purpose, "purpose"),
      location: requiredString(payload.location, "location"),
      budget: requiredString(payload.budget, "budget"),
      propertyType: requiredString(payload.propertyType, "propertyType"),
      bhk: typeof payload.bhk === "string" ? payload.bhk.trim() : "",
      interestedProperty: typeof payload.interestedProperty === "string" ? payload.interestedProperty.trim() : "",
      propertyId: typeof payload.propertyId === "string" ? payload.propertyId : "",
      firebaseUid: typeof payload.firebaseUid === "string" ? payload.firebaseUid : "",
      createdAt: now,
      status: "new",
      source: "website",
    });

    if (payload.propertyId) {
      await Property.findByIdAndUpdate(payload.propertyId, { $inc: { inquiryCount: 1 } });
    }

    res.status(201).json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
  }
});

app.post("/api/properties", requireAdmin, async (req, res) => {
  try {
    const property = new Property(getPropertyPayload(req.body));
    await property.save();
    res.status(201).json({ ok: true, property });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
  }
});

app.get("/api/properties", async (req, res) => {
  try {
    const query = {};
    const sort = {};

    applyPropertyFilters(req.query, query);

    if (req.query.sort === "price-high-low") sort.price = -1;
    else if (req.query.sort === "price-low-high") sort.price = 1;
    else sort.createdAt = -1;

    const properties = await Property.find(query).sort(sort).lean();
    res.json({ properties });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
  }
});

app.get("/api/properties/:id", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      res.status(400).json({ error: "Invalid property id." });
      return;
    }

    const property = await Property.findById(req.params.id).lean();

    if (!property) {
      res.status(404).json({ error: "Property not found." });
      return;
    }

    res.json({ property });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
  }
});

app.post("/api/properties/:id/view", async (req, res) => {
  try {
    await Property.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } });
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
  }
});

app.use("/api/admin", requireAdmin);

app.get("/api/admin/dashboard", async (req, res) => {
  try {
    const db = await getDb();
    const [totalProperties, active, sold, rented, newInquiries, mostViewed, recentProperties, recentInquiries, popularLocations, inquiryCounts] = await Promise.all([
      Property.countDocuments(),
      Property.countDocuments({ status: "active" }),
      Property.countDocuments({ status: "sold" }),
      Property.countDocuments({ status: "rented" }),
      db.collection("consultations").countDocuments({ status: "new" }),
      Property.find().sort({ views: -1 }).limit(5).lean(),
      Property.find().sort({ createdAt: -1 }).limit(5).lean(),
      db.collection("consultations").find().sort({ createdAt: -1 }).limit(5).toArray(),
      Property.aggregate([{ $group: { _id: "$location", count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 5 }]),
      db.collection("consultations").aggregate([{ $group: { _id: "$propertyId", count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 5 }]).toArray(),
    ]);

    res.json({
      stats: { totalProperties, active, sold, rented, newInquiries },
      mostViewed,
      recentActivity: [
        ...recentProperties.map(item => ({ id: String(item._id), label: `Property added: ${item.title}`, createdAt: item.createdAt })),
        ...recentInquiries.map(item => ({ id: String(item._id), label: `Inquiry from ${item.name}`, createdAt: item.createdAt })),
      ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 8),
      popularLocations,
      inquiryCounts,
    });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
  }
});

app.get("/api/admin/properties", async (req, res) => {
  try {
    const query = {};
    const sort = {};

    applyPropertyFilters(req.query, query);

    if (req.query.sort === "price-high-low") sort.price = -1;
    else if (req.query.sort === "price-low-high") sort.price = 1;
    else sort.createdAt = -1;

    const properties = await Property.find(query).sort(sort).lean();
    res.json({ properties });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
  }
});

app.post("/api/admin/properties", async (req, res) => {
  try {
    const property = new Property(getPropertyPayload(req.body));
    await property.save();
    res.status(201).json({ ok: true, property });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
  }
});

app.put("/api/admin/properties/:id", async (req, res) => {
  try {
    const property = await Property.findByIdAndUpdate(req.params.id, getPropertyPayload(req.body), { new: true, runValidators: true });

    if (!property) {
      res.status(404).json({ error: "Property not found." });
      return;
    }

    res.json({ ok: true, property });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
  }
});

app.patch("/api/admin/properties/:id", async (req, res) => {
  try {
    const allowedUpdates = {};
    ["status", "featured", "category"].forEach(field => {
      if (field in req.body) allowedUpdates[field] = req.body[field];
    });

    const property = await Property.findByIdAndUpdate(req.params.id, allowedUpdates, { new: true, runValidators: true });
    res.json({ ok: true, property });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
  }
});

app.delete("/api/admin/properties/:id", async (req, res) => {
  try {
    await Property.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
  }
});

app.get("/api/admin/inquiries", async (req, res) => {
  try {
    const db = await getDb();
    const inquiries = await db.collection("consultations").find().sort({ createdAt: -1 }).toArray();
    res.json({ inquiries });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
  }
});

app.patch("/api/admin/inquiries/:id", async (req, res) => {
  try {
    const db = await getDb();
    const payload = req.body || {};
    const status = ["new", "contacted", "closed"].includes(payload.status) ? payload.status : "new";
    const objectId = mongoose.Types.ObjectId.isValid(req.params.id) ? new mongoose.Types.ObjectId(req.params.id) : null;

    if (!objectId) {
      res.status(400).json({ error: "Invalid inquiry id." });
      return;
    }

    const inquiry = await db.collection("consultations").findOneAndUpdate(
      { _id: objectId },
      { $set: { status, updatedAt: new Date() } },
      { returnDocument: "after" }
    );

    if (!inquiry) {
      res.status(404).json({ error: "Inquiry not found." });
      return;
    }

    res.json({ ok: true, inquiry });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
