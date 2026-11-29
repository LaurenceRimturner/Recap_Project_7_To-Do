# Challenges: Backend OAuth Advanced

> 💡 For all challenges: work in a git repository, commit after every challenge and read every diff. If you use Claude Code, keep an eye on your usage. Never give the agent your `.env`, your GitHub client secret, your `BETTER_AUTH_SECRET` or your `MONGODB_URI`.

The challenges use your todo app with login from Backend OAuth Basic. If it does not run, start from the solution:

```bash
npx ghcd@latest wd-bootcamp/sd-challenges/tree/main/sessions/backend-oauth-basic/todo-app-login
```

You check your work in the page (`http://localhost:5173`), in Compass and with Bruno. For challenge 2 you need a second GitHub account, or a neighbor who logs in on your machine. Challenges 1 and 2 are required. All other challenges are optional.

---

## Challenge 1: Better Auth Remembers You (required)

*(difficulty: 🔥)*

Give Better Auth your MongoDB, like in the demo.

- `npm i mongodb` in `backend/`.
- `backend/src/auth.ts`: a `MongoClient` with `MONGODB_URI` and `database: mongodbAdapter(client.db())`.

> 💡 The todos keep using mongoose. Better Auth uses the native `mongodb` driver for its own collections. Both talk to the same database.

**Check:**

| #   | Do this                                    | You should see                                                  |
| --- | ------------------------------------------ | --------------------------------------------------------------- |
| 1   | Log in                                     | the todo app works like before                                  |
| 2   | Compass, refresh                           | new collections: `user`, `account`, `session`, `verification`   |
| 3   | Restart the backend, log out and in again  | in `user` there is still one document for you, not a second one |
| 4   | Log out, look at `session` in Compass      | your session is gone                                            |

---

## Challenge 2: Everybody Gets Their Own Todos (required)

*(difficulty: 🔥🔥🔥)*

Right now everybody sees all todos. Give every todo an owner:

- `requireAuth` puts the id of the user into `response.locals.userId` (`session.user.id`).
- Every todo route needs a login: `todosRouter.use(requireAuth)` instead of the middleware on single routes.
- The schema in `models/Todo.ts` gets `owner: { type: String, required: true }`. `toTodo` does not send it.
- Every route only sees the todos of the logged-in user:
  - `GET`: `find({ owner })`
  - `POST`: create with `owner` from `response.locals.userId`, never from `request.body`
  - `PUT` and `DELETE`: `findOneAndUpdate` / `findOneAndDelete` with `{ _id: id, owner }`. The todo of another user is a 404, as if it did not exist.
- The page only loads the todos when somebody is logged in. Without a login it shows "Log in with GitHub to see your todos."
- Update `docs/api-contract.md`.
- Your old todos have no owner and do not show up anymore: write that in your commit message.

**Check with two users:**

| #   | Do this                                    | You should see                                      |
| --- | ------------------------------------------ | --------------------------------------------------- |
| 1   | Not logged in                              | "Log in with GitHub to see your todos."             |
| 2   | User A logs in, adds "A1" and "A2"         | A sees A1 and A2                                    |
| 3   | A logs out, user B logs in, adds "B1"      | B sees only B1                                      |
| 4   | Compass, collection `todos`                | every new todo has an `owner`, two different ones   |
| 5   | Bruno, without a cookie: `GET /api/todos`  | 401                                                 |

**Think about it:** Why a 404 for the todo of somebody else, and not a 403?

---

## Challenge 3 (optional): Log Out After One Hour

*(difficulty: 🔥)*

A login is valid for 7 days. Make it end after one hour without activity: `session.expiresIn` and `session.updateAge` in `src/auth.ts` (in seconds).

**Check:** log out and in again. In Compass, collection `session`: your new session has an `expiresAt` about one hour from now.

**Think about it:** A user clicks something every ten minutes. When will they be logged out?

---

## Challenge 4 (optional): "Member Since"

*(difficulty: 🔥🔥)*

Add `GET /api/me`: 401 without a login, otherwise `name`, `image` and `createdAt` of the user, loaded from the database (`user` collection of Better Auth). Show "Member since …" next to the name in the page.

---

## Challenge 5 (optional): Break It on Purpose

*(difficulty: 🔥)*

1. Log in. Copy the value of the `better-auth.session_token` cookie from DevTools.
2. In Bruno, `POST http://localhost:3001/api/todos` with `{ "title": "from Bruno" }` and the header `Cookie: better-auth.session_token=<value>`. It works.
3. Log out in the page. Send the request again.

What happens? Look at the `session` collection in Compass before and after. What did the database change compared with Backend OAuth Basic?

> ⚠️ The cookie is a login. Do not paste it anywhere else.

---

## Review the Result (optional)

*(difficulty: 🔥🔥)*

- The `owner` comes only from the session, in every route.
- No response has an `owner`, `_id` or `__v`.
- `MONGODB_URI`, the GitHub secret and `BETTER_AUTH_SECRET` are only in `.env`.

Write down two findings and fix at least one.
