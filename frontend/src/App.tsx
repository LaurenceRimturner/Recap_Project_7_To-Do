import useSWR from "swr";
import { editTodo, fetchTodos, deleteTodo } from "./api";
import { useEffect, useState } from "react";
import Form from "./components/Form/Form";
import { SquarePen, Trash, Save, X } from "lucide-react";
import type { Filter, Me, User } from "./types";
import { authClient } from "./auth-client";

export default function App() {
  const { data: session, isPending } = authClient.useSession();
  const [me, setMe] = useState<Me | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const {
    data: todos,
    error,
    isLoading,
    mutate: retry,
  } = useSWR(session ? [`todos`, filter] : null, ([, currentFilter]) =>
    fetchTodos(currentFilter)
  );
  const [newTodoTitle, setNewTodoTitle] = useState("");
  const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!session) return;
    fetch("/api/me")
      .then((response) => response.json())
      .then(setMe);
    fetch("/api/users")
      .then((response) => response.json())
      .then(setUsers);
  }, [session?.user.id]);

  function login() {
    authClient.signIn.social({ provider: "github", callbackURL: "/" });
  }
  function logout() {
    authClient.signOut();
    setMe(null);
  }

  async function WhoAmI() {
    const response = await fetch("/api/me");
    setMe(await response.json());
  }

  if (isPending)
    return (
      <main>
        <p className="status-line">&gt; is loading...</p>
      </main>
    );
  if (!session)
    return (
      <main>
        <h1 className="status-line">Log in with GitHub to see your todos.</h1>
        <div className="auth-actions">
          <button className="btn btn-accent" onClick={login}>
            Login
          </button>
          <button className="btn" onClick={WhoAmI}>
            Who am I?
          </button>
        </div>
        {me !== null && (
          <pre className="me-output">{JSON.stringify(me, null, 2)}</pre>
        )}
      </main>
    );
  if (isLoading)
    return (
      <main>
        <p className="status-line">&gt; loading...</p>
      </main>
    );
  if (error)
    return (
      <main>
        <div
          className="alert alert-danger d-flex align-items-center justify-content-between gap-3"
          role="alert"
        >
          failed to load
          <button className="btn btn-sm btn-accent" onClick={() => retry()}>
            Try again
          </button>
        </div>
      </main>
    );
  if (!todos)
    return (
      <main>
        <div
          className="alert alert-danger d-flex align-items-center justify-content-between gap-3"
          role="alert"
        >
          an error has occurred
          <button className="btn btn-sm btn-accent" onClick={() => retry()}>
            Try again
          </button>
        </div>
      </main>
    );

  return (
    <main>
      <div className="profile-card">
        {session.user.image ? (
          <img
            className="profile-avatar"
            src={session.user.image}
            alt={`Avatar von ${session.user.name}`}
          />
        ) : (
          <span
            className="profile-avatar profile-avatar-fallback"
            aria-hidden="true"
          >
            {session.user.name.charAt(0).toUpperCase()}
          </span>
        )}
        <span className="profile-name">{session.user.name}</span>
      </div>
      {/* <ul>
        <p>List of Users</p>
        {users.map((user) => (
          <li key={user.name}>{user.name}</li>
        ))}
      </ul> */}
      <div className="auth-actions">
        <button className="btn btn-sm" onClick={WhoAmI}>
          Ask the backend: who am I?
        </button>
        <button className="btn btn-sm btn-outline-danger" onClick={logout}>
          Log out
        </button>
      </div>
      {me !== null && (
        <pre className="me-output">{JSON.stringify(me, null, 2)}</pre>
      )}
      <h1>
        Todos
        <span className="count">{String(todos.length).padStart(2, "0")}</span>
      </h1>
      <div className="btn-group mb-3" role="group" aria-label="Filter">
        <button
          className={`btn btn-sm ${filter === "all" ? "btn-accent" : "btn-outline-secondary"}`}
          onClick={() => setFilter("all")}
          type="button"
        >
          All
        </button>
        <button
          className={`btn btn-sm ${filter === "open" ? "btn-accent" : "btn-outline-secondary"}`}
          onClick={() => setFilter("open")}
          type="button"
        >
          Open
        </button>
        <button
          className={`btn btn-sm ${filter === "done" ? "btn-accent" : "btn-outline-secondary"}`}
          onClick={() => setFilter("done")}
          type="button"
        >
          Done
        </button>
      </div>
      {errorMessage !== "" && (
        <div className="alert alert-danger" role="alert">
          <p className="status-line">{errorMessage}</p>
        </div>
      )}
      <Form
        newTodoTitle={newTodoTitle}
        setNewTodoTitle={setNewTodoTitle}
        setErrorMessage={setErrorMessage}
      />
      {todos.length === 0 && (
        <p className="status-line">
          {filter === "all"
            ? "Noch keine Todos. Erstelle doch eins ඞ"
            : filter === "open"
              ? "Keine offenen Todos."
              : "Noch nichts erledigt."}
        </p>
      )}
      <ul className="todo-list list-group">
        {todos.map((todo) => (
          <li
            className="todo-item list-group-item d-flex flex-column gap-3"
            key={todo.id}
          >
            {editingTodoId === todo.id && (
              <div className="flex-grow-1">
                <input
                  type="text"
                  className="form-control form-control-sm"
                  maxLength={50}
                  value={editingTitle}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setEditingTodoId(null);
                    }
                  }}
                  onChange={(e) => {
                    setEditingTitle(e.target.value);
                  }}
                />
                {editingTitle.trim() === "" && (
                  <p className="text-danger small mb-0 mt-1">
                    Gültige Aufgabe einfügen.
                  </p>
                )}
              </div>
            )}
            {editingTodoId !== todo.id ? (
              <>
                <label
                  className={`todo-title form-check-label ${
                    todo.done ? "done" : ""
                  }`}
                >
                  <input
                    type="checkbox"
                    className="visually-hidden"
                    onChange={async () => {
                      try {
                        await editTodo(todo.id, todo.title, !todo.done);
                        await retry();
                        setErrorMessage("");
                      } catch {
                        setErrorMessage(
                          "Todo konnte nicht bearbeitet werden. Bitte nochmal versuchen."
                        );
                      }
                    }}
                    checked={todo.done}
                  />
                  {todo.title}
                </label>
                <div className="todo-actions">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    aria-label={`edit todo: ${todo.title}`}
                    onClick={() => {
                      setEditingTodoId(todo.id);
                      setEditingTitle(todo.title);
                      setErrorMessage("");
                    }}
                  >
                    <SquarePen size={16} />
                  </button>
                </div>
              </>
            ) : (
              <div className="todo-actions">
                <button
                  type="button"
                  className="btn btn-sm btn-accent"
                  aria-label={`save todo: ${todo.title}`}
                  onClick={async () => {
                    if (editingTitle.trim() === "") {
                      return;
                    }
                    try {
                      await editTodo(todo.id, editingTitle, todo.done);
                      await retry();
                      setEditingTodoId(null);
                      setErrorMessage("");
                    } catch {
                      setErrorMessage(
                        "Todo konnte nicht gespeichert werden. Bitte nochmal versuchen."
                      );
                    }
                  }}
                >
                  <Save size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  aria-label={`cancel todo changes on ${todo.title}`}
                  onClick={() => {
                    setEditingTodoId(null);
                  }}
                >
                  <X size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-danger"
                  aria-label={`delete todo: ${todo.title}`}
                  onClick={async () => {
                    try {
                      await deleteTodo(todo.id);
                      await retry();
                      setErrorMessage("");
                    } catch {
                      setErrorMessage(
                        "Todo konnte nicht gelöscht werden. Bitte nochmal versuchen."
                      );
                    }
                  }}
                >
                  <Trash size={16} />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
