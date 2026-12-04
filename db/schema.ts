import { sql } from "drizzle-orm";
import { index, integer, pgTable, primaryKey, real, serial, text, uniqueIndex } from "drizzle-orm/pg-core";

/**
 * Everything the admin can edit lives here. Timestamps are stored as UTC text
 * ("YYYY-MM-DD HH:MM:SS") so they sort and compare as plain strings, and
 * yes/no fields are 0/1 integers.
 */

const now = sql`to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')`;

export const settings = pgTable("settings", {
  key: text().primaryKey(),
  value: text().notNull(),
});

/** Uploaded photos. The bytes live on disk under data/uploads under the same id. */
export const media = pgTable("media", {
  id: serial().primaryKey(),
  mime: text().notNull(),
  createdAt: text("created_at").notNull().default(now),
});

export const locations = pgTable("locations", {
  id: serial().primaryKey(),
  name: text().notNull(),
  area: text().notNull().default(""), // neighbourhood, shown publicly
  address: text().notNull().default(""), // sent on confirmation
  mapsUrl: text("maps_url").notNull().default(""),
  capacity: integer(), // a hint for new events
  notes: text().notNull().default(""), // private: door code, parking…
  publicAddress: integer("public_address").notNull().default(0), // show the street address on the site
  active: integer().notNull().default(1),
  createdAt: text("created_at").notNull().default(now),
});

/** A format the studio teaches. Dated sessions (events) are made from one. */
export const workshops = pgTable("workshops", {
  id: serial().primaryKey(),
  slug: text().notNull().unique(),
  title: text().notNull(),
  craft: text().notNull(), // Crochet | Peinture | Broderie | Other
  level: text().notNull().default("All levels"),
  durationMin: integer("duration_min").notNull().default(120),
  price: integer().notNull().default(250), // DH per seat, the default for new sessions
  capacity: integer().notNull().default(10),
  summary: text().notNull().default(""),
  includes: text().notNull().default(""), // one item per line: what is on the table
  takeaway: text().notNull().default(""), // what she leaves with
  image: text(),
  alt: text().notNull().default(""),
  active: integer().notNull().default(1),
  position: integer().notNull().default(0),
  createdAt: text("created_at").notNull().default(now),
});

