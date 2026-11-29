# Backend OAuth Basic: Demo End

The empty project of `demo-start` with a **login with GitHub** (Better Auth). There is no database: Better Auth keeps the login in an encrypted cookie ("stateless").

```
backend/
  src/auth.ts          Better Auth: the whole login in one file
  src/server.ts        the Better Auth handler (before express.json()) and GET /api/me (401 without login)
frontend/
  vite.config.ts       forwards /api to the backend (no CORS needed)
  src/auth-client.ts   the Better Auth client
  src/App.tsx          login button, picture, name, "Ask the backend: who am I?", logout
```

## Run it

Like `demo-start`: your own GitHub OAuth App (callback URL `http://localhost:5173/api/auth/callback/github`), `backend/.env` from `.env.example`, then `npm i` and `npm run dev` in `backend/` and in `frontend/`. Open `http://localhost:5173`.

**Try:** log in, note the `id` of "Ask the backend", restart the backend, log out and in again: the `id` is a new one. Without a database the server forgets its users at a restart.

---

# Log In with GitHub – Morning

## The Idea

- **Authentication:** Who are you? ← today
- **Authorization:** What may you do?

| At a festival 🎪          | In our app                  |
| ------------------------- | --------------------------- |
| ID check at the entrance  | GitHub checks who you are   |
| You get a wristband       | The browser gets a cookie   |
| Security checks the wristband | The backend checks the cookie |
| Leaving: wristband cut    | Logout                      |

The login in four steps (Better Auth does all of them):

1. Click "Log in" → our API sends you to GitHub.
2. Log in at GitHub → GitHub sends you back with a one-time code.
3. Our API swaps the code for your name, email and picture.
4. Our API gives your browser a cookie. Logged in!

## Setup

### 0. The project of the demo (to try it yourself)

```bash
npx ghcd@latest wd-bootcamp/sd-challenges/tree/main/sessions/backend-oauth-basic/demo-end
cd demo-end
```

All commands below run in this `demo-end` folder.

### 1. GitHub OAuth App

GitHub → Settings → Developer settings → OAuth Apps → New OAuth App

| Field                       | Value                                          |
| --------------------------- | ---------------------------------------------- |
| Homepage URL                | `http://localhost:5173`                        |
| Authorization callback URL  | `http://localhost:5173/api/auth/callback/github` |

Click "Generate a new client secret" and copy it right away (shown only once).

This one OAuth App works for the demo and for your todo app.

### 2. `.env` in `backend/`

```bash
cd backend
cp .env.example .env
```

Fill in `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `BETTER_AUTH_SECRET`:

```bash
node -p "require('crypto').randomBytes(32).toString('hex')"
```

> 🔒 The client secret and `BETTER_AUTH_SECRET` are secrets: never in a commit, chat or prompt.

### 3. Start (two terminals)

```bash
cd backend && npm i && npm run dev    # http://localhost:3001
cd frontend && npm i && npm run dev   # http://localhost:5173
```

Open `http://localhost:5173`.

## The Code

### `backend/src/auth.ts`: the whole login

```ts
import { betterAuth } from "better-auth";

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  socialProviders: {
    github: {
      // "as string": we tell TypeScript that this value is in .env
      clientId: process.env.GITHUB_CLIENT_ID as string,
      clientSecret: process.env.GITHUB_CLIENT_SECRET as string,
    },
  },
});
```

### `backend/src/server.ts`: two important parts

```ts
import express from "express";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { auth } from "./auth";

const app = express();

// Better Auth answers everything under /api/auth. BEFORE express.json()!
app.all("/api/auth/*splat", toNodeHandler(auth));

app.use(express.json());

// Our own route: who am I?
app.get("/api/me", async (request, response) => {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
  if (!session) {
    response.status(401).json({ error: "Not logged in" });
    return;
  }
  response.json(session.user);
});
```

### `frontend/src/auth-client.ts`: the connection to Better Auth

```ts
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();
```

### `frontend/src/App.tsx`: three calls

```tsx
import { authClient } from "./auth-client";

const { data: session } = authClient.useSession(); // who is logged in?
authClient.signIn.social({ provider: "github", callbackURL: "/" }); // log in
authClient.signOut(); // log out
```

## ✅ Try It

| #   | Do this                              | You should see                                      |
| --- | ------------------------------------ | --------------------------------------------------- |
| 1   | Not logged in: "Ask the backend"     | `{ "error": "Not logged in" }` → a 401              |
| 2   | "Log in with GitHub"                 | your picture and name                               |
| 3   | DevTools → Application → Cookies     | `better-auth.session_token` (HttpOnly)              |
| 4   | Console: `document.cookie`           | empty! The page cannot read the cookie              |
| 5   | "Ask the backend"                    | your user                                           |
| 6   | "Log out", "Ask the backend"         | 401 again                                           |

