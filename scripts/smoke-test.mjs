/**
 * CareSync API smoke test.
 *
 * Exercises the live Express + MongoDB API end to end:
 *  - public catalogue, compound filters, sorting & pagination
 *  - JWT auth + role guards (patient / operator / admin)
 *  - operator slot creation (auto-injected fields) + overlap 409
 *  - appointment booking + double-booking 409
 *  - payment checkout + sandbox completion + slot confirmation
 *  - AI triage, contact ticket + admin reply
 *  - aggregation analytics for operator & admin
 *  - admin verification / user / audit endpoints
 *
 * Usage:  npm run smoke          (API must be running on API_URL or http://localhost:5000)
 */

import "dotenv/config";

const BASE = (process.env.SMOKE_API_URL || process.env.API_URL || "http://localhost:5000").replace(/\/$/, "");
const stamp = Date.now().toString(36).toUpperCase();

let passed = 0;
let failed = 0;
const failures = [];

function ok(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? ` -- ${detail}` : ""}`);
  }
}

function section(title) {
  console.log(`\n== ${title} ==`);
}

async function request(method, path, { token, body, redirect = "follow", raw = false } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect,
  });
  const contentType = res.headers.get("content-type") || "";
  let payload = null;
  if (contentType.includes("application/json")) {
    payload = await res.json().catch(() => null);
  } else if (!raw) {
    payload = await res.text().catch(() => "");
  }
  return { status: res.status, data: payload, headers: res.headers, res };
}

const api = {
  get: (path, opts) => request("GET", path, opts),
  post: (path, body, opts = {}) => request("POST", path, { ...opts, body }),
  put: (path, body, opts = {}) => request("PUT", path, { ...opts, body }),
  patch: (path, body, opts = {}) => request("PATCH", path, { ...opts, body }),
  delete: (path, opts) => request("DELETE", path, opts),
};

function futureDate(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

async function main() {
  console.log(`CareSync smoke test against ${BASE}`);

  // ---------------------------------------------------------------- health
  section("Health & public config");
  const health = await api.get("/api/health");
  ok("GET /api/health returns ok", health.status === 200 && health.data?.status === "ok");
  const config = await api.get("/api/config");
  ok("GET /api/config exposes hospital + gateway", config.status === 200 && Boolean(config.data?.config?.hospital?.name));
  ok("Hospital brand is Fouad Al-Khateeb Hospital", /Fouad Al-Khateeb Hospital/.test(config.data?.config?.hospital?.name || ""));
  const stats = await api.get("/api/stats/public");
  ok("GET /api/stats/public returns aggregates", stats.status === 200 && (stats.data?.stats?.verifiedSpecialists ?? 0) >= 1);
  const gatewayMode = config.data?.config?.paymentGateway;

  // -------------------------------------------------------------- catalogue
  section("Specialist catalogue (compound filter + sort + pagination)");
  const list = await api.get("/api/doctors?department=cardiology&minFee=0&maxFee=5000&search=&sort=fee_asc&page=1&limit=3");
  const doctors = list.data?.doctors || [];
  ok("GET /api/doctors returns paginated structure", list.status === 200 && Array.isArray(doctors) && Boolean(list.data?.pagination));
  ok("Department filter only returns cardiology", doctors.length > 0 && doctors.every((d) => d.department === "cardiology"));
  const fees = doctors.map((d) => d.consultationFee);
  ok("Sort by fee ascending is ordered", fees.every((f, i) => i === 0 || fees[i - 1] <= f), JSON.stringify(fees));
  ok("Pagination limit respected", doctors.length <= 3 && typeof list.data.pagination.total === "number");

  const search = await api.get("/api/doctors?search=cardio&page=1&limit=5");
  ok("Text search responds", search.status === 200 && Array.isArray(search.data?.doctors));

  const depts = await api.get("/api/doctors/departments");
  ok("GET /api/doctors/departments returns six specialties", depts.status === 200 && depts.data?.departments?.length === 6);
  const clinics = await api.get("/api/doctors/clinics");
  ok("GET /api/doctors/clinics returns hospital network", clinics.status === 200 && (clinics.data?.centers?.length || 0) >= 1);
  const featured = await api.get("/api/doctors/featured");
  ok("GET /api/doctors/featured returns specialists", featured.status === 200 && (featured.data?.doctors?.length || 0) >= 1);

  const targetDoctor = doctors[0] || featured.data?.doctors?.[0];
  ok("Found a target specialist", Boolean(targetDoctor));
  const doctorId = targetDoctor?.id || targetDoctor?._id;
  const detail = await api.get(`/api/doctors/${doctorId}`);
  ok("GET /api/doctors/:id returns profile", detail.status === 200 && Boolean(detail.data?.doctor));
  const publicSlots = await api.get(`/api/slots?doctor=${doctorId}`);
  ok("GET /api/slots public availability responds", publicSlots.status === 200 && Array.isArray(publicSlots.data?.slots));
  const badSlots = await api.get("/api/slots");
  ok("GET /api/slots requires a doctor id (400)", badSlots.status === 400);
  const reviews = await api.get(`/api/doctors/${doctorId}/reviews`);
  ok("GET /api/doctors/:id/reviews responds", reviews.status === 200);

  // ------------------------------------------------------------------- auth
  section("Authentication & role guards");
  const adminLogin = await api.post("/api/auth/login", { email: "admin@caresync.com", password: "Admin@1234" });
  ok("Admin login succeeds", adminLogin.status === 200 && adminLogin.data?.user?.role === "admin");
  const adminToken = adminLogin.data?.token;

  const operatorLogin = await api.post("/api/auth/login", { email: "dr.arif@caresync.com", password: "Doctor@123" });
  ok("Operator login succeeds", operatorLogin.status === 200 && operatorLogin.data?.user?.role === "operator");
  const operatorToken = operatorLogin.data?.token;

  const patientEmail = `smoke.patient.${stamp.toLowerCase()}@caresync.test`;
  const patientReg = await api.post("/api/auth/register", {
    name: "Smoke Test Patient",
    email: patientEmail,
    password: "Smoke@1234",
    phone: "+8801712345678",
  });
  ok("Patient registration succeeds", patientReg.status === 201 && patientReg.data?.user?.role === "patient");
  const patientToken = patientReg.data?.token;
  const patientUser = patientReg.data?.user;

  const weakPw = await api.post("/api/auth/register", {
    name: "Weak Password",
    email: `weak.${stamp.toLowerCase()}@caresync.test`,
    password: "alllowercase",
  });
  ok("Weak password rejected (policy: upper + lower + 6 chars)", weakPw.status === 400);

  const noAuth = await api.get("/api/appointments/my");
  ok("Protected route rejects missing token (401)", noAuth.status === 401);
  const wrongRole = await api.get("/api/admin/users", { token: patientToken });
  ok("Patient token rejected on admin route (403)", wrongRole.status === 403);
  const wrongRoleOp = await api.post("/api/slots", { date: futureDate(30), startTime: "08:00", endTime: "08:30", fee: 500, mode: "In-Person" }, { token: patientToken });
  ok("Patient token rejected on operator slot route (403)", wrongRoleOp.status === 403);

  const me = await api.get("/api/auth/me", { token: patientToken });
  ok("GET /api/auth/me returns current user", me.status === 200 && me.data?.user?.email === patientEmail);

  // -------------------------------------------------------- slots & overlap
  section("Operator slots: auto-injected identity + overlap prevention");
  const slotDate = futureDate(40 + Math.floor(Math.random() * 320));
  const slotHour = String(8 + Math.floor(Math.random() * 12)).padStart(2, "0");
  const slotMinute = Math.random() < 0.5 ? "00" : "30";
  const startMinutes = Number(slotHour) * 60 + Number(slotMinute);
  const endMinutes = startMinutes + 30;
  const overlapEndMinutes = startMinutes + 45;
  const hhmm = (mins) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  const slotStart = hhmm(startMinutes);
  const slotEnd = hhmm(endMinutes);
  const overlapStart = hhmm(startMinutes + 15);
  const overlapEnd = hhmm(overlapEndMinutes);
  const slotPayload = {
    date: slotDate,
    startTime: slotStart,
    endTime: slotEnd,
    fee: 1200,
    mode: "In-Person",
    // Attempted spoof fields must be ignored in favour of the JWT session
    doctorName: "Spoofed Doctor",
    department: "cardiology",
    clinicAffiliation: "Spoofed Clinic",
  };
  const slotCreated = await api.post("/api/slots", slotPayload, { token: operatorToken });
  ok("Operator creates a slot (201)", slotCreated.status === 201 && Boolean(slotCreated.data?.slot?.id || slotCreated.data?.slot?._id));
  const createdSlot = slotCreated.data?.slot;
  if (createdSlot) {
    ok("Doctor identity injected from session (spoof ignored)", createdSlot.doctorName === operatorLogin.data.user.name && createdSlot.doctorName !== "Spoofed Doctor");
    ok("Department + affiliation injected server-side", createdSlot.department === "cardiology" && /Fouad Al-Khateeb/.test(createdSlot.clinicAffiliation || ""));
    ok("Slot starts available", createdSlot.status === "available");
  }

  const overlap = await api.post(
    "/api/slots",
    { date: slotDate, startTime: overlapStart, endTime: overlapEnd, fee: 1200, mode: "In-Person" },
    { token: operatorToken }
  );
  ok("Overlapping slot rejected with 409", overlap.status === 409, `got ${overlap.status}`);

  const invalidSlot = await api.post(
    "/api/slots",
    { date: slotDate, startTime: "21:00", endTime: "21:05", fee: 500, mode: "In-Person" },
    { token: operatorToken }
  );
  ok("Too-short slot rejected (400)", invalidSlot.status === 400);

  const mySlots = await api.get("/api/slots/mine", { token: operatorToken });
  ok("GET /api/slots/mine lists operator schedule", mySlots.status === 200 && Array.isArray(mySlots.data?.slots));

  // ------------------------------------------------- appointment + payment
  section("Booking, double-booking guard & payment flow");
  const slotId = createdSlot?.id || createdSlot?._id;
  if (slotId) {
    const bookingBody = {
      slotId,
      patientPhone: "+8801712345678",
      patientAge: 31,
      patientGender: "male",
      reason: "Smoke test: intermittent chest tightness during exercise.",
    };
    const booking = await api.post("/api/appointments", bookingBody, { token: patientToken });
    ok("Patient books slot (201 pending)", booking.status === 201 && booking.data?.appointment?.status === "pending");
    const appointment = booking.data?.appointment;
    const appointmentId = appointment?.id || appointment?._id;
    ok("Booking reference generated", /^CS-[A-Z0-9]{6}$/.test(appointment?.bookingRef || ""));

    // Duplicate attempt by same patient must fail cleanly
    const dupSame = await api.post("/api/appointments", bookingBody, { token: patientToken });
    ok("Double-booking same slot rejected with 409", dupSame.status === 409, `got ${dupSame.status}`);

    // Another patient attempting the reserved slot must also receive 409
    const secondReg = await api.post("/api/auth/register", {
      name: "Second Smoke Patient",
      email: `smoke.patient2.${stamp.toLowerCase()}@caresync.test`,
      password: "Smoke@1234",
    });
    const secondToken = secondReg.data?.token;
    const dupOther = await api.post("/api/appointments", bookingBody, { token: secondToken });
    ok("Second patient cannot take reserved slot (409)", dupOther.status === 409, `got ${dupOther.status}`);

    const afterBook = await api.get("/api/appointments/my", { token: patientToken });
    ok("GET /api/appointments/my includes new booking", afterBook.status === 200 && afterBook.data?.appointments?.some((a) => (a.id || a._id) === appointmentId));

    // Payment init
    const init = await api.post("/api/payments/init", { appointmentId }, { token: patientToken });
    ok("Payment session initialised (201)", init.status === 201 && Boolean(init.data?.transactionId));
    ok("Gateway URL returned", Boolean(init.data?.gatewayUrl));
    const txn = init.data?.transactionId;

    if (gatewayMode === "demo" && txn) {
      const checkout = await api.get(`/api/payments/demo-checkout?txn=${encodeURIComponent(txn)}`, { raw: true });
      ok("Demo sandbox checkout page renders (200)", checkout.status === 200);

      const complete = await request("POST", "/api/payments/demo-complete", {
        body: { txn, outcome: "success" },
        redirect: "manual",
      });
      const location = complete.headers.get("location") || "";
      const isRedirect = [301, 302, 303, 307, 308].includes(complete.status);
      ok(
        "Demo payment success redirects to client success page",
        isRedirect && location.includes("/payment/success"),
        `status ${complete.status} loc ${location}`
      );

      const payStatus = await api.get(`/api/payments/status/${appointmentId}`, { token: patientToken });
      ok("Appointment confirmed + payment paid", payStatus.status === 200 && payStatus.data?.appointmentStatus === "confirmed" && payStatus.data?.paymentStatus === "paid");
      ok("Payment record stores transaction ID + timestamp", payStatus.data?.payment?.transactionId === txn && Boolean(payStatus.data?.payment?.paidAt));

      const slotAfter = await api.get(`/api/slots?doctor=${createdSlot?.doctor || doctorId}`);
      const thisSlot = (slotAfter.data?.slots || []).find((s) => (s.id || s._id) === slotId);
      ok("Booked slot is no longer offered as available", slotAfter.status === 200 && !thisSlot);
      const bookAgain = await api.post("/api/appointments", bookingBody, { token: secondToken });
      ok("Booked slot cannot be re-booked (409)", bookAgain.status === 409, `got ${bookAgain.status}`);
    } else if (gatewayMode === "sslcommerz") {
      console.log("  SKIP  Demo completion skipped (SSLCommerz mode configured)");
    }

    // Operator workflow + queue
    const queue = await api.get("/api/appointments/queue", { token: operatorToken });
    ok("Operator queue responds", queue.status === 200 && Array.isArray(queue.data?.appointments));

    // Patient cannot hit operator workflow endpoints
    const forbidden = await api.patch(`/api/appointments/${appointmentId}/status`, { status: "confirmed" }, { token: patientToken });
    ok("Patient blocked from operator status endpoint (403)", forbidden.status === 403);
  }

  // ---------------------------------------------------------------- AI chat
  section("AI health assistant");
  const ai = await api.post("/api/ai/chat", {
    message: "I have had a throbbing headache on one side with light sensitivity for 3 days.",
    history: [],
    token: null,
  });
  ok("POST /api/ai/chat responds", ai.status === 200 && typeof ai.data?.message === "string" && ai.data.message.length > 20);
  ok("AI returns structured triage fields", Boolean(ai.data?.urgency) && Array.isArray(ai.data?.suggestedDoctors) && Array.isArray(ai.data?.disclaimers) && ai.data.disclaimers.length > 0);
  ok("AI recommends a department for headache", Boolean(ai.data?.recommendedDepartment?.slug));
  const aiShort = await api.post("/api/ai/chat", { message: "a", history: [] });
  ok("AI validates short messages (400)", aiShort.status === 400);

  // ------------------------------------------------------------ contact desk
  section("Contact tickets");
  const ticketRes = await api.post("/api/contact", {
    name: "Smoke Test Patient",
    email: patientEmail,
    phone: "+8801712345678",
    subject: "Smoke test support ticket",
    message: "This is an automated smoke-test message verifying the contact ticket workflow.",
    category: "general",
  });
  ok("POST /api/contact creates ticket (201)", ticketRes.status === 201 && /^TKT-[A-Z0-9]{6}$/.test(ticketRes.data?.ticket?.ticketRef || ""));
  const ticketId = ticketRes.data?.ticket?.id || ticketRes.data?.ticket?._id;
  if (ticketId && adminToken) {
    const updateTicket = await api.patch(`/api/contact/${ticketId}`, { status: "resolved", adminReply: "Thanks for reaching out — resolved by smoke test." }, { token: adminToken });
    ok("Admin replies + resolves ticket", updateTicket.status === 200 && updateTicket.data?.ticket?.status === "resolved");
  }

  // -------------------------------------------------------------- analytics
  section("Aggregation analytics");
  const opAnalytics = await api.get("/api/analytics/operator", { token: operatorToken });
  const op = opAnalytics.data?.analytics;
  ok("Operator analytics responds", opAnalytics.status === 200 && Boolean(op && typeof op.totalAppointments === "number" && Array.isArray(op.trend)));
  const adminAnalytics = await api.get("/api/analytics/admin", { token: adminToken });
  const adm = adminAnalytics.data?.analytics;
  ok("Admin analytics responds", adminAnalytics.status === 200 && Boolean(adm?.totals && adm?.users && adm?.doctors));
  ok("Admin analytics includes monthly + department aggregation", Array.isArray(adm?.monthly) && Array.isArray(adm?.byDepartment));
  const patientAnalytics = await api.get("/api/analytics/admin", { token: patientToken });
  ok("Patient blocked from admin analytics (403)", patientAnalytics.status === 403);

  // ------------------------------------------------------------- admin APIs
  section("Admin verification, users & audit endpoints");
  const adminDoctors = await api.get("/api/admin/doctors?status=pending&page=1&limit=10", { token: adminToken });
  ok("Pending verification queue responds", adminDoctors.status === 200 && Array.isArray(adminDoctors.data?.doctors));
  const pendingDoctor = adminDoctors.data?.doctors?.[0];
  if (pendingDoctor) {
    const pendingId = pendingDoctor.id || pendingDoctor._id;
    const rejectNoReason = await api.patch(`/api/admin/doctors/${pendingId}/verify`, { action: "reject" }, { token: adminToken });
    ok("Reject without reason is validated (400)", rejectNoReason.status === 400);
  } else {
    console.log("  SKIP  No pending doctor to test rejection validation");
  }
  const adminUsers = await api.get("/api/admin/users?page=1&limit=10", { token: adminToken });
  ok("Admin users list responds", adminUsers.status === 200 && Array.isArray(adminUsers.data?.users));
  const adminAppts = await api.get("/api/admin/appointments?page=1&limit=10", { token: adminToken });
  ok("Admin appointments list responds", adminAppts.status === 200 && Array.isArray(adminAppts.data?.appointments));
  const adminPayments = await api.get("/api/admin/payments?page=1&limit=10", { token: adminToken });
  ok("Admin payments audit responds", adminPayments.status === 200 && Array.isArray(adminPayments.data?.payments) && Boolean(adminPayments.data?.summary));
  const adminTickets = await api.get("/api/contact?page=1&limit=10", { token: adminToken });
  ok("Admin contact tickets list responds", adminTickets.status === 200 && Array.isArray(adminTickets.data?.tickets));

  const selfSuspend = await api.patch(`/api/admin/users/${adminLogin.data.user.id || adminLogin.data.user._id}/status`, { status: "suspended" }, { token: adminToken });
  ok("Admin cannot suspend own account (400/409)", [400, 409].includes(selfSuspend.status), `got ${selfSuspend.status}`);

  // ---------------------------------------------------------------- summary
  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.log("Failed checks:");
    failures.forEach((f) => console.log(`  - ${f}`));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("\nSmoke test aborted:", error);
  process.exitCode = 1;
});