/** The types inside one workshop (Crochet, Painting…), each with its own price. */
export const workshopOptions = pgTable(
  "workshop_options",
  {
    id: serial().primaryKey(),
    workshopId: integer("workshop_id")
      .notNull()
      .references(() => workshops.id, { onDelete: "cascade" }),
    name: text().notNull(),
    price: integer().notNull().default(0),
    position: integer().notNull().default(0),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [index("workshop_options_workshop").on(t.workshopId, t.position)],
);

export const events = pgTable(
  "events",
  {
    id: serial().primaryKey(),
    name: text().notNull(),
    craft: text().notNull(),
    level: text().notNull().default("Beginner"),
    date: text().notNull(), // YYYY-MM-DD, Casablanca time
    startTime: text("start_time").notNull(), // HH:MM
    endTime: text("end_time").notNull(), // HH:MM
    capacity: integer().notNull().default(12),
    heldSeats: integer("held_seats").notNull().default(0), // seats taken outside the site
    price: integer().notNull().default(250),
    blurb: text().notNull().default(""),
    image: text(), // asset:<key> | media:<id> | NULL
    alt: text().notNull().default(""),
    tone: text().notNull().default("blush"),
    isNew: integer("is_new").notNull().default(0),
    status: text().notNull().default("open"), // draft | open | closed | cancelled | done
    locationId: integer("location_id").references(() => locations.id, { onDelete: "set null" }),
    workshopId: integer("workshop_id").references(() => workshops.id, { onDelete: "set null" }),
    visibility: text().notNull().default("public"), // public | private (made for one group)
    notes: text().notNull().default(""), // private, staff only
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [index("events_date").on(t.date, t.startTime)],
);

export const users = pgTable(
  "users",
  {
    id: serial().primaryKey(),
    username: text().notNull().unique(), // lowercase unique handle
    name: text().notNull(), // complete name
    email: text().notNull().unique(), // lowercase unique email
    phone: text().notNull().default(""), // phone number
    passwordHash: text("password_hash").notNull(),
    role: text().notNull().default("member"), // member | manager | admin
    // Circles the team added by hand (workshops before the site, corrections).
    // Circles earned at workshops are counted from checked-in reservations.
    bonusCircles: integer("bonus_circles").notNull().default(0),
    active: integer().notNull().default(1), // 0 = suspended by an admin: can't log in
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [
    uniqueIndex("users_username_lower").on(sql`lower(${t.username})`),
    uniqueIndex("users_email_lower").on(sql`lower(${t.email})`),
  ],
);

/**
 * The loyalty programme: one circle per workshop a member is checked in at.
 * The team decides what each number of circles earns. A repeating milestone is
 * earned again every `circles` circles (10, 20, 30…).
 */
export const loyaltyMilestones = pgTable("loyalty_milestones", {
  id: serial().primaryKey(),
  circles: integer().notNull(),
  title: text().notNull(),
  description: text().notNull().default(""),
  emoji: text().notNull().default("🎀"),
  repeats: integer().notNull().default(0),
  kind: text().notNull().default("gift"), // gift (handed over) | free_booking (a free seat, used online)
  active: integer().notNull().default(1),
  createdAt: text("created_at").notNull().default(now),
});

/** A reward handed over at the studio. `round` is 1 for the first time, 2 for the second… */
export const loyaltyRedemptions = pgTable(
  "loyalty_redemptions",
  {
    id: serial().primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    milestoneId: integer("milestone_id").references(() => loyaltyMilestones.id, { onDelete: "set null" }),
    title: text().notNull(),
    circles: integer().notNull(),
    round: integer().notNull().default(1),
    givenBy: integer("given_by").references(() => users.id, { onDelete: "set null" }),
    reservationId: integer("reservation_id"), // the booking a free seat was used on
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [uniqueIndex("loyalty_redemptions_once").on(t.userId, t.milestoneId, t.round)],
);

export const reservations = pgTable(
  "reservations",
  {
    id: serial().primaryKey(),
    code: text().notNull().unique(), // short reference, e.g. GC-7K2P
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    name: text().notNull(),
    phone: text().notNull().default(""),
    instagram: text().notNull().default(""),
    email: text().notNull().default(""),
    seats: integer().notNull().default(1),
    status: text().notNull().default("pending"), // pending | confirmed | waitlist | attended | no_show | cancelled
    payment: text().notNull().default("unpaid"), // unpaid | deposit | paid
    source: text().notNull().default("website"),
    message: text().notNull().default(""), // from the guest
    adminNotes: text("admin_notes").notNull().default(""), // private
    checkedInAt: text("checked_in_at"), // set when the team scans the booking barcode at the door
    checkedInBy: integer("checked_in_by").references(() => users.id, { onDelete: "set null" }),
    passId: integer("pass_id").references(() => passes.id, { onDelete: "set null" }), // paid with the Girlies Pass
    giftCardId: integer("gift_card_id"), // paid with a gift card (gift_cards.id)
    total: integer(), // DH for the whole booking; NULL = seats × the session price
    discount: integer().notNull().default(0), // DH taken off, e.g. a free workshop reward
    createdAt: text("created_at").notNull().default(now),
    updatedAt: text("updated_at").notNull().default(now),
  },
  (t) => [
    index("reservations_event").on(t.eventId, t.status),
    index("reservations_status").on(t.status, t.createdAt),
    index("reservations_user").on(t.userId, t.status),
  ],
);

/** Everyone on one booking: the person who booked and the friends she brings. */
export const reservationGuests = pgTable(
  "reservation_guests",
  {
    id: serial().primaryKey(),
    reservationId: integer("reservation_id")
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    name: text().notNull(),
    position: integer().notNull().default(0),
  },
  (t) => [index("reservation_guests_reservation").on(t.reservationId, t.position)],
);

/** The types one guest picked, with the price at the time of booking. */
export const reservationGuestOptions = pgTable(
  "reservation_guest_options",
  {
    id: serial().primaryKey(),
    guestId: integer("guest_id")
      .notNull()
      .references(() => reservationGuests.id, { onDelete: "cascade" }),
    optionId: integer("option_id").references(() => workshopOptions.id, { onDelete: "set null" }),
    name: text().notNull(),
    price: integer().notNull().default(0),
  },
  (t) => [index("reservation_guest_options_guest").on(t.guestId)],
);

export const wallPosts = pgTable("wall_posts", {
  id: serial().primaryKey(),
  image: text().notNull(),
  alt: text().notNull().default(""),
  instagram: text().notNull(), // username, no @
  title: text().notNull().default(""), // e.g. "Beanie Night, Dec"
  craft: text().notNull().default("Crochet"),
  featured: integer().notNull().default(0),
  tall: integer().notNull().default(0),
  published: integer().notNull().default(1),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }), // shared by a member
  eventId: integer("event_id").references(() => events.id, { onDelete: "set null" }),
  createdAt: text("created_at").notNull().default(now),
});

export const testimonials = pgTable("testimonials", {
  id: serial().primaryKey(),
  quote: text().notNull(),
  name: text().notNull(),
  role: text().notNull().default(""),
  avatar: text(),
  tone: text().notNull().default("blush"),
  position: integer().notNull().default(0),
  published: integer().notNull().default(1),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }), // a member review
  eventId: integer("event_id").references(() => events.id, { onDelete: "set null" }),
  createdAt: text("created_at").notNull().default(now),
});

export const faqs = pgTable("faqs", {
  id: serial().primaryKey(),
  question: text().notNull(),
  answer: text().notNull(),
  position: integer().notNull().default(0),
});

