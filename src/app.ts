import express from "express";
import { prisma } from "./config/prisma.js";
import routes from "./routes.js";
import cors from "cors";

const app = express();
// Enable CORS for all routes and origins
app.use(cors());
app.get("/health", async (_req, res) => {
  res.removeHeader("X-Powered-By");
  res.set("Cache-Control", "no-store");

  let healthy = false;
  try {
    await prisma.$transaction(
      async (tx) => {
        // Limit the probe without changing timeouts for pooled API connections.
        await tx.$executeRaw`SET LOCAL statement_timeout = '1000ms'`;
        await tx.$queryRaw`SELECT 1`;
      },
      { maxWait: 1000, timeout: 1500 },
    );
    healthy = true;
  } catch {
    // Keep connection and query errors private.
  }

  res.status(healthy ? 200 : 503).json({
    status: healthy ? "healthy" : "unhealthy",
    database: healthy ? "connected" : "unavailable",
    timestamp: new Date().toISOString(),
  });
});

app.use(express.json());
app.use("/api", routes);
app.use("/", function (req, res) {
  res.statusCode = 404;
  // print incoming route and method to console
  console.log(`Incoming request: ${req.method} ${req.originalUrl}`);
  res.json({ success: false, message: "Route not found", data: {} });
});
export default app;