## 🧪 Experiment: Restart the Server

1. Log in, "Ask the backend", write down your `id`.
2. Stop the backend (Ctrl+C), start it again. Reload the page. Still logged in?
3. Log out, log in again, "Ask the backend". Same `id`?

What happened? → This afternoon.

## Your Turn: The Todo App

Add the same login to your todo app of Recap Project 7: `challenges-backend-oauth-basic.md`.

## Remember

- Better Auth does the whole login. We configure it.
- 401 = not logged in.
- HttpOnly = JavaScript cannot read the cookie. Good!
- Secrets stay in `.env`.

---

# Log In with GitHub – Afternoon

**Goal:** The server remembers you. Users are saved in MongoDB and loaded from the database.

## The Problem from the Morning

After a server restart you got a new `id`. Without a database, the server keeps users only in its memory. Restart = memory empty = you are a stranger again.

> 💡 The database is the memory of the server.

|         | Morning                          | Afternoon                          |
| ------- | -------------------------------- | ---------------------------------- |
| Server restart | forgets everybody         | remembers everybody                |
| Logout  | cookie deleted in this browser   | session deleted in the database    |

## Setup

```bash
npx ghcd@latest wd-bootcamp/sd-challenges/tree/main/sessions/backend-oauth-advanced/demo-end
cd demo-end/backend
npm i
```

Copy your `.env` from the morning into `backend/` and add one line (your MongoDB, the database name at the end):

```
MONGODB_URI=mongodb://127.0.0.1:27017/github-login-demo
```

Then start both servers like in the morning (`npm i` in `frontend/`, too).

## What Changed

### 1. `backend/src/auth.ts`: connect to MongoDB, give it to Better Auth

```ts
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb"; // ← NEW
import { MongoClient } from "mongodb"; // ← NEW

const client = new MongoClient(process.env.MONGODB_URI as string);
export const db = client.db();

export const auth = betterAuth({
  database: mongodbAdapter(db), // ← NEW: that's it!
  // ... the rest stays the same
});
```

### 2. `backend/src/server.ts`: load from the database

```ts
import express from "express";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { auth, db } from "./auth"; // ← NEW: db

// ...

// Who am I? → from the database
app.get("/api/me", async (request, response) => {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
  if (!session) {
    response.status(401).json({ error: "Not logged in" });
    return;
  }
  const user = await db.collection("user").findOne({ email: session.user.email });
  if (!user) {
    response.status(404).json({ error: "User not found" });
    return;
  }
  response.json({ name: user.name, email: user.email, image: user.image, createdAt: user.createdAt });
});

// Everybody who has logged in → from the database
app.get("/api/users", async (request, response) => {
  // ... same session check as above
  const users = await db.collection("user").find().toArray();
  response.json(users.map((user) => ({ name: user.name, image: user.image })));
});
```

### 3. `frontend/src/App.tsx`: after the login, load `/api/me` and `/api/users`

```tsx
import { useEffect, useState } from "react";
import { authClient } from "./auth-client";

// What our backend sends
type Me = { name: string; email: string; image: string; createdAt: string };
type User = { name: string; image: string };

const [me, setMe] = useState<Me | null>(null);
const [users, setUsers] = useState<User[]>([]);

useEffect(() => {
  if (!session) return;
  fetch("/api/me").then((response) => response.json()).then(setMe);
  fetch("/api/users").then((response) => response.json()).then(setUsers);
}, [session?.user.id]);
```

## ✅ Try It

| #   | Do this                                | You should see                                         |
| --- | -------------------------------------- | ------------------------------------------------------ |
| 1   | Log in                                 | "In our database since …" and the list of users        |
| 2   | Compass, refresh                       | new collections: `user`, `account`, `session`, `verification` |
| 3   | Open your `user` document              | your name, email, picture, `createdAt`                 |
| 4   | Restart the backend, log out, log in   | same `createdAt`: the server remembers you             |
| 5   | Somebody else logs in on your machine  | two people in the list                                 |
| 6   | Log out, look at `session` in Compass  | your session is gone                                   |

## Your Turn: The Todo App

Give your todo app a database for the login, and every user their own todos: `challenges-backend-oauth-advanced.md`.

## Remember

- `database: mongodbAdapter(db)`: one line, and Better Auth saves users and sessions. No model needed.
- `user` = the person, `session` = who is logged in right now.
- Logout deletes the session in the database.
- Only send what the page needs: `/api/users` sends names and pictures, no emails.
- `MONGODB_URI` with a password is a secret, too.
