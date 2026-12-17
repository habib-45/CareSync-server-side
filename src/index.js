import { connectDB } from "./config/db.js";
import { env } from "./config/env.js";
import app from "./app.js";

// server side

async function start() {
  try {
    await connectDB();
    const server = app.listen(env.port, () => {
      console.log(`[server] CareSync API running at ${env.apiUrl} (${env.nodeEnv})`);
      console.log(`[server] Client origin: ${env.clientUrl}`);
      console.log(
        `[server] Payment gateway: ${env.payment.sslcommerzEnabled ? "SSLCommerz Sandbox" : "Demo Sandbox"}`
      );
      console.log(`[server] AI assistant: ${env.gemini.apiKey ? "Google Gemini" : "Built-in triage fallback"}`);
    });

    const shutdown = async (signal) => {
      console.log(`\n[server] ${signal} received — shutting down gracefully.`);
      server.close(async () => {
        const { disconnectDB } = await import("./config/db.js");
        await disconnectDB();
        process.exit(0);
      });
    };
    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  } catch (error) {
    console.error("[server] Failed to start:", error.message);
    if (String(error.message).includes("ECONNREFUSED")) {
      console.error("[server] MongoDB is not reachable. Run `npm run db` in another terminal or set MONGODB_URI.");
    }
    process.exit(1);
  }
}

process.on("unhandledRejection", (reason) => {
  console.error("[server] Unhandled rejection:", reason);
});

start();