export const subscribers = pgTable(
  "subscribers",
  {
    id: serial().primaryKey(),
    email: text().notNull(),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [uniqueIndex("subscribers_email").on(sql`lower(${t.email})`)],
);

/** Wrong admin codes per address, so guessing is throttled across servers. */
export const loginAttempts = pgTable("login_attempts", {
  ip: text().primaryKey(),
  count: integer().notNull().default(0),
  until: text().notNull(), // ms since epoch, as text
});

/** "On se deplace": a private party, from first message to the session itself. */
export const privateRequests = pgTable(
  "private_requests",
  {
    id: serial().primaryKey(),
    code: text().notNull().unique(), // e.g. PE-4K7M
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    name: text().notNull(),
    phone: text().notNull().default(""),
    email: text().notNull().default(""),
    instagram: text().notNull().default(""),
    occasion: text().notNull().default("Birthday"),
    preferredDate: text("preferred_date"),
    guests: integer().notNull().default(6),
    workshopId: integer("workshop_id").references(() => workshops.id, { onDelete: "set null" }),
    venue: text().notNull().default("home"), // home | venue | studio
    area: text().notNull().default(""),
    message: text().notNull().default(""),
    status: text().notNull().default("new"), // new | contacted | quoted | booked | done | declined
    quote: integer(), // DH for the whole group
    deposit: integer().notNull().default(0),
    eventId: integer("event_id").references(() => events.id, { onDelete: "set null" }),
    adminNotes: text("admin_notes").notNull().default(""),
    createdAt: text("created_at").notNull().default(now),
    updatedAt: text("updated_at").notNull().default(now),
  },
  (t) => [index("private_requests_status").on(t.status, t.createdAt), index("private_requests_user").on(t.userId)],
);

/** The Girlies Pass: a monthly membership with a set number of workshops. */
export const passes = pgTable("passes", {
  id: serial().primaryKey(),
  userId: integer("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  status: text().notNull().default("waitlist"), // waitlist | active | paused | ended
  sessionsPerMonth: integer("sessions_per_month").notNull().default(2),
  price: integer().notNull().default(500),
  startedOn: text("started_on"),
  renewsOn: text("renews_on"),
  notes: text().notNull().default(""),
  createdAt: text("created_at").notNull().default(now),
  updatedAt: text("updated_at").notNull().default(now),
});

/** "Offer a workshop": one seat or an amount, redeemed on a booking. */
export const giftCards = pgTable("gift_cards", {
  id: serial().primaryKey(),
  code: text().notNull().unique(), // e.g. GIFT-7K2P
  kind: text().notNull().default("seat"), // seat | amount
  value: integer().notNull().default(1), // seats, or DH
  buyerName: text("buyer_name").notNull().default(""),
  buyerContact: text("buyer_contact").notNull().default(""),
  recipientName: text("recipient_name").notNull().default(""),
  message: text().notNull().default(""),
  status: text().notNull().default("active"), // active | redeemed | cancelled
  paid: integer().notNull().default(0),
  expiresOn: text("expires_on"),
  redeemedAt: text("redeemed_at"),
  reservationId: integer("reservation_id").references(() => reservations.id, { onDelete: "set null" }),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  notes: text().notNull().default(""),
  createdAt: text("created_at").notNull().default(now),
});

/** Everything on the table, so a session never starts short of glasses or yarn. */
export const supplies = pgTable("supplies", {
  id: serial().primaryKey(),
  name: text().notNull(),
  craft: text().notNull().default(""),
  unit: text().notNull().default("piece"),
  inStock: real("in_stock").notNull().default(0),
  reorderAt: real("reorder_at").notNull().default(0),
  cost: integer().notNull().default(0), // DH per unit
  supplier: text().notNull().default(""),
  notes: text().notNull().default(""),
  active: integer().notNull().default(1),
  createdAt: text("created_at").notNull().default(now),
});

/** How much of a supply one seat of a workshop uses. */
export const workshopSupplies = pgTable(
  "workshop_supplies",
  {
    workshopId: integer("workshop_id")
      .notNull()
      .references(() => workshops.id, { onDelete: "cascade" }),
    supplyId: integer("supply_id")
      .notNull()
      .references(() => supplies.id, { onDelete: "cascade" }),
    perSeat: real("per_seat").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.workshopId, t.supplyId] })],
);

/** Restocks, corrections and what each session used. */
export const stockMoves = pgTable(
  "stock_moves",
  {
    id: serial().primaryKey(),
    supplyId: integer("supply_id")
      .notNull()
      .references(() => supplies.id, { onDelete: "cascade" }),
    change: real().notNull(),
    reason: text().notNull().default("adjust"), // restock | used | adjust
    eventId: integer("event_id").references(() => events.id, { onDelete: "set null" }),
    note: text().notNull().default(""),
    byUser: integer("by_user").references(() => users.id, { onDelete: "set null" }),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [index("stock_moves_supply").on(t.supplyId, t.createdAt)],
);
