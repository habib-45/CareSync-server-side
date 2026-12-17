import { ContactTicket } from "../models/ContactTicket.js";
import { ApiError, asyncHandler } from "../utils/ApiError.js";
import { escapeRegex, paginationFromQuery, randomCode } from "../utils/helpers.js";
import { isValidId } from "../utils/token.js";

const shape = (doc) => {
  const plain = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  return { ...plain, id: String(plain._id) };
};

export const submitContactTicket = asyncHandler(async (req, res) => {
  const { name, email, phone = "", subject, message, category = "general" } = req.body || {};
  const cleanName = String(name || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanSubject = String(subject || "").trim();
  const cleanMessage = String(message || "").trim();

  if (cleanName.length < 2) throw new ApiError(400, "Please enter your full name.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new ApiError(400, "Please enter a valid email address.");
  if (cleanSubject.length < 3) throw new ApiError(400, "Please enter a subject (at least 3 characters).");
  if (cleanMessage.length < 10) throw new ApiError(400, "Please describe your query in at least 10 characters.");
  if (cleanMessage.length > 2500) throw new ApiError(400, "Message must be under 2500 characters.");

  const allowedCategories = ["general", "appointment", "payment", "technical", "feedback"];
  let ticketRef = randomCode("TKT", 6);
  for (let i = 0; i < 4; i += 1) {
    if (!(await ContactTicket.exists({ ticketRef }))) break;
    ticketRef = randomCode("TKT", 6);
  }

  const ticket = await ContactTicket.create({
    ticketRef,
    name: cleanName,
    email: cleanEmail,
    phone: String(phone || "").trim().slice(0, 24),
    subject: cleanSubject.slice(0, 140),
    category: allowedCategories.includes(category) ? category : "general",
    message: cleanMessage,
  });

  res.status(201).json({
    success: true,
    message: `Support ticket ${ticketRef} created. Our care team replies within one business day.`,
    ticket: shape(ticket),
  });
});

export const listContactTickets = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginationFromQuery(req.query, 12, 50);
  const filter = {};
  if (req.query.status && ["open", "in-progress", "resolved"].includes(req.query.status)) {
    filter.status = req.query.status;
  }
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filter.$or = [{ ticketRef: rx }, { name: rx }, { email: rx }, { subject: rx }];
  }

  const [tickets, total] = await Promise.all([
    ContactTicket.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ContactTicket.countDocuments(filter),
  ]);

  res.json({
    success: true,
    tickets: tickets.map(shape),
    pagination: {
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
      hasNext: page * limit < total,
      hasPrev: page > 1,
    },
  });
});

export const updateContactTicket = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) throw new ApiError(404, "Ticket not found.");
  const ticket = await ContactTicket.findById(id);
  if (!ticket) throw new ApiError(404, "Ticket not found.");

  if (req.body?.status !== undefined) {
    if (!["open", "in-progress", "resolved"].includes(req.body.status)) {
      throw new ApiError(400, "Invalid ticket status.");
    }
    ticket.status = req.body.status;
  }
  if (req.body?.adminReply !== undefined) {
    ticket.adminReply = String(req.body.adminReply || "").trim().slice(0, 2000);
  }
  await ticket.save();

  res.json({
    success: true,
    message: `Ticket ${ticket.ticketRef} updated.`,
    ticket: shape(ticket.toObject()),
  });
});
