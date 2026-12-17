import mongoose from "mongoose";

const contactTicketSchema = new mongoose.Schema(
  {
    ticketRef: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, default: "", trim: true, maxlength: 24 },
    subject: { type: String, required: true, trim: true, maxlength: 140 },
    category: {
      type: String,
      enum: ["general", "appointment", "payment", "technical", "feedback"],
      default: "general",
    },
    message: { type: String, required: true, trim: true, maxlength: 2500 },
    status: { type: String, enum: ["open", "in-progress", "resolved"], default: "open" },
    adminReply: { type: String, default: "" },
  },
  { timestamps: true }
);

contactTicketSchema.index({ status: 1, createdAt: -1 });

export const ContactTicket = mongoose.model("ContactTicket", contactTicketSchema);
