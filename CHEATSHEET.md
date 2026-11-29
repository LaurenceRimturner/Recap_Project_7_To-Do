# Cheatsheet: Todo-App

Kurzfassung von `LERNNOTIZEN.md`, als **Anleitung zum Nachbauen**: Schritt für Schritt, mit dem Code und einer Erklärung zu jeder Zeile, die man nicht sofort versteht. Zwei getrennte Aufgaben:

- **Teil I: Todo-App.** Todos anlegen, lesen, ändern, löschen. Noch kein Login.
- **Teil II: Login anschließen.** GitHub-Login, und jeder sieht nur seine eigenen Todos.

## Inhalt

**Teil I: Todo-App**

1. [Überblick](#1-überblick)
2. [Backend](#2-backend)
3. [Frontend](#3-frontend)

**Teil II: Login anschließen**

4. [Login mit GitHub](#4-login-mit-github)
5. [Todos mit Login verbinden](#5-todos-mit-login-verbinden)
6. [Login auf Render](#6-login-auf-render)

---

# Teil I: Todo-App

## 1. Überblick

```
Browser (React)  ──fetch──►  Express-API  ──►  Mongoose  ──►  MongoDB
```

Du klickst, React schickt eine Anfrage an das Backend, das Backend fragt die Datenbank, die Antwort geht zurück, React zeichnet die Seite neu.

| Teil                  | Wofür                                                                              |
| --------------------- | ---------------------------------------------------------------------------------- |
| **MongoDB**           | Speichert die Todos dauerhaft                                                      |
| **Express (Backend)** | Steht zwischen Browser und Datenbank. Der Browser darf nie direkt an die Datenbank |
| **Mongoose**          | Gibt MongoDB Regeln (Schema) und Werkzeuge (`find`, `create`, ...)                 |
| **React (Frontend)**  | Zeigt die Seite. Du beschreibst, wie sie zum aktuellen Stand aussieht              |
| **SWR**               | Holt die Daten und lädt sie neu, wenn sich etwas ändert                            |
| **`api.ts`**          | Die einzige Datei, die mit dem Backend spricht                                     |
| **`api-contract.md`** | Die Absprache zwischen Frontend und Backend: Pfade, Felder, Codes                  |

### Dateien

| Datei                                   | Aufgabe                                          |
| --------------------------------------- | ------------------------------------------------ |
| `backend/src/index.ts`                  | Datenbank verbinden, Port öffnen                 |
| `backend/src/db.ts`                     | Verbindung zu MongoDB                            |
| `backend/src/app.ts`                    | App bauen: CORS, JSON, Routen, Fehler-Handler    |
| `backend/src/routes/todos.ts`           | Die vier Todo-Routen                             |
| `backend/src/models/Todo.ts`            | Schema, Modell, `toTodo`                         |
| `backend/src/middleware/errors.ts`      | 404- und Fehler-Handler                          |
| `frontend/src/api.ts`                   | **Alle** Aufrufe ans Backend                     |
| `frontend/src/App.tsx`                  | Liste, Edit, Delete, Filter                      |
| `frontend/src/components/Form/Form.tsx` | Neues Todo anlegen                               |

### Regeln

- `fetch` nur in `api.ts`.
- Routen rufen das Modell direkt auf.
- Kein `any`.
- Ändert sich die API, ändert sich der Contract im selben Schritt.
- `backend/.env` nie lesen, loggen oder committen.
- CORS bleibt auf `http://localhost:5173`, nie `*`.

**Warum CORS?** Frontend (`:5173`) und Backend (`:3001`) sind für den Browser zwei fremde Adressen. Er blockt solche Anfragen, wenn das Backend sie nicht erlaubt. `*` würde es jeder Webseite erlauben.

---

## 2. Backend

### Schritt 1: Datenbank verbinden und starten

`backend/src/db.ts`

```ts
import mongoose from "mongoose";

export async function connectToDatabase(): Promise<void> {
  await mongoose.connect(process.env.MONGODB_URI!);
  console.log(`Connected to MongoDB database "${mongoose.connection.name}"`);
}
```

`backend/src/index.ts`

```ts
import "./env";
import { app } from "./app";
import { connectToDatabase } from "./db";

const PORT = Number(process.env.PORT ?? 3001);

await connectToDatabase();

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});
```

**Was passiert hier?**

- `mongoose.connect(...)` baut die Verbindung mit dem Connection-String aus `MONGODB_URI` auf.
- `await connectToDatabase()` steht **vor** `app.listen`: Erst verbinden, dann Anfragen annehmen.
- `PORT ?? 3001` heißt: Nimm den Wert aus der Umgebung, sonst 3001.
- `import "./env"` lädt die `.env`-Datei (siehe Teil II). Es steht **ganz oben**, weil die Variablen vor allem anderen da sein müssen.

### Schritt 2: Die App bauen

`backend/src/app.ts`

```ts
import cors from "cors";
import express from "express";
import { errorHandler, notFound } from "./middleware/errors";
import { todosRouter } from "./routes/todos";

export const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN ?? "http://localhost:5173" }));
app.use(express.json());

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.use("/api/todos", todosRouter);

// Immer zuletzt: erst der 404-Handler, dann der Fehler-Handler.
app.use(notFound);
app.use(errorHandler);
```

**Was passiert hier?**

- `cors(...)` erlaubt dem Browser Anfragen von `http://localhost:5173`. Nie `*`.
- `express.json()` liest den Body einer Anfrage und macht daraus ein Objekt (`request.body`). Ohne diese Zeile ist `request.body` leer.
- `app.use("/api/todos", todosRouter)` hängt die Todo-Routen unter diesen Pfad.
- Express arbeitet **von oben nach unten**. Darum stehen `notFound` und `errorHandler` ganz unten: Sie greifen nur, wenn nichts davor gepasst hat.

### Schritt 3: Fehler an einer Stelle abfangen

`backend/src/middleware/errors.ts`

```ts
export const notFound: RequestHandler = (_request, response) => {
  response.status(404).json({ error: "Not found" });
};

export const errorHandler: ErrorRequestHandler = (err, _request, response, _next) => {
  if (err instanceof SyntaxError && "status" in err && err.status === 400) {
    response.status(400).json({ error: "Invalid JSON body" });
    return;
  }
  if (err instanceof MongooseError.ValidationError) {
    response
      .status(400)
      .json({ error: "A todo needs a title, and done must be true or false" });
    return;
  }
  if (err instanceof MongooseError.CastError) {
    response.status(404).json({ error: "Todo not found" });
    return;
  }
  console.error(err);
  response.status(500).json({ error: "Internal server error" });
};
```

**Was passiert hier?**

- Jeder Fehler aus einer Route landet hier. Du musst ihn nicht in jeder Route einzeln behandeln.
- `ValidationError`: Die Daten brechen die Schema-Regeln (zum Beispiel kein Titel). Antwort 400.
- `CastError`: Mongoose kann eine `id` wie `abc` nicht in eine echte Id umwandeln. Für den User heißt das "gibt es nicht": 404.
- Alles andere ist ein unerwarteter Fehler: Die Details kommen ins Server-Log, der Client bekommt nur `Internal server error`.
- Express erkennt einen Fehler-Handler an den **vier Parametern**.

### Schritt 4: Schema, Modell, `toTodo`

`backend/src/models/Todo.ts`

```ts
import { model, Schema } from "mongoose";
import type { HydratedDocument } from "mongoose";
import type { NewTodo, Todo } from "../types";

export const todoSchema = new Schema<NewTodo>({
  title: { type: String, required: true, trim: true },
  done: { type: Boolean, default: false },
});

export const todoModel = model("todos", todoSchema);

export const toTodo = (todo: HydratedDocument<NewTodo>): Todo => {
  return {
    id: todo._id.toString(),
    title: todo.title,
    done: todo.done,
  };
};
```

`backend/src/types.ts`

```ts
export type Todo = { id: string; title: string; done: boolean };
export type NewTodo = { title: string; done: boolean };
```

**Was passiert hier?**

- **Schema** = die Regeln. MongoDB selbst prüft nichts, auch ein Todo ohne Titel würde gespeichert.
- `required: true` heißt Pflicht. `trim: true` schneidet Leerzeichen am Anfang und Ende ab, ein Titel nur aus Leerzeichen zählt dann als leer.
- `default: false`: Ein neues Todo ist nie erledigt.
- **Modell** = das Werkzeug. `model("todos", todoSchema)` macht daraus `find`, `create`, `findByIdAndUpdate`, ... für die Collection `todos`.
- **`toTodo`** übersetzt nach außen: `_id` wird `id` (als Text), `__v` fällt weg. So sieht es der Contract vor.
- TypeScript prüft nur beim Schreiben. Was zur Laufzeit von außen ankommt, prüft nur das Schema.

### Schritt 5: Die Routen

`backend/src/routes/todos.ts`

```ts
import { Router } from "express";
import { todoModel, toTodo } from "../models/Todo";
import { NewTodo } from "../types";

export const todosRouter = Router();

// READ, mit optionalem Filter ?done=true|false
todosRouter.get("/", async (request, response) => {
  const done = request.query.done;
  const filter: { done?: boolean } = {};
  if (done === "true") {
    filter.done = true;
  }
  if (done === "false") {
    filter.done = false;
  }
  const todos = await todoModel.find(filter);
  response.json(todos.map(toTodo));
});

// CREATE
todosRouter.post("/", async (request, response) => {
  const newTodo = await todoModel.create(request.body);
  response.status(201).json(toTodo(newTodo));
});

// UPDATE
todosRouter.put("/:id", async (request, response) => {
  const editTodo = await todoModel.findByIdAndUpdate(
    request.params.id,
    request.body as NewTodo,
    { returnDocument: "after", runValidators: true }
  );
  if (!editTodo) {
    return response.status(404).json({ error: "Todo not found" });
  }
  response.status(200).json(toTodo(editTodo));
});

// DELETE
todosRouter.delete("/:id", async (request, response) => {
  const deleteTodo = await todoModel.findByIdAndDelete(request.params.id);
  if (!deleteTodo) {
    return response.status(404).json({ error: "Todo not found" });
  }
  response.status(204).send();
});
```

**Die API dazu:**

| Methode | Pfad                               | Erfolg        | Fehler |
| ------- | ---------------------------------- | ------------- | ------ |
| GET     | `/api/todos` (`?done=true\|false`) | 200 Liste     | –      |
| POST    | `/api/todos`                       | 201 Todo      | 400    |
| PUT     | `/api/todos/:id`                   | 200 Todo      | 404    |
| DELETE  | `/api/todos/:id`                   | 204 ohne Body | 404    |

201 = neu angelegt, 204 = geklappt, nichts zurückzugeben, 400 = Eingabe ungültig, 404 = gibt es nicht. Fehler sehen immer so aus: `{ "error": "..." }`.

**Was passiert hier?**

- Jede Route hat dasselbe Muster: Anfrage lesen, Modell fragen, mit dem richtigen Code antworten.
- `await` vor jeder Datenbank-Abfrage, sonst bekommst du ein Versprechen (Promise) statt der Daten.
- `todos.map(toTodo)` bringt jedes Dokument in die Form für das Frontend.
- `create` wendet die Schema-Regeln an. Ein leerer Titel löst einen `ValidationError` aus, daraus macht `errors.ts` ein 400.
- `request.params.id` ist die `id` aus der URL (`/:id`), `request.body` sind die Daten vom Client.
- `returnDocument: "after"` liefert das **neue** Todo zurück, sonst käme das alte.
- `runValidators: true`: Ohne diese Option gelten die Schema-Regeln beim Ändern nicht, man könnte einen leeren Titel speichern.
- `findBy…` gibt `null` zurück, wenn es die Id nicht gibt. Das ist der 404-Fall. Das `return` beendet die Funktion, sonst liefe der Code danach mit `null` weiter.
- Bei 204 gibt es keinen Body: `.send()` und nicht `.json()`.
- Kein `try/catch` nötig: Express 5 fängt Fehler aus `async`-Routen selbst und gibt sie an `errorHandler` weiter.

**Der Filter:** `/api/todos?done=true`. Hinter dem `?` steht der **Query-String**. In einer URL ist alles Text, also ist `request.query.done` der String `"true"` und kein Boolean. Mongo braucht aber einen echten Boolean, darum wird verglichen und `filter.done = true` gesetzt. Ein leerer Filter (`{}`) liefert alle Todos. Den Typ schreibt man hinter den Namen: `const filter: { done?: boolean } = {}`.

---

## 3. Frontend

### Schritt 1: api.ts, alle Aufrufe ans Backend

`frontend/src/api.ts`

```ts
export const API_URL: string =
  import.meta.env.VITE_API_URL ?? "http://localhost:3001/api";

export const fetchTodos = async (filter: Filter): Promise<Todo[]> => {
  let query = "";
  if (filter === "open") {
    query = "?done=false";
  }
  if (filter === "done") {
    query = "?done=true";
  }
  const response = await fetch(API_URL + "/todos" + `${query}`);
  if (!response.ok) {
    throw new Error("Todos konnten nicht geladen werden");
  }
  return response.json();
};

export const createTodo = async (title: string): Promise<Todo> => {
  const response = await fetch(API_URL + "/todos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  });
  if (!response.ok) {
    throw new Error("Todo konnte nicht erstellt werden");
  }
  return response.json();
};

export const editTodo = async (
  id: string,
  title: string,
  done: boolean
): Promise<Todo> => {
  const response = await fetch(`${API_URL}/todos/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, done }),
  });
  if (!response.ok) {
    throw new Error("Todo konnte nicht bearbeitet werden");
  }
  return response.json();
};

export const deleteTodo = async (id: string) => {
  const response = await fetch(`${API_URL}/todos/${id}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error("Todo nicht gefunden");
  }
};
```

**Was passiert hier?**

- `fetch` schickt die Anfrage. Es dauert, darum `async` und `await`: "Warte hier, bis die Antwort da ist."
- `fetch` wirft bei 404 oder 500 **nicht**, nur bei Netzwerkfehlern. Erst `if (!response.ok) throw` macht daraus einen Fehler, den die Komponente abfangen kann.
- `headers: { "Content-Type": "application/json" }` sagt dem Backend, wie der Body gemeint ist. Ohne diese Zeile bleibt `request.body` leer.
- `JSON.stringify(...)` macht aus dem Objekt Text, denn ein Body ist immer Text.
- PUT ersetzt das ganze Todo: Schick immer `title` **und** `done`.
- `${API_URL}/todos/${id}`: `${...}` funktioniert nur in Backticks.
- Bei DELETE gibt es keinen Body (204), also auch kein `response.json()`.

### Schritt 2: Das Muster für jede Änderung

```tsx
await editTodo(todo.id, todo.title, !todo.done); // 1. speichern
await retry(); // 2. Liste neu laden
setErrorMessage(""); // 3. erst danach aufräumen
```

Schlägt Schritt 1 fehl, springt das Programm ins `catch`, Schritt 3 wird nie erreicht, und der getippte Text bleibt stehen. Ohne `await` läuft `retry()` zu früh, und die Liste lädt mit dem alten Stand.

### Schritt 3: SWR lädt die Liste

Die Daten liegen im Backend, das Frontend zeigt nur eine Kopie. Ändert sich etwas, ist die Kopie veraltet. SWR holt sie neu und liefert dir `data`, `error` und `isLoading`.

`frontend/src/App.tsx`

```tsx
const [filter, setFilter] = useState<Filter>("all");
const {
  data: todos,
  error,
  isLoading,
  mutate: retry,
} = useSWR([`todos`, filter], ([, currentFilter]) => fetchTodos(currentFilter));
```

**Was passiert hier?**

- **Der Schlüssel** `[`todos`, filter]` ist der Name der Kopie. Jeder Filter hat seine eigene Kopie und seine eigene Anfrage.
- **Der Fetcher** `([, currentFilter]) => ...` holt die Daten. Bei einem Array als Schlüssel bekommt er das **ganze Array**. Das Komma überspringt `"todos"`.
- `mutate: retry` lädt diese Liste neu. Das `: retry` benennt es um, damit es das globale `mutate` aus dem Import nicht verdeckt.
- `filter` steht **vor** `useSWR`, sonst ist er dort noch nicht definiert.
- Gefiltert wird im Backend, im Netzwerk-Tab siehst du `?done=false`.
- `mutate("todos")` trifft nach dieser Änderung nichts mehr, weil der Schlüssel jetzt ein Array ist. In `App.tsx` nimmst du `retry()`, in `Form.tsx` eine Matcher-Funktion (siehe unten).

### Schritt 4: Die Seite je nach Zustand

```tsx
if (isLoading) return <main><p className="status-line">&gt; loading...</p></main>;

if (error)
  return (
    <main>
      <div className="alert alert-danger" role="alert">
        failed to load
        <button className="btn btn-sm btn-accent" onClick={() => retry()}>
          Try again
        </button>
      </div>
    </main>
  );

if (!todos) return /* "an error has occurred" mit Try again */;
```

**Was passiert hier?** Es gibt immer einen von vier Zuständen: **Laden**, **Fehler**, **leer** oder **Daten**. Ein Ladefehler ersetzt die ganze Seite, denn es gibt nichts anzuzeigen. `retry()` lädt noch einmal.

Die leere Liste bekommt einen Text je nach Filter:

```tsx
{todos.length === 0 && (
  <p className="status-line">
    {filter === "all"
      ? "Noch keine Todos. Erstelle doch eins ඞ"
      : filter === "open"
        ? "Keine offenen Todos."
        : "Noch nichts erledigt."}
  </p>
)}
```

`BEDINGUNG ? A : B` heißt: Wenn die Bedingung stimmt, nimm A, sonst B. Hier zweimal hintereinander.

### Schritt 5: Neues Todo anlegen (Form)

`frontend/src/components/Form/Form.tsx`

```tsx
export default function Form({ newTodoTitle, setNewTodoTitle, setErrorMessage }: FormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      await createTodo(newTodoTitle);
      await mutate((key) => Array.isArray(key) && key[0] === "todos");
      setNewTodoTitle("");
      setErrorMessage("");
    } catch {
      setErrorMessage("Todo konnte nicht hinzugefügt werden. Bitte nochmal versuchen.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="input-group mb-4" onSubmit={handleSubmit}>
      <input
        type="text"
        maxLength={50}
        onChange={(e) => setNewTodoTitle(e.target.value)}
        value={newTodoTitle}
      />
      <button
        disabled={newTodoTitle.trim() === "" || isSubmitting === true}
        type="submit"
      >
        <Plus size={18} />
      </button>
    </form>
  );
}
```

**Was passiert hier?**

- **Kontrolliertes Eingabefeld:** `value` zeigt den State, `onChange` schreibt jede Eingabe zurück (`e.target.value` ist der neue Text). So kann der Code das Feld jederzeit lesen, prüfen oder leeren.
- `<form onSubmit>` statt `onClick` am Button: Das funktioniert auch mit der Enter-Taste.
- `e.preventDefault()`: Ein Browser lädt ein Formular standardmäßig neu. Das würde den ganzen State zerstören.
- `trim() === ""` im `disabled`: Sonst ginge `"   "` durch.
- `try`: Versuche das. Bei einem Fehler springt das Programm sofort ins `catch`, alles dahinter im `try` wird übersprungen. Darum bleibt der Text im Feld stehen.
- `finally` läuft immer, bei Erfolg und Fehler. Dort wird der Button wieder frei. Stünde `setIsSubmitting(false)` nur im `try`, bliebe er nach einem Fehler für immer gesperrt.
- `isSubmitting` sperrt den Button während der Anfrage: kein doppeltes Todo bei Doppelklick.
- `mutate((key) => ...)` mit einer Funktion lädt **alle** Todo-Listen neu. `Form` weiß nicht, welcher Filter gerade aktiv ist.
- `setErrorMessage("")` im Erfolgsfall, sonst bliebe eine alte Meldung stehen.

### Schritt 6: Checkbox, Edit, Save, Cancel, Delete

`frontend/src/App.tsx`

```tsx
const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
const [editingTitle, setEditingTitle] = useState<string>("");
const [errorMessage, setErrorMessage] = useState("");

// Checkbox
<input
  type="checkbox"
  onChange={async () => {
    try {
      await editTodo(todo.id, todo.title, !todo.done);
      await retry();
      setErrorMessage("");
    } catch {
      setErrorMessage("Todo konnte nicht bearbeitet werden. Bitte nochmal versuchen.");
    }
  }}
  checked={todo.done}
/>

// Edit
onClick={() => {
  setEditingTodoId(todo.id);
  setEditingTitle(todo.title);
  setErrorMessage("");
}}

// Save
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
    setErrorMessage("Todo konnte nicht gespeichert werden. Bitte nochmal versuchen.");
  }
}}

// Cancel
onClick={() => {
  setEditingTodoId(null);
}}

// Delete
onClick={async () => {
  try {
    await deleteTodo(todo.id);
    await retry();
    setErrorMessage("");
  } catch {
    setErrorMessage("Todo konnte nicht gelöscht werden. Bitte nochmal versuchen.");
  }
}}
```

**Was passiert hier?**

- **Edit-Modus:** `editingTodoId` ist die `id` des Todos, das gerade bearbeitet wird, oder `null`. Mit einem Boolean würden **alle** Todos gleichzeitig umschalten. `editingTodoId === todo.id` fragt pro Todo: "Bin ich das?"
- `editingTitle` ist der Text im Edit-Feld und getrennt von `newTodoTitle` (das gehört zum Formular für neue Todos).
- **Edit:** merkt sich die `id` und füllt das Feld mit dem alten Titel.
- **Save:** Ist der Titel leer, bricht es mit `return` ab. Gesendet wird `editingTitle` (der getippte Text), nicht `todo.title` (der alte). `todo.done` bleibt, weil PUT beide Felder braucht. `setEditingTodoId(null)` steht hinter dem `await`: Bei einem Fehler bleibt der Edit-Modus offen.
- **Cancel:** beendet nur den Modus, kein Netzwerkaufruf.
- **Aktionsfehler** (Speichern, Löschen, ...): Die Meldung ist ein State im Haupt-`return`, die Liste bleibt sichtbar. Ein **Ladefehler** dagegen ersetzt die Seite.
- `onClick={() => setX(id)}`: `onClick` braucht eine **Funktion**. `onClick={setX(id)}` läuft sofort beim Zeichnen und löst eine Endlosschleife aus.
- `key={todo.id}` an jedem Listenelement, damit React die Einträge unterscheiden kann.
- Icon-Buttons brauchen ein `aria-label` am **Button**, damit Screenreader ihn vorlesen können.
- Hooks wie `useState` stehen immer **vor** den frühen `return`s.

---

# Teil II: Login anschließen

Die Todo-App aus Teil I hat keinen Login: Jeder sieht alle Todos. Jetzt kommt der GitHub-Login dazu.

## 4. Login mit GitHub

### Was ist OAuth?

Du willst nicht selbst Passwörter speichern. Stattdessen sagt **GitHub** deiner App: "Ja, das ist wirklich dieser User." Dein Server sieht das Passwort nie. So ähnlich wie ein Ausweis: Du zeigst nicht dein ganzes Leben, nur die Bestätigung einer Stelle, der man vertraut.

| Begriff               | Einfach gesagt                                                                   |
| --------------------- | -------------------------------------------------------------------------------- |
| **OAuth**             | Der Ablauf, bei dem GitHub für deine App die Identität bestätigt                 |
| **Authentifizierung** | **Wer** bist du? (Login)                                                         |
| **Autorisierung**     | **Was** darfst du? (nur deine eigenen Todos)                                     |
| **Session**           | Das Backend merkt sich: "Diese Anfragen gehören zu User X"                       |
| **Cookie**            | Ein kleiner Text im Browser. Er geht bei jeder Anfrage mit und trägt die Session |
| **Better Auth**       | Die Bibliothek, die den Ablauf für dich übernimmt                                |

### Der Ablauf in 7 Schritten

1. Der User klickt **Login**. Der Browser geht zu GitHub.
2. Der User meldet sich **bei GitHub** an und erlaubt den Zugriff.
3. GitHub schickt den Browser zurück an deine App, mit einem einmaligen **Code**.
4. Dein **Backend** tauscht den Code gegen ein Token. Dafür nutzt es das **Client Secret**.
5. Das Backend holt das Profil von GitHub (Name, Bild) und legt eine **Session** an.
6. Der Browser bekommt ein **Cookie** und landet wieder auf der App.
7. Ab jetzt geht das Cookie bei jeder Anfrage mit. Das Backend weiß, wer anfragt.

**Warum ein Code und kein Token?** Der Code läuft durch die Adressleiste und ist ohne das Secret nutzlos. Das Token bekommt nur das Backend, direkt von GitHub.

### Schritt 1: GitHub OAuth App anlegen

GitHub, dann **Settings → Developer settings → OAuth Apps → New OAuth App**:

| Feld                       | Wert                                             |
| -------------------------- | ------------------------------------------------ |
| Homepage URL               | `http://localhost:5173`                          |
| Authorization callback URL | `http://localhost:5173/api/auth/callback/github` |

Dann **Generate a new client secret** und das Secret sofort kopieren (GitHub zeigt es nur einmal). Die **Client ID** und das **Secret** brauchst du gleich für die `.env`.

Die Callback-URL muss bei GitHub **genau** so stimmen, sonst bricht der Login ab. Sie zeigt auf Port 5173, weil der Browser immer über die Frontend-Adresse geht (der Proxy leitet weiter, siehe Schritt 6).

### Schritt 2: Pakete installieren

```bash
cd backend
npm i better-auth
```

`better-auth` ist die Login-Bibliothek. Der native MongoDB-Treiber (`mongodb`), den Better Auth für seine eigenen Daten braucht, ist **schon da**: Mongoose bringt ihn mit. Du musst ihn nicht extra installieren.

### Schritt 3: Die Secrets in `backend/.env`

```bash
MONGODB_URI=<dein Connection-String>
PORT=3001
BETTER_AUTH_SECRET=<langer Zufallswert>
BETTER_AUTH_URL=http://localhost:5173
GITHUB_CLIENT_ID=<Client ID von GitHub>
GITHUB_CLIENT_SECRET=<Client Secret von GitHub>
```

Einen Zufallswert für `BETTER_AUTH_SECRET` erzeugst du so:

```bash
node -p "require('crypto').randomBytes(32).toString('hex')"
```

| Variable                                   | Wofür                                                        |
| ------------------------------------------ | ------------------------------------------------------------ |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Zeigen GitHub, dass das deine App ist                        |
| `BETTER_AUTH_SECRET`                       | Schützt das **eigene** Cookie. Hat mit GitHub nichts zu tun  |
| `BETTER_AUTH_URL`                          | Adresse, unter der der Login erreichbar ist (kein Geheimnis) |
| `MONGODB_URI`                              | Zugang zur Datenbank                                         |

Alle Secrets nur in `backend/.env`. Nie in Code, Chat, Prompt oder Commit. `.env` steht in `.gitignore`.

### Schritt 4: `.env` laden

`backend/src/env.ts`

```ts
try {
  process.loadEnvFile();
} catch {
  // Keine .env-Datei: egal, die Variablen können aus der Umgebung kommen.
}
```

`backend/src/index.ts` beginnt mit:

```ts
import "./env";
import { app } from "./app";
```

**Was passiert hier?**

- `process.loadEnvFile()` liest die `.env`-Datei in `process.env`. Eine Variable, die schon gesetzt ist (Terminal, Render), gewinnt.
- Das `try/catch` fängt den Fall ab, dass es keine `.env` gibt, zum Beispiel auf Render. Dort setzt man die Variablen in den Einstellungen.
- `import "./env"` muss der **erste** Import sein. `auth.ts` liest `process.env` schon beim Import. ES-Module laufen in der Reihenfolge der Imports. Käme `env` später, wären die Werte noch `undefined` ("OAuth provider requires clientId").

### Schritt 5: `auth.ts`, der ganze Login

`backend/src/auth.ts`

```ts
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { MongoClient } from "mongodb";

const client = new MongoClient(process.env.MONGODB_URI as string);
export const db = client.db();

export const auth = betterAuth({
  database: mongodbAdapter(db),
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  socialProviders: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID as string,
      clientSecret: process.env.GITHUB_CLIENT_SECRET as string,
    },
  },
});
```

**Zeile für Zeile:**

- `new MongoClient(...)`: Das ist der **native MongoDB-Treiber** (nicht Mongoose). Er verbindet sich mit derselben Datenbank wie deine Todos.
- `client.db()`: Nimmt die Datenbank, die im Connection-String steht. Wird mit `export` herausgegeben, damit andere Dateien sie nutzen können (zum Beispiel `/api/me`).
- `database: mongodbAdapter(db)`: Das ist der **Adapter**. Er ist die Brücke zwischen Better Auth und MongoDB. Better Auth weiß nicht von selbst, wo es speichern soll. Mit dem Adapter legt es seine Daten in **deiner** Datenbank ab.
- `baseURL`: Die Adresse, aus der Better Auth die Rücksprung-Adressen baut.
- `secret`: Damit signiert Better Auth das Cookie. Ohne eigenen Wert startet es nicht.
- `socialProviders.github`: Client ID und Secret deiner GitHub-App. `as string` beruhigt nur TypeScript. Fehlt die Variable, ist sie zur Laufzeit trotzdem leer.

**Was legt der Adapter in MongoDB an?** Vier neue Collections (siehst du in Compass):

| Collection     | Inhalt                                           |
| -------------- | ------------------------------------------------ |
| `user`         | Ein Dokument pro User (Name, E-Mail, Bild)       |
| `account`      | Die Verbindung zu GitHub                         |
| `session`      | Eine Zeile pro Login. Beim Ausloggen verschwindet sie |
| `verification` | Hilfsdaten für den Ablauf                        |

**Was wäre ohne Adapter?** Better Auth steckt den Login dann nur in ein verschlüsseltes Cookie. Das geht, aber der Server kennt keine User, und nach einem Neustart gibt es keine Liste davon. Mit dem Adapter bleibt ein User genau **ein** Dokument, auch nach einem Neustart.

**Mongoose und `mongodb` nebeneinander:** Die Todos laufen weiter über Mongoose. Better Auth nutzt den nativen Treiber. Beide sprechen mit derselben Datenbank, aber mit eigenen Collections.

### Schritt 6: Better Auth in Express einhängen

`backend/src/app.ts`

```ts
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { auth, db } from "./auth";

app.use(cors({ origin: process.env.CORS_ORIGIN ?? "http://localhost:5173" }));

app.all("/api/auth/*splat", toNodeHandler(auth));
app.use(express.json());
```

**Was passiert hier?**

- `app.all("/api/auth/*splat", toNodeHandler(auth))`: Alles unter `/api/auth/...` (Login, Rücksprung von GitHub, Session abfragen, Logout) übernimmt Better Auth. Du schreibst dafür keine eigenen Routen.
- Diese Zeile steht **vor** `express.json()`: Better Auth liest den Body selbst. Hätte `express.json()` ihn schon gelesen, fehlte er.

Zum Testen gibt es "Wer bin ich?":

```ts
app.get("/api/me", async (request, response) => {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
  });
  if (!session) {
    response.status(401).json({ error: "Not logged in" });
    return;
  }
  const user = await db.collection("user").findOne({ email: session.user.email });
  if (!user) {
    response.status(404).json({ error: "User not found" });
    return;
  }
  response.json({
    name: user.name,
    email: user.email,
    image: user.image,
    createdAt: user.createdAt,
  });
});
```

**Was passiert hier?**

- `auth.api.getSession({ headers })` fragt Better Auth: "Gehört diese Anfrage zu einem eingeloggten User?" Das Cookie steckt in den Headern, darum `fromNodeHeaders(request.headers)`.
- Ohne Session antwortet die Route mit **401** (nicht eingeloggt).
- `db.collection("user").findOne(...)` liest den User direkt aus der Better-Auth-Collection. Hier sieht man, wozu `export const db` gut ist.

### Schritt 7: `requireAuth`, der Türsteher für die Todo-Routen

`backend/src/middleware/auth.ts`

```ts
import type { RequestHandler } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../auth";

export const requireAuth: RequestHandler = async (request, response, next) => {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
  });
  if (!session) {
    response.status(401).json({ error: "Not logged in" });
    return;
  }
  response.locals.userId = session.user.id;
  next();
};
```

**Was passiert hier?**

- Eine **Middleware** läuft **vor** der Route. Sie kann die Anfrage stoppen oder weiterreichen.
- Ohne Session: Antwort 401 und `return`. Die Route wird gar nicht erst erreicht.
- Mit Session: `response.locals.userId = session.user.id`. `locals` ist ein Zettel, den eine Middleware für die nächsten Handler beschreibt. Die Route liest ihn dort.
- `next()` lässt die Anfrage zur nächsten Station. Ohne `next()` hängt die Anfrage fest.

### Schritt 8: Frontend, Proxy und Auth-Client

`frontend/vite.config.ts`

```ts
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": "http://localhost:3001",
    },
  },
});
```

`frontend/src/auth-client.ts`

```ts
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();
```

**Was passiert hier?**

- Der **Proxy** leitet jeden Aufruf, der mit `/api` beginnt, von Vite (5173) ans Backend (3001) weiter. Für den Browser gibt es nur **eine** Adresse. Dadurch geht das Cookie mit, und es braucht kein CORS.
- `createAuthClient()` ohne Adresse ruft `/api/auth/...` auf der Frontend-Adresse auf. Der Proxy leitet es ans Backend.
- Ohne Proxy antwortet Vite für `/api/...` mit der `index.html` (Status 200). Dann ist `session` nie `null` und der Login-Screen erscheint nie.
- Der Proxy greift nur bei Pfaden mit `/api`. `fetch("/todos")` bliebe bei Vite hängen.

### Schritt 9: Login-Screen in `App.tsx`

`frontend/src/App.tsx`

```tsx
import { authClient } from "./auth-client";

export default function App() {
  const { data: session, isPending } = authClient.useSession();

  function login() {
    authClient.signIn.social({ provider: "github", callbackURL: "/" });
  }
  function logout() {
    authClient.signOut();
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
        </div>
      </main>
    );

  // ... ab hier die Todo-Seite, eingeloggt
}
```

**Was passiert hier?**

- `useSession()` liefert `data: session`. Ist niemand eingeloggt, ist `session` `null`. `isPending` heißt: Die Antwort ist noch unterwegs.
- **Erst `isPending` prüfen**, sonst blitzt kurz der Login-Screen auf, obwohl man eingeloggt ist.
- `signIn.social({ provider: "github", callbackURL: "/" })` schickt den Browser zu GitHub und danach zurück auf `/`.
- `signOut()` beendet die Session. Das Cookie wird gelöscht.
- Mehrere frühe `return`s: ein Bildschirm pro Zustand (Laden, ausgeloggt, eingeloggt).
- Der Hinweis "Log in with GitHub to see your todos." steht nur im Login-Screen.

### Schritt 10: Prüfen

1. Backend und Frontend starten (`npm run dev` in beiden Ordnern), `http://localhost:5173` öffnen: Hinweis und Login-Button.
2. Netzwerk-Tab: `get-session` geht an `localhost:5173` und liefert `null` oder ein Objekt, **kein HTML**.
3. Login klicken, bei GitHub erlauben: Du landest wieder auf der App.
4. In Compass: neue Collections `user`, `account`, `session`, `verification`.
5. Backend neu starten, aus- und einloggen: In `user` bleibt **ein** Dokument für dich.
6. Ausloggen: Deine Zeile in `session` verschwindet.

---

## 5. Todos mit Login verbinden

Der Login allein ändert nichts: Jeder sieht noch alle Todos. Darum bekommt **jedes Todo einen Besitzer** (`owner`). Das ist die User-Id. Die Änderungen, Datei für Datei:

### Schema und Typ

`backend/src/models/Todo.ts`

```ts
export const todoSchema = new Schema<NewTodo>({
  title: { type: String, required: true, trim: true },
  done: { type: Boolean, default: false },
  owner: { type: String, required: true },
});
```

`backend/src/types.ts`: `NewTodo` bekommt `owner: string`.

`toTodo` bleibt unverändert und schickt `owner` **nicht** mit.

### Alle Routen

`backend/src/routes/todos.ts`

```ts
import { requireAuth } from "../middleware/auth";

todosRouter.use(requireAuth);

todosRouter.get("/", async (request, response) => {
  const owner = response.locals.userId as string;
  const done = request.query.done;
  const filter: { done?: boolean; owner: string } = { owner };
  if (done === "true") {
    filter.done = true;
  }
  if (done === "false") {
    filter.done = false;
  }
  const todos = await todoModel.find(filter);
  response.json(todos.map(toTodo));
});

todosRouter.post("/", async (request, response) => {
  const owner = response.locals.userId as string;

  const newTodo = await todoModel.create({ ...request.body, owner });
  response.status(201).json(toTodo(newTodo));
});

todosRouter.put("/:id", async (request, response) => {
  const owner = response.locals.userId as string;
  const { title, done } = request.body;
  const editTodo = await todoModel.findOneAndUpdate(
    { _id: request.params.id, owner },
    { title, done },
    { returnDocument: "after", runValidators: true }
  );
  if (!editTodo) {
    return response.status(404).json({ error: "Todo not found" });
  }
  response.status(200).json(toTodo(editTodo));
});

todosRouter.delete("/:id", async (request, response) => {
  const owner = response.locals.userId as string;

  const deleteTodo = await todoModel.findOneAndDelete({
    _id: request.params.id,
    owner,
  });
  if (!deleteTodo) {
    return response.status(404).json({ error: "Todo not found" });
  }
  response.status(204).send();
});
```

**Was passiert hier?**

- `todosRouter.use(requireAuth)` steht **vor** allen Routen. Express arbeitet von oben nach unten: Nur was darunter steht, ist geschützt.
- `response.locals.userId as string`: Die Id, die der Türsteher abgelegt hat. `as string` sagt TypeScript, dass es ein Text ist.
- **GET:** Der Filter startet mit `{ owner }`. Der `done`-Filter kommt dazu. So sieht jeder nur seine Todos.
- **POST:** `owner` steht **hinter** `...request.body`. Steht im Body ein falsches `owner`, wird es überschrieben. Die Id darf nur aus der Session kommen, den Body kann jeder fälschen.
- **PUT:** Nur `title` und `done` aus dem Body herausnehmen. Würde man den ganzen Body übergeben, könnte ein User `owner` ändern und sein Todo einem anderen schenken.
- `findOneAndUpdate(filter, änderung, optionen)` hat drei Argumente. Der Filter `{ _id, owner }` findet nur ein Todo, das **diesem User** gehört.
- **DELETE:** `findOneAndDelete` hat nur den Filter.
- Gehört das Todo jemand anderem, findet Mongo nichts (`null`). Das vorhandene `if (!editTodo)` liefert dann 404.
- **Warum 404 und nicht 403?** 403 würde sagen: "Das gibt es, aber es gehört dir nicht." Damit könnte jemand Ids ausprobieren und erfahren, welche existieren. 404 sieht aus wie "gibt es nicht".
- Alte Todos ohne `owner` passen auf keinen Filter und erscheinen nirgends mehr.

### Frontend

`frontend/src/api.ts`

```ts
export const API_URL: string = import.meta.env.VITE_API_URL ?? "/api";
```

`frontend/src/App.tsx`

```tsx
const {
  data: todos,
  error,
  isLoading,
  mutate: retry,
} = useSWR(
  session ? [`todos`, filter] : null,
  ([, currentFilter]) => fetchTodos(currentFilter)
);
```

**Was passiert hier?**

- **`API_URL` auf `/api`:** Die Todos gehen jetzt auch über den Proxy. Bei einer fremden Adresse (`localhost:3001`) schickt der Browser das Cookie **nicht** mit, das Backend antwortet 401 und die Seite zeigt "failed to load".
- **`VITE_API_URL` in `frontend/.env`** überschreibt diesen Standard. Steht dort noch `http://localhost:3001/api`, gilt die alte Adresse. Vite liest die Datei nur beim Start: Danach das Frontend neu starten.
- **SWR-Schlüssel `null`:** Ohne Login (`session` ist `null`) lädt SWR gar nichts. So gibt es keinen 401-Fehler im Hintergrund.

### Contract

`docs/api-contract.md` bekommt drei Punkte:

```md
- All `/api/todos` routes need a login (the Better Auth session cookie). Without a login the answer is 401 `{ "error": "Not logged in" }`.
- Every todo has an owner, the logged-in user. A user only sees and changes their own todos. The owner comes from the session, never from the body, and it is not part of the response.
- The todo of another user answers 404 `{ "error": "Todo not found" }`, the same as an unknown id, so nobody can find out which ids exist.
```

### Prüfen mit zwei Usern

1. Nicht eingeloggt: "Log in with GitHub to see your todos."
2. User A loggt sich ein und legt "A1" und "A2" an.
3. A loggt sich aus, User B loggt sich ein und legt "B1" an. B sieht nur "B1".
4. In Compass hat jedes neue Todo in `todos` ein `owner`, bei A und B verschieden.
5. In Bruno ohne Cookie: `GET /api/todos` gibt 401.

---

## 6. Login auf Render

Auf Render haben Frontend und Backend zwei eigene Adressen, und es gibt keinen Vite-Proxy. Darum baust du ihn mit einer **Rewrite-Regel** nach: Für den Browser gibt es dann wieder nur eine Adresse.

### Schritte

1. **Static Site, Redirects/Rewrites:** Source `/api/*`, Destination `https://<backend>.onrender.com/api/*`, Action **Rewrite**. Ein Redirect schickt den Browser woandershin, dann fehlt das Cookie.
2. **Frontend, Environment:** `VITE_API_URL` auf `/api` und **neu bauen** (Clear build cache & deploy). Vite liest die Variable beim Bauen.
3. **Backend, Environment:** `BETTER_AUTH_URL` ist die Adresse des **Frontends** (`https://<frontend>.onrender.com`). Der Browser ruft den Login über das Frontend auf.
4. **Backend, Environment:** `BETTER_AUTH_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `MONGODB_URI` eintragen. Die `.env` liegt nicht in Git, also nicht auf Render.
5. **GitHub:** eine **zweite** OAuth-App für Render:

| Feld                       | Wert                                                          |
| -------------------------- | ------------------------------------------------------------- |
| Homepage URL               | `https://<frontend>.onrender.com`                             |
| Authorization callback URL | `https://<frontend>.onrender.com/api/auth/callback/github`    |

Die lokale App bleibt unverändert. Eine App hat nur **eine** Callback-URL, mit zwei Apps laufen lokal und Render gleichzeitig. Client ID und Secret der Render-App kommen in die Render-Umgebung.

### Typische Meldungen

- `You are using the default secret`: `BETTER_AUTH_SECRET` fehlt. Danach meldet Render `No open ports detected`, das ist nur die Folge, weil der Server gar nicht startet.
- `Base URL is not set`: `BETTER_AUTH_URL` fehlt.

### Merke

- Für Render ein **neues** `BETTER_AUTH_SECRET` nehmen, nicht das lokale.
- Render baut aus `main`. Neuer Code erscheint erst nach dem Merge.
- Secrets stehen nur in den Render-Einstellungen, nie im Chat oder im Repo.
