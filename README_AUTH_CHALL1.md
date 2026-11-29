Challenges: Backend OAuth Basic
💡 For all challenges: work in a git repository, commit after every challenge and read every diff. If you use Claude Code, keep an eye on your usage. Never give the agent your .env, your GitHub client secret or your BETTER_AUTH_SECRET.

The challenges use your todo app of Recap Project 7. If it does not run, start from the reference implementation:

npx ghcd@latest wd-bootcamp/sd-challenges/tree/main/sessions/recap-project-7/example-implementation
copy
You need your GitHub OAuth App from the demo (callback URL http://localhost:5173/api/auth/callback/github). The same app works for the todo app. You check your work in the page (http://localhost:5173) and with Bruno. Challenges 1 to 3 are required. All other challenges are optional.

Challenge 1: One Address for Page and API (required)
(difficulty: 🔥)

Right now the page on http://localhost:5173 calls the API on http://localhost:3001: another origin. A fetch to another origin sends no cookie unless both sides allow it with extra CORS settings. Make the page call the API through Vite instead, like in the demo. Then page and API are one address and the login cookie is sent by itself:

frontend/vite.config.ts: forward /api to http://localhost:3001 (server.proxy).
frontend/src/api.ts: API_URL becomes "/api".
Check: the todo app works exactly like before. In DevTools, Network, every request goes to localhost:5173/api/....

Challenge 2: Log In with GitHub (required)
(difficulty: 🔥🔥)

Add the login of the demo to the todo app. The page shows “Log in with GitHub”, or your picture, your name and “Log out”.

npm i better-auth in backend/ and in frontend/.
backend/.env: add GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, BETTER_AUTH_SECRET and BETTER_AUTH_URL=http://localhost:5173. Add the same names with placeholders to .env.example.
Read .env first. auth.ts reads the GitHub values the moment it is imported. Move process.loadEnvFile() from src/db.ts into a new file src/env.ts and make import "./env"; the first line of src/index.ts.
backend/src/auth.ts: Better Auth with GitHub, like in the demo.
backend/src/app.ts: app.all("/api/auth/\*splat", toNodeHandler(auth)) before express.json().
frontend/src/auth-client.ts and a small component (e.g. LoginBar.tsx) with useSession(), signIn.social(...) and signOut(). Show it above the heading.
Check: log in, see your name, reload (still logged in), log out.

Challenge 3: Only Logged-In Users May Change Todos (required)
(difficulty: 🔥)

Write backend/src/middleware/auth.ts with requireAuth: ask Better Auth for the session (auth.api.getSession with fromNodeHeaders(request.headers)). No session → 401 { "error": "Not logged in" }. Put it on POST, PUT and DELETE in src/routes/todos.ts. Reading stays public. Add the 401 to docs/api-contract.md.

💡 Type the middleware as RequestHandler<Record<string, string>>, otherwise request.params.id is no longer a string in the routes.

Check in the page:

# Do this You should see

1 Not logged in: add a todo the alert Not logged in, the list stays the same
2 Log in, add a todo the todo appears
3 Tick it, rename it, delete it it works
4 Log out, delete a todo Not logged in
Check in Bruno (no cookie, http://localhost:3001):

Request Expected
GET /api/todos 200, the list
POST /api/todos with { "title": "x" } 401
PUT /api/todos/<an id> with { "title": "x", "done": true } 401
DELETE /api/todos/<an id> 401
GET /api/auth/get-session 200 null
Challenge 4 (optional): A Friendlier Page
(difficulty: 🔥)

Show the form only when somebody is logged in. Without a login the page shows “Log in to add todos.” instead.

Think about it: Is the API safe now because the buttons are gone? Try POST /api/todos in Bruno.

Challenge 5 (optional): Who Am I?
(difficulty: 🔥)

Add GET /api/me to the backend: 401 without a login, otherwise name, email and image of the user. Add it to docs/api-contract.md.

Review the Result (optional)
(difficulty: 🔥🔥)

git check-ignore backend/.env prints backend/.env. .env.example has placeholders only.
No client secret and no BETTER_AUTH_SECRET in code, logs, README or Bruno files. git log -p -S"GITHUB_CLIENT_SECRET=" shows only .env.example.
No own login routes, no passport, no express-session, no jsonwebtoken, no token in localStorage.
The Better Auth line is before express.json().
Write down two findings and fix at least one.
