import express from "express";
import routes from "./routes.js";
import cors from "cors";

const app = express();
// Enable CORS for all routes and origins
app.use(cors());
app.use(express.json());
app.use("/api", routes);
app.use("/", function (req, res) {
  res.statusCode = 404;
  // print incoming route and method to console
  console.log(`Incoming request: ${req.method} ${req.originalUrl}`);
  res.json({ success: false, message: "Route not found", data: {} });
});
export default app;
