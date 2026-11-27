import cors from "cors";
import express from "express";
import { errorHandler, notFound } from "./middleware/errors";
import { todosRouter } from "./routes/todos";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { auth } from "./auth";
export const app = express();

// The React app runs on another origin (http://localhost:5173), so the browser needs CORS headers.
// app.use(cors({ origin: process.env.CORS_ORIGIN ?? "http://localhost:5173" }));

app.all("/api/auth/*splat", toNodeHandler(auth));
app.use(express.json());

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.get("/api/me", async (request, response) => {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
  });
  if (!session) {
    response.status(401).json({ error: "Not logged in" });
    return;
  }
  response.json(session.user);
});

app.use("/api/todos", todosRouter);

// Always last: the 404 handler, then the error handler.
app.use(notFound);
app.use(errorHandler);
