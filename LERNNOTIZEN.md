# Lernnotizen: Todo-App Schritt für Schritt

Stack: Express 5 + MongoDB (`backend/`), React 19 + SWR (`frontend/`).

| Issue | Thema | Stand |
|---|---|---|
| 1 | Setup | ✅ |
| 2 | See All Todos | ✅ |
| 3 | Add a Todo | ✅ |
| 4 | Mark a Todo as Done | ✅ |
| 5 | Edit a Todo | ✅ |
| 6 | Delete a Todo | ✅ |
| – | Design (Branch `design`) | ✅ |
| 7 | Loading, Error and Empty States | ✅ |
| 8 | Hand Over | ⬜ |
| 9 | Bonus: Filter | ✅ |
| – | GitHub-Login (Branch `feature/github-auth`) | ⬜ |
| – | Challenge 2: Eigene Todos (Branch `feature/own-todos`, PR #21) | 🔄 PR offen, Zwei-User-Test fehlt |

Regeln aus `CLAUDE.md`: pro Issue ein Branch, nur das tun, was das Issue verlangt, alle API-Aufrufe in `frontend/src/api.ts`, `any` ist verboten, Routen rufen das Mongoose-Modell direkt auf.

**Stand der Todo-Routen:** Seit Challenge 2 braucht jede Route einen Login und filtert nach `owner`. Die Codebeispiele bei den Issues 2 bis 9 zeigen den Stand **davor**. Der aktuelle Code steht im Abschnitt "Challenge 2: Eigene Todos".

---

## Issue 1: Setup

**Ziel:** Backend und Frontend laufen und sprechen miteinander.

1. MongoDB-Datenbank anlegen (Atlas oder lokal), Name `todos`.
2. `backend/.env` aus `backend/.env.example` erstellen und `MONGODB_URI` eintragen. Die Datei wird nie committet und nie in einen Prompt kopiert.
3. `npm i` in `backend/` und in `frontend/`.
4. Beide Teile in zwei Terminals starten: `npm run dev`.
5. Prüfen: `GET http://localhost:3001/api/health` antwortet `{ "status": "ok" }`, und http://localhost:5173 zeigt "Todos".

**Warum CORS?** Frontend (Port 5173) und Backend (Port 3001) haben verschiedene Origins. Der Browser blockt Anfragen, wenn das Backend sie nicht erlaubt. Das macht `cors({ origin: "http://localhost:5173" })` in `backend/src/app.ts`. Nie `*`.

---

## Issue 2: See All Todos

**Ziel:** Todos kommen aus MongoDB über die API in die App.

### Backend

`backend/src/models/Todo.ts`: Schema, Modell und `toTodo`.

```ts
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

`toTodo` macht aus `_id` ein `id` und lässt `__v` weg, wie der Vertrag es verlangt.

`backend/src/routes/todos.ts`:

```ts
todosRouter.get("/", async (request, response) => {
  const todos = await todoModel.find();
  response.json(todos.map(toTodo));
});
```

### Frontend

`frontend/src/api.ts`: der Fetcher.

```ts
export const fetchTodos = async (): Promise<Todo[]> => {
  const response = await fetch(API_URL + "/todos");
  if (!response.ok) {
    throw new Error("Todos konnten nicht geladen werden");
  }
  return response.json();
};
```

`frontend/src/App.tsx`: laden und anzeigen.

```tsx
const { data, error, isLoading } = useSWR(`todos`, fetchTodos);

if (isLoading) return <div>loading...</div>;
if (error) return <div>failed to load</div>;
if (!data) return <div>an error has occurred</div>;

{data.length === 0 && <p>Keine ToDo's</p>}
<ul className="todo-list">
  {data.map((todo) => (
    <li className="todo-item" key={todo.id}>
      <label className={`todo-title ${todo.done ? "done" : ""}`}>
        <input type="checkbox" checked={todo.done} />
        {todo.title}
      </label>
    </li>
  ))}
</ul>
```

**Merke:**
- Komponenten rufen nie `fetch` auf, nur Funktionen aus `api.ts`.
- `key={todo.id}` braucht jedes Listenelement.
- `useSWR("todos", fetchTodos)`: der erste Wert ist der Cache-Schlüssel. Mit `mutate("todos")` lädt man die Liste neu.

---

## Issue 3: Add a Todo

**Ziel:** Ein Todo über ein Formular anlegen.

### Backend

```ts
todosRouter.post("/", async (request, response) => {
  const newTodo = await todoModel.create(request.body);
  response.status(201).json(toTodo(newTodo));
});
```

- `create` wendet die Schema-Regeln an (`required`, `trim`). Ein leerer Titel löst einen `ValidationError` aus, den `errors.ts` in 400 umwandelt.
- Express 5 leitet Fehler aus `async`-Routen automatisch an den Error-Handler weiter. Ein `try/catch` ist nicht nötig.

### Frontend

`api.ts`:

```ts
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
```

`components/Form/Form.tsx`:

```tsx
async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
  e.preventDefault();
  await createTodo(newTodoTitle);
  await mutate("todos");
  setNewTodoTitle("");
}

<form onSubmit={handleSubmit}>
  <input type="text" onChange={(e) => setNewTodoTitle(e.target.value)} value={newTodoTitle} />
  <button disabled={newTodoTitle.trim() === ""} type="submit">submit</button>
</form>
```

**Merke:**
- Ohne `Content-Type: application/json` und `JSON.stringify` liest `express.json()` den Body nicht.
- `e.preventDefault()` verhindert, dass der Browser die Seite neu lädt.
- Das Eingabefeld ist "kontrolliert": `value` kommt aus dem State, `onChange` schreibt zurück.
- Reihenfolge: speichern, `mutate`, dann das Feld leeren.
- `disabled={newTodoTitle.trim() === ""}` verhindert leere Titel.

---

## Issue 4: Mark a Todo as Done

**Ziel:** Ein Todo per Checkbox an- und abhaken.

### Backend

```ts
todosRouter.put("/:id", async (request, response) => {
  const editTodo = await todoModel.findByIdAndUpdate(
    request.params.id,
    request.body as NewTodo,
    {
      returnDocument: "after",
      runValidators: true,
    }
  );
  if (!editTodo) {
    return response.status(404).json({ error: "Todo not found" });
  }

  response.status(200).json(toTodo(editTodo));
});
```

- `returnDocument: "after"` liefert das **neue** Dokument. Ohne diese Option kommt das alte zurück.
- `runValidators: true` wendet die Schema-Regeln auch bei einem Update an. Ohne die Option würde ein leerer Titel durchgehen.
- Unbekannte `id`: `findByIdAndUpdate` gibt `null` zurück, daraus wird 404. Die Fehlermeldung muss genau wie im Vertrag lauten: `Todo not found`.
- Ungültige `id` (zum Beispiel `abc`): Mongoose wirft einen `CastError`, `errors.ts` macht daraus 404.

### Frontend

`api.ts`:

```ts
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
```

`App.tsx`: die Checkbox.

```tsx
<input
  type="checkbox"
  onChange={async () => {
    await editTodo(todo.id, todo.title, !todo.done);
    await mutate("todos");
  }}
  checked={todo.done}
/>
```

**Merke:**
- Der PUT ersetzt das ganze Todo. Man schickt immer **beide** Felder, `title` und `done`.
- Muster für jede Änderung: API-Aufruf, dann `await mutate("todos")`.

---

## Issue 5: Edit a Todo

**Ziel:** Den Titel eines Todos ändern. Das Backend bleibt unverändert.

### Schritt 1: Icons installieren

```bash
cd frontend
npm i lucide-react
```

`lucide` allein ist die Vanilla-Variante. Für React gibt es `lucide-react`. Installiere es im richtigen Ordner (`frontend/`).

### Schritt 2: State anlegen

```tsx
const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
const [editingTitle, setEditingTitle] = useState<string>("");
```

- `editingTodoId` ist die `id` des Todos im Edit-Modus, oder `null`. Ein Boolean würde **alle** Todos gleichzeitig umschalten.
- `editingTitle` ist der Text im Eingabefeld. Der `newTodoTitle`-State gehört zum Formular für neue Todos.
- Hooks stehen **vor** den frühen `return`s.

### Schritt 3: Edit-Button

```tsx
<button
  aria-label={`edit todo: ${todo.title}`}
  onClick={() => {
    setEditingTodoId(todo.id);
    setEditingTitle(todo.title);
  }}
>
  <SquarePen size={16} />
</button>
```

- `aria-label` gehört an den **Button**, nicht ans Icon. Ein Screenreader liest den Namen des Buttons vor.
- `onClick` braucht eine **Funktion**: `() => setX(id)`. `onClick={setX(id)}` läuft sofort beim Rendern und löst eine Endlosschleife aus.
- `setEditingTitle(todo.title)` füllt das Feld mit dem alten Titel.

### Schritt 4: Feld statt Titel anzeigen

Die Bedingung `editingTodoId === todo.id` gilt nur für das Todo, das gerade bearbeitet wird.

```tsx
{editingTodoId === todo.id && (
  <>
    <input
      type="text"
      value={editingTitle}
      onChange={(e) => {
        setEditingTitle(e.target.value);
      }}
    />
    {editingTitle.trim() === "" && <p>Gültige Aufgabe einfügen.</p>}
  </>
)}
{editingTodoId !== todo.id ? (
  <>
    {/* Label mit Checkbox und Titel, Edit-Button */}
  </>
) : (
  <>
    {/* Save- und Cancel-Button */}
  </>
)}
```

- Der neue Text steht in `e.target.value`. `onChange` muss `setEditingTitle` aufrufen, nicht `setEditingTodoId`.
- Mehrere Elemente pro Zweig gruppiert man mit `<>...</>`.
- In `{ }` bist du in JavaScript: Werte schreibst du ohne weitere Klammern (`todo.title`). `${...}` gilt nur in Backticks.

### Schritt 5: Save-Button

```tsx
<button
  aria-label={`save todo: ${todo.title}`}
  onClick={async () => {
    if (editingTitle.trim() === "") {
      return;
    }
    await editTodo(todo.id, editingTitle, todo.done);
    await mutate("todos");
    setEditingTodoId(null);
  }}
>
  <Save size={16} />
</button>
```

- Das frühe `return` verhindert, dass ein leerer Titel gesendet wird. Lies die Bedingung laut: "Wenn der Titel leer ist, brich ab."
- Gesendet wird `editingTitle` (der getippte Text), nicht `todo.title` (der alte Titel). TypeScript merkt den Unterschied nicht, beide sind `string`.
- `todo.done` bleibt erhalten, weil der PUT beide Felder verlangt.
- Reihenfolge: speichern, `mutate`, Edit-Modus beenden.

### Schritt 6: Cancel-Button

```tsx
<button
  aria-label={`cancel todo changes on ${todo.title}`}
  onClick={() => {
    setEditingTodoId(null);
  }}
>
  <X size={16} />
</button>
```

- Cancel beendet nur den Edit-Modus. Kein Netzwerkaufruf.
- Jeder Button braucht ein eigenes `aria-label`.

### Fehler, die uns passiert sind

| Fehler | Richtig |
|---|---|
| `todo.title` im PUT beim Speichern | `editingTitle` |
| `if (editingTitle.trim() !== "") return;` | `=== ""` |
| `onClick={setX(id)}` | `onClick={() => setX(id)}` |
| `:void()` aus einer Fehlermeldung als Code übernommen | Eine Fehlermeldung beschreibt den Fehler, sie ist kein Code |
| Edit-Button als Save-/Cancel-Button kopiert, `onClick` und Label nicht angepasst | Nach dem Kopieren immer beides prüfen |

`npm run check` prüft nur Typen. Logikfehler bei gleichen Typen findet nur der Test im Browser.

---

## Issue 6: Delete a Todo

**Ziel:** Ein Todo löschen. Die letzte der vier CRUD-Operationen.

### Backend

`DELETE /api/todos/:id` in `backend/src/routes/todos.ts`:

```ts
todosRouter.delete("/:id", async (request, response) => {
  const deleteTodo = await todoModel.findByIdAndDelete(request.params.id);
  if (!deleteTodo) {
    return response.status(404).json({ error: "Todo not found" });
  }

  response.status(204).send();
});
```

- `findByIdAndDelete` gibt `null` zurück, wenn es das Todo nicht gibt. Daraus wird 404. Zweimal löschen gibt beim zweiten Mal 404.
- Ungültige `id` (`abc`): Mongoose wirft den `CastError`, `errors.ts` macht daraus 404.

### Frontend

`api.ts`:

```ts
export const deleteTodo = async (id: string) => {
  const response = await fetch(`${API_URL}/todos/${id}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error("Todo nicht gefunden");
  }
};
```

`App.tsx`: der Button steht im Edit-Modus, neben Save und Cancel.

```tsx
<button
  aria-label={`delete todo: ${todo.title}`}
  onClick={async () => {
    await deleteTodo(todo.id);
    await mutate("todos");
  }}
>
  <Trash size={16} color="red" />
</button>
```

**Merke:**
- Bei 204 gibt es keinen Body. Antwort im Backend mit `.status(204).send()`, nicht mit `.json(...)`. Im Frontend kein `response.json()`, sonst wirft die Funktion trotz erfolgreichem Löschen einen Fehler.
- `deleteTodo` gibt nichts zurück, der Typ ist von selbst `Promise<void>`. Kein `Promise<Todo>` hinschreiben.
- Die `id` steht in der URL. Ein DELETE braucht keinen Body und keinen `Content-Type`.
- Ohne `await` vor `deleteTodo(...)` läuft `mutate` zu früh los, die Liste lädt dann mit dem alten Stand. TypeScript meldet das nicht.

### Abweichung vom Issue

Das Issue verlangt "every todo has a Delete button". Im gemergten Stand steht der Button nur im Edit-Modus, das UI-Kriterium ist bei GitHub deshalb **nicht** abgehakt. Auf dem Branch `design` steht der Button zusätzlich im normalen Modus, neben Edit.

### Fehler, die uns passiert sind

| Fehler | Richtig |
|---|---|
| `status(204).json(toTodo(...))` | `status(204).send()`, kein Body |
| Variable zu `deleteTodo` umbenannt, Zeile darunter nutzt noch `editTodo` | Nach jedem Umbenennen alle Stellen prüfen, `npm run typecheck` zeigt es |
| `deleteTodo` aus `editTodo` kopiert: `Promise<Todo>`, `body`, `response.json()`, Text "bearbeitet" | Beim Kopieren Typ, Body, Rückgabe und Fehlertext anpassen |
| `deleteTodo(todo.id);` ohne `await` | `await deleteTodo(todo.id);` vor `mutate` |
| Delete-Button beim Aufräumen in den Edit-Zweig gerutscht | Bewusst entscheiden, in welchem Zweig der Button steht |

### Geprüft

- Bruno: 204, dieselbe Anfrage noch einmal (404), ungültige `id` (404).
- Browser: Todo löschen, es verschwindet sofort und bleibt nach dem Reload weg.

---

## Issue 7: Loading, Error and Empty States

**Ziel:** Die App sagt immer, was gerade passiert.

Anforderungen:
- Ladeanzeige (steht schon).
- Backend nicht erreichbar: Fehlermeldung und ein Button "Try again" ersetzen die Liste.
- Fehler bei Add, Edit oder Delete: die Meldung wird angezeigt, die Liste bleibt, wie sie war.
- Nach einem fehlgeschlagenen Speichern bleibt der getippte Text.
- Leere Liste: freundliche Meldung mit Hinweis, das erste Todo anzulegen.
- "Add" ist während der Anfrage deaktiviert (kein doppeltes Todo bei Doppelklick).

Hinweise:
- Die API-Funktionen werfen bei einem Fehler schon ein `Error`. Fang es dort auf, wo der Aufruf passiert, zum Beispiel mit `try/catch` im Handler.
- Für die Meldung brauchst du einen State. Frag dich, wer sie anzeigen soll und wann sie wieder verschwindet.
- Bei `useSWR` kannst du `mutate` aus dem Hook für "Try again" nutzen.
- Für "Add deaktiviert" brauchst du einen State, der während der Anfrage `true` ist. Setz ihn in `finally` wieder zurück.

Prüfen: Backend stoppen, Seite neu laden, Backend starten, "Try again" klicken. Danach ein Todo hinzufügen und das Backend vor dem Klick stoppen.

### Ladefehler: "Try again"

`App.tsx`: `mutate` aus dem Hook heißt `retry`. Der Ladefehler ersetzt die Seite (früher `return`).

```tsx
const {
  data: todos,
  error,
  isLoading,
  mutate: retry,
} = useSWR([`todos`, filter], ([, currentFilter]) => fetchTodos(currentFilter));

if (error)
  return (
    <main>
      <div className="alert alert-danger d-flex align-items-center justify-content-between gap-3" role="alert">
        failed to load
        <button className="btn btn-sm btn-accent" onClick={() => retry()}>
          Try again
        </button>
      </div>
    </main>
  );
```

### Aktionsfehler: Edit, Delete, Checkbox, Add

Die Meldung ist ein State in `App.tsx` und steht im Haupt-`return`, die Liste bleibt sichtbar.

```tsx
const [errorMessage, setErrorMessage] = useState("");

{errorMessage !== "" && (
  <div className="alert alert-danger" role="alert">
    <p className="status-line">{errorMessage}</p>
  </div>
)}
```

Speichern (Edit): `setEditingTodoId(null)` steht im `try` hinter dem `await`, bei einem Fehler bleiben Edit-Modus und Text.

```tsx
try {
  await editTodo(todo.id, editingTitle, todo.done);
  await retry();
  setEditingTodoId(null);
  setErrorMessage("");
} catch {
  setErrorMessage("Todo konnte nicht gespeichert werden. Bitte nochmal versuchen.");
}
```

Add (`Form.tsx`): die Form bekommt `setErrorMessage` als Prop. `isSubmitting` sperrt den Button während der Anfrage, `finally` gibt ihn wieder frei. Bei einem Fehler wird `setNewTodoTitle("")` nie erreicht, der Text bleibt.

```tsx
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

<button disabled={newTodoTitle.trim() === "" || isSubmitting === true} type="submit">
```

### Leere Liste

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

**Merke:**
- `finally` läuft bei Erfolg und Fehler, darum setzt es `isSubmitting` zurück.
- `useSWR` gibt ein eigenes `mutate` zurück. Beim Destructuring mit `mutate: neuerName` umbenennen, weil das globale `mutate` aus dem Import sonst verdeckt wird.
- Ladefehler und Aktionsfehler sind zwei Dinge. Ein Ladefehler ersetzt die Seite (früher `return`), ein Aktionsfehler ist ein State und steht im Haupt-`return`, damit die Liste sichtbar bleibt.
- Ein `catch` ohne Variable reicht, wenn man einen eigenen Text zeigt. Rohe Fehlertexte (`Failed to fetch`) sind für Nutzer nutzlos.
- Eine gute Meldung sagt, was passiert ist und was man tun kann, und passt zur Aktion.
- `setErrorMessage("")` gehört in den Erfolgsfall, sonst bleibt die alte Meldung stehen.
- `setEditingTodoId(null)` steht nach `await editTodo` im `try`: Bei einem Fehler wird es nie erreicht, der Edit-Modus und der getippte Text bleiben.

| Fehler | Richtig |
|---|---|
| `setErrorMessage(instanceof Error.message)` | `instanceof` braucht links einen Wert: `fehler instanceof Error` |
| `setErrorMessage(err.message)` außerhalb des `if (err instanceof Error)` | Die Typprüfung gilt nur innerhalb des `if`-Blocks. Mit eigenem Text ist sie unnötig |
| Meldung als frühes `return` oben | Das ersetzt die ganze Seite. Die Meldung gehört in den Haupt-`return` |
| Text "nicht gelöscht" beim Speichern (Copy-Paste) | Meldung passend zur Aktion schreiben |
| `try/catch` um reine State-Änderungen (Stift-Button) | Nur um Aufrufe, die fehlschlagen können (`await` auf die API) |

---

## Issue 8: Hand Over

**Ziel:** Das Projekt ist dokumentiert und sauber, damit Projekt 8 darauf aufbauen kann.

Checkliste:
- `README.md` erklärt den Start von einem frischen Clone: install, `.env` aus `.env.example`, Backend und Frontend starten, URLs.
- `docs/api-contract.md` stimmt mit der API überein. Jedes Beispiel in Bruno prüfen.
- `backend/.env.example` listet jede Variable, die der Code liest, mit Platzhaltern. Kein Passwort im Repo oder in der Historie.
- Saubere Struktur: Routen, Modell und Error-Handler in getrennten Dateien, alle API-Aufrufe in `api.ts`, kein toter Code, keine ungenutzten Dateien.
- `npm run typecheck` (Backend) sowie `npm run check` und `npm run build` (Frontend) laufen ohne Fehler.
- Im README 2–3 Sätze dazu, wo ein Besitzer pro Todo (ein User) im Backend und im Frontend ergänzt würde.
- Jede Story funktioniert im Browser.

Mögliche Aufräumpunkte, die wir gesehen haben:
- Unbenutzte Beispielkommentare in `routes/todos.ts` und `models/Todo.ts` (`// Issue 2: ...`).

**Bekannte Lücken im Backend** (vor dem Vertragsabgleich testen):
- `PUT` ohne `title` (zum Beispiel `{ "done": true }`): Mongoose prüft `required` bei Updates nur für Felder, die im Update vorkommen. Vermutlich kommt 200 statt 400.
- `PUT` mit `done: "abc"`: Mongoose wirft einen `CastError`, der `errorHandler` macht daraus 404. Richtig wäre 400. Der `CastError` für eine ungültige `id` und der für `done` sind dieselbe Klasse.
- Beides erst mit echten Requests in Bruno prüfen, dann entscheiden, wo es behandelt wird.

---

## Issue 9: Bonus, Filter

**Ziel:** Nur offene oder nur erledigte Todos anzeigen.

### Backend

`GET /api/todos?done=true` liefert nur erledigte, `?done=false` nur offene, ohne `done` alle.

```ts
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
```

**Merke:**
- `request.query.done` ist ein **String** (`"true"`, `"false"`) oder `undefined`. Mongo braucht einen echten Boolean, darum `filter.done = true`.
- Ohne `done` bleibt `filter` leer, `find({})` liefert alle.
- `const filter = {}` hat den Typ `{}`, dort gibt es kein `done`. Typ hinter den Namen: `const filter: { done?: boolean } = {};`
- Der Parameter steht in `docs/api-contract.md`.

### Frontend

`api.ts` übersetzt den Filter (`"open"` / `"done"`) in den Query-String (`?done=false` / `?done=true`). `"all"` hängt nichts an.

`App.tsx`: der Filter ist ein State und steht im **Schlüssel** von `useSWR`.

```tsx
const [filter, setFilter] = useState<Filter>("all");
const { data: todos, error, isLoading, mutate: retry } = useSWR(
  [`todos`, filter],
  ([, currentFilter]) => fetchTodos(currentFilter)
);
```

`Form.tsx`: die Form kennt den Filter nicht, darum lädt sie alle "todos"-Schlüssel neu.

```ts
await mutate((key) => Array.isArray(key) && key[0] === "todos");
```

**Merke:**
- Gefiltert wird im **Backend**. Im Netzwerk-Tab steht bei "Open" `?done=false`.
- Der Filter im Schlüssel gibt jedem Filter seine eigene Anfrage.
- SWR gibt bei einem Array-Schlüssel das **ganze Array** an den Fetcher. Darum `([, currentFilter]) => ...`, das Komma überspringt `"todos"`.
- Der Schlüssel heißt nicht mehr `"todos"`, `mutate("todos")` trifft nichts mehr. In `App.tsx` nimmt man `retry()`, in `Form.tsx` eine Matcher-Funktion.
- Der State `filter` muss **vor** `useSWR` stehen.
- Die Leer-Meldung nutzt einen verschachtelten ternären Operator (`BEDINGUNG ? A : B`) über `filter`.

### Fehler, die uns passiert sind

| Fehler | Richtig |
|---|---|
| `const filter = {done? :Boolean} = {}` | `const filter: { done?: boolean } = {};` |
| `useSWR(["todos", filter], fetchTodos)`: der Fetcher bekommt das ganze Array, der Type-Check merkt es nicht | `([, currentFilter]) => fetchTodos(currentFilter)` |
| `mutate("todos")` nach der Schlüssel-Änderung | `retry()` in `App.tsx`, Matcher-Funktion in `Form.tsx` |

---

## Design: Bootstrap im Cyberpunk-Look

**Ziel:** Minimalistisches, utilitaristisches Design im Stil von Cyberpunk 2077 und Marathon, mit Bootstrap und lucide-Icons. Weniger ist mehr: ein dunkler, flacher Hintergrund, **eine** Akzentfarbe, keine Glows. Nur Optik, keine neue Logik. Branch `design`, kein Issue.

### Setup

```bash
cd frontend
npm i bootstrap @fontsource/jetbrains-mono
```

`index.html`: Dark-Mode von Bootstrap einschalten.

```html
<html lang="en" data-bs-theme="dark">
```

`src/index.tsx`: Bootstrap und Font **vor** `styles.css` importieren.

```tsx
import "bootstrap/dist/css/bootstrap.min.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import App from "./App";
import "./styles.css";
```

### Theme in `styles.css`

Farben stehen als Variablen in `:root`, Bootstrap-Variablen werden überschrieben, nicht mit `!important` übersteuert.

```css
:root {
  --ui-bg: #050505;
  --ui-panel: #111112;
  --ui-yellow: #fcee09;
  --ui-cyan: #02d7f2;
  --ui-red: #ff003c;
  --cut: 8px;
  /* ... */
}

[data-bs-theme="dark"] {
  --bs-body-bg: var(--ui-bg);
  --bs-body-font-family: "JetBrains Mono", ui-monospace, monospace;
  --bs-border-radius: 0;
  /* ... */
}
```

Gestaltungsregeln:
Anlehnung an das UI von Cyberpunk 2077:
- Schwarz als Grund, Gelb (`#fcee09`) als Markenfarbe, Cyan (`#02d7f2`) für Zweitaktionen und Nummern, Rot (`#ff003c`) für Löschen und Fehler.
- Die Kopfzeile ist ein gelber Balken mit schwarzer Schrift, in Großbuchstaben und weit gesperrt.
- Alle Flächen (Kopfzeile, Karten, Buttons) haben zwei abgeschnittene Ecken, oben links und unten rechts. Das macht `clip-path: polygon(...)` mit der Variable `--cut`.
- Buttons sind gefüllt und haben keinen Rahmen. Hover und Fokus füllen sie mit der Akzentfarbe.
- Das Eingabefeld hat eine linke Kante in Cyan, die beim Fokus gelb wird.
- Die Karte ist die Checkbox. Das `<input type="checkbox">` bleibt im Markup (Klasse `visually-hidden`), damit Tastatur und Screenreader funktionieren. Das `::after` des Labels spannt sich mit `position: absolute; inset: 0` über die ganze Karte (Elternelement hat `position: relative`), ein Klick irgendwo auf der Karte schaltet um. Die Buttons haben `position: relative; z-index: 1`, sonst liegt das Label darüber.
- Lesbarkeit: Der Titel ist das Wichtigste der Karte. Er ist weiß, fett und 1.125rem groß (`line-height: 1.35`). Die Nummer ist kleiner und gesperrt, die Karte hat mehr Innenabstand (`0.875rem 1rem`). Das Kreuz ist mit 30 % Deckkraft so blass, dass es den Text nicht stört.
- Erledigt: rote linke Kante und ein rotes Kreuz über die ganze Karte. Das Kreuz sind zwei `linear-gradient`s (`to top right` und `to bottom right`) als `background-image`, ausgelöst mit `:has(.todo-title.done)`.
- Fokus per Tastatur: `:has(input:focus-visible)` zeichnet einen gelben Innenrahmen. Ein normaler `outline` würde von `clip-path` abgeschnitten.
- Jede Zeile hat eine Nummer, ohne extra Markup: `counter-reset` an der Liste, `counter-increment` und `::before` am Eintrag.
- Ein blinkender Cursor `_` steht bei Lade- und Leer-Zustand (aus bei `prefers-reduced-motion`).
- Kein Raster, kein Glow, keine Schatten.

Die alten globalen Regeln für `button` und `input` sind weg, sie kollidieren mit Bootstrap. Ebenso `.todo-form`, die Klasse hat die Form nie benutzt.

### Markup

`App.tsx`: Bootstrap-Klassen am bestehenden Markup, Logik und `aria-label`s unverändert.

```tsx
<ul className="todo-list list-group">
  <li className="todo-item list-group-item d-flex flex-column gap-3" key={todo.id}>
```

Die Liste ist ein CSS-Grid mit drei Karten pro Reihe (`grid-template-columns: repeat(3, 1fr)`). Unter 768px sind es zwei, unter 480px eine Spalte. Die Buttons einer Karte stehen in `<div className="todo-actions">`, `margin-top: auto` schiebt sie nach unten.

```tsx
<button
  type="button"
  className="btn btn-sm btn-outline-danger"
  aria-label={`delete todo: ${todo.title}`}
  onClick={async () => {
    await deleteTodo(todo.id);
    await retry();
  }}
>
  <Trash size={16} />
</button>
```

`Form.tsx`: `input-group`, Placeholder und ein `Plus`-Icon statt des Textes "submit".

```tsx
<form className="input-group mb-4" onSubmit={handleSubmit}>
  <input className="form-control" placeholder="NEW TASK..." aria-label="new todo title" ... />
  <button className="btn btn-accent" aria-label="add todo" disabled={newTodoTitle.trim() === ""} type="submit">
    <Plus size={18} />
  </button>
</form>
```

**Merke:**
- Reihenfolge der Imports: erst Bootstrap, dann das eigene CSS. Sonst überschreibt Bootstrap deine Regeln.
- `data-bs-theme="dark"` am `<html>` schaltet alle Bootstrap-Komponenten auf dunkel.
- Farbe von Buttons kommt von der Klasse (`btn-accent`, `btn-outline-danger`), nicht vom Icon. Das Inline-`color="red"` am `Trash` ist weg.
- `btn-accent` ist eine eigene Klasse. Sie setzt nur die Bootstrap-Button-Variablen (`--bs-btn-bg` und so weiter), so bleibt Bootstrap intakt.
- Bei `clip-path` wird auch ein Rahmen an der Ecke abgeschnitten. Deshalb haben Buttons und Zeilen keinen Rahmen, sondern eine Füllung und nur eine linke Kante.
- Ein Button, der nur ein Icon zeigt, braucht ein `aria-label`. Das gilt auch für den neuen Add-Button.
- Jeder Button hat jetzt `type="button"`, nur der Submit-Button im Formular nicht.
- `npm run check` und `npm run build` prüfen keine Optik. Aussehen, Fokus und schmale Breite (~375px) prüft nur der Browser.

---

## Auth: Login mit GitHub (Better Auth)

**Ziel:** Nutzer melden sich mit GitHub an. Das Backend weiß, wer anfragt (`GET /api/me`), das Frontend zeigt je nach Login einen anderen Bildschirm. Branch `feature/github-auth`, kein Issue. Dieser Abschnitt beschreibt den reinen Login. Die Todo-Routen wurden erst danach in Challenge 2 geschützt.

**Einmalig:** eine eigene GitHub OAuth App anlegen, Callback-URL `http://localhost:5173/api/auth/callback/github`. In `backend/.env` kommen `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `BETTER_AUTH_SECRET` und `BETTER_AUTH_URL`. Die Datei wird nie committet.

### Backend

`backend/src/auth.ts`: der ganze Login in einer Datei. Es gibt keine Datenbank, Better Auth hält den Login in einem verschlüsselten Cookie.

```ts
export const auth = betterAuth({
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

`backend/src/env.ts` lädt die `.env` und ist der **erste** Import in `index.ts`.

```ts
import "./env";
import { app } from "./app";
import { connectToDatabase } from "./db";
```

`backend/src/app.ts`: Better Auth antwortet auf alles unter `/api/auth`, dazu kommt eine eigene Route "Wer bin ich?".

```ts
app.all("/api/auth/*splat", toNodeHandler(auth));
app.use(express.json());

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
```

**Merke:**
- `auth.ts` liest `process.env` **beim Import**. Die `.env` muss also vorher geladen sein, sonst ist `clientId` leer: "OAuth provider requires clientId".
- ES-Module laufen in der Reihenfolge der Imports. Darum steht `import "./env"` ganz oben, nicht erst in `db.ts`.
- `as string` beruhigt nur TypeScript. Fehlt die Variable, ist sie zur Laufzeit trotzdem `undefined`.
- Der Better-Auth-Handler steht **vor** `express.json()`. Er liest den Body selbst.
- Das Cookie steckt in den Headern. Darum `fromNodeHeaders(request.headers)` an `getSession`.
- Ohne Login antwortet `/api/me` mit `401` und dem Fehlerformat `{ "error": "..." }`.
- Ohne Datenbank vergisst der Server seine Nutzer beim Neustart.
- CORS bleibt aktiv (`app.use(cors({ origin: process.env.CORS_ORIGIN ?? "http://localhost:5173" }))`), weil die Todos direkt an Port 3001 gehen. Nie `*`.

### Frontend

`vite.config.ts` leitet `/api` an das Backend weiter.

```ts
proxy: {
  "/api": "http://localhost:3001",
},
```

`frontend/src/auth-client.ts`:

```ts
export const authClient = createAuthClient();
```

`App.tsx`: Login-Zustand, Aktionen und die frühen `return`s.

```tsx
const { data: session, isPending } = authClient.useSession();
const [me, setMe] = useState<unknown>(null);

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

if (isPending) return (/* status-line "> is loading..." */);
if (!session) return (/* h1 "Login to Continue", Login, Who am I? */);
```

`api.ts` hatte hier noch `API_URL` mit `http://localhost:3001/api`: die Todos gingen direkt ans Backend, nur der Login lief über den Proxy. Das ist seit Challenge 2 anders (siehe dort).

**Merke:**
- `createAuthClient()` ohne `baseURL` ruft `/api/auth/...` auf dem **Frontend-Origin** (5173) auf. Der Proxy bringt die Anfrage zum Backend.
- Ohne Proxy antwortet Vite mit der `index.html` (Status 200). Das ist kein `null`, also ist `session` immer truthy und der Login-Screen erscheint nie.
- Der Proxy greift nur bei Pfaden, die mit `/api` beginnen. `fetch("/todos")` geht an Vite, nicht ans Backend.
- Es gibt zwei Wege zum Backend: `/api/me` und `/api/auth/...` sind relativ und laufen über den Proxy (eine Origin, kein CORS nötig). Die Todos laufen über `API_URL` direkt an 3001 und brauchen CORS.
- `useSession()` liefert `data: null`, wenn niemand eingeloggt ist. `isPending` zuerst prüfen, sonst blitzt kurz der Login-Screen.
- `useSWR` steht **vor** den frühen `return`s, darum lud es hier auch ohne Login. In Challenge 2 ist das behoben: ohne `session` ist der Schlüssel `null`.
- `signIn.social` schickt den Browser zu GitHub und danach zurück zu `callbackURL`.
- Styling: `.auth-actions` für die Button-Leiste, `.me-output` für die Antwort von "Who am I?" (cyan Kante wie die Eingabefelder).
- Im Netzwerk-Tab prüfen: `get-session` geht an 5173 und liefert `null` (ausgeloggt) oder ein Objekt, nie HTML.

### Fehler, die uns passiert sind

| Fehler | Richtig |
|---|---|
| Kein Proxy: `get-session` liefert HTML, `session` ist nie `null` | `proxy: { "/api": "http://localhost:3001" }` in `vite.config.ts` |
| `fetch("/todos")` ohne `/api` und ohne `API_URL` | `fetch("/api/todos")` über den Proxy oder `API_URL + "/todos"` direkt, sonst landet die Anfrage bei Vite |
| `.env` erst in `db.ts` geladen, `auth.ts` liest davor: "OAuth provider requires clientId" | `import "./env"` als erster Import in `index.ts` |
| `auth.ts` und `server.ts` in `backend/` statt `backend/src/`, das laufende Backend kennt `/api/auth` nicht | Dateien nach `backend/src/`, Routen in `app.ts` einhängen |
| Doppeltes `process.loadEnvFile()` in `app.ts` und `env.ts` | Nur `env.ts` lädt die `.env` |

---

## Challenge 2: Eigene Todos

**Ziel:** Jeder User sieht und ändert nur seine eigenen Todos. Branch `feature/own-todos`, PR #21.

Anforderungen: Alle Todo-Routen brauchen einen Login. Jedes Todo hat einen `owner`. `GET`, `PUT` und `DELETE` sehen nur eigene Todos, ein fremdes Todo ist ein 404. Die Seite lädt Todos nur mit Login. `docs/api-contract.md` wird angepasst.

### Backend

`backend/src/middleware/auth.ts`: legt die User-Id für die Routen ab.

```ts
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

`backend/src/models/Todo.ts`: ein neues Feld im Schema. `toTodo` schickt `owner` nicht mit.

```ts
export const todoSchema = new Schema<NewTodo>({
  title: { type: String, required: true, trim: true },
  done: { type: Boolean, default: false },
  owner: { type: String, required: true },
});
```

`backend/src/routes/todos.ts`: Login für alle Routen, Besitzer in jeder Route.

```ts
todosRouter.use(requireAuth);

todosRouter.get("/", async (request, response) => {
  const owner = response.locals.userId as string;
  const done = request.query.done;
  const filter: { done?: boolean; owner: string } = { owner };
  // ... done-Filter wie in Issue 9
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
    {
      returnDocument: "after",
      runValidators: true,
    }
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

### Frontend

`App.tsx`: ohne Login ist der Schlüssel `null`, SWR lädt dann nichts. Der Hinweis steht im Login-Screen.

```tsx
} = useSWR(session ? [`todos`, filter] : null, ([, currentFilter]) =>
  fetchTodos(currentFilter)
);

<h1 className="status-line">Log in with GitHub to see your todos.</h1>
```

`api.ts`: die Todos gehen jetzt wie der Login über den Proxy.

```ts
export const API_URL: string = import.meta.env.VITE_API_URL ?? "/api";
```

`styles.css`: der Hinweis ist ein `<h1>` (gelber Balken). `.status-line` macht die Schrift cyan, das war auf Gelb kaum lesbar. Darum die Regel `h1.status-line` mit schwarzer Schrift und ohne blinkenden Cursor.

### Vertrag

`docs/api-contract.md` hat drei neue Punkte: Login nötig (401 `Not logged in`), nur eigene Todos (`owner` kommt aus der Session, nicht aus dem Body, und steht nicht in der Antwort), fremdes Todo gibt 404 wie eine unbekannte Id.

**Merke:**
- `todosRouter.use(requireAuth)` gilt nur für Routen, die **darunter** stehen. Express arbeitet von oben nach unten.
- `requireAuth` schreibt in `response.locals`, die Route liest dort. So kommen Daten von einer Middleware zur Route.
- `owner` kommt **nur** aus der Session. Im POST steht `owner` hinter `...request.body`, damit es einen falschen Wert aus dem Body überschreibt.
- Im PUT nur `title` und `done` herausnehmen. Würde man den ganzen Body übergeben, könnte ein User `owner` ändern und sein Todo verschenken.
- `findOneAndUpdate` hat drei Argumente: Filter, Änderung, Optionen. `findOneAndDelete` hat nur den Filter.
- Der Filter `{ _id, owner }` findet bei einem fremden Todo nichts (`null`), darum greift das bestehende `if (!editTodo)` und es kommt 404.
- **Warum 404 und nicht 403?** Ein 403 verrät, dass es das Todo gibt. Damit könnte man Ids ausprobieren. Ein 404 sieht aus wie eine unbekannte Id.
- SWR lädt nicht, wenn der Schlüssel `null` ist.
- `toTodo` lässt `owner` weg, wie `_id` und `__v`.
- Alte Todos ohne `owner` erscheinen nicht mehr. Sie liegen weiter in der Datenbank.

### Fehler, die uns passiert sind

| Fehler | Richtig |
|---|---|
| Schema-Variable in `owner` umbenannt | `owner` ist ein **Feld** im Schema, wie `title` und `done` |
| `use(requireAuth)` stand nach dem GET | vor **allen** Routen |
| Beim Umbauen auf `findOneAndUpdate` den Body gelöscht, die Optionen rutschten an seine Stelle | drei getrennte Argumente: Filter, Änderung, Optionen. `npm run typecheck` merkt das nicht |
| `request.body as NewTodo` in die Klammern des Filters geschrieben | der Body ist ein eigenes zweites Argument. Der Typecheck meldet `',' expected` |
| `response.body` statt `request.body` | der Body kommt mit der Anfrage |
| Ganzer Body im PUT | nur `title` und `done`, sonst ist `owner` änderbar |
| Todos "konnten nicht geladen werden": `fetch` ging direkt an `localhost:3001`, dort kommt das Cookie nicht mit | `API_URL` auf `/api`, der Vite-Proxy macht eine Origin daraus |
| `VITE_API_URL=http://localhost:3001/api` in `frontend/.env` überschrieb den Standardwert in `api.ts` | `frontend/.env` auf `/api` setzen und das Frontend **neu starten**, Vite liest die Datei nur beim Start |
| Hinweistext cyan auf gelbem `<h1>`, kaum lesbar | eigene Regel `h1.status-line` |

### Geprüft

- `npm run typecheck` (Backend) und `npm run check` (Frontend) laufen ohne Fehler.
- Login auf der Render-Seite funktioniert (vom User bestätigt).
- **Nicht geprüft:** der Test mit zwei Usern (A1/A2, B1, Compass mit zwei verschiedenen `owner`, Bruno ohne Cookie gibt 401). Der Stand bleibt auf 🔄, bis das erledigt ist und der PR gemergt wurde.

---

## OAuth: Aufarbeitung

**Idee:** Die App speichert keine Passwörter. **GitHub** bestätigt, wer der User ist. Die Beteiligten:
- der **User** mit seinem Browser
- die **App** (Frontend und Backend), bei OAuth der *Client*
- **GitHub**, der die Identität bestätigt

### Der Ablauf (Authorization Code Flow)

1. Klick auf Login: `authClient.signIn.social({ provider: "github", callbackURL: "/" })` schickt den Browser zu GitHub, mit Client-ID, Callback-URL und einem Zufallswert (`state`).
2. Der User meldet sich **bei GitHub** an und erlaubt den Zugriff. Das Passwort sieht die App nie.
3. GitHub schickt den Browser zurück an `/api/auth/callback/github?code=...&state=...`. Der **Code** ist einmalig und noch kein Login.
4. Das **Backend** tauscht den Code gegen ein Token. Es nutzt dabei das Client Secret. Das passiert von Server zu Server.
5. Das Backend holt das Profil von GitHub. Better Auth legt den User an oder findet ihn und erstellt eine **Session**.
6. Der Browser bekommt das Cookie `better-auth.session_token` und geht zurück auf `/`.
7. Bei jeder Anfrage schickt der Browser das Cookie. `requireAuth` ruft `auth.api.getSession` auf und legt `session.user.id` in `response.locals.userId`.

### Warum so?

- **Code statt Token in der URL:** Der Code läuft durch die Browser-Leiste und ist ohne das Secret wertlos. Das Token bleibt im Backend.
- **Client Secret nur im Backend:** Wer es hat, kann sich als die App ausgeben.
- **`state`:** schützt davor, dass jemand einen fremden Login-Rücksprung in den Browser schiebt (CSRF).
- **Callback-URL:** muss bei GitHub **exakt** stimmen, sonst bricht der Login ab.

### Drei Secrets, nicht verwechseln

| Variable | Wofür |
|---|---|
| `GITHUB_CLIENT_ID` und `GITHUB_CLIENT_SECRET` | beweisen GitHub, dass das die App ist |
| `BETTER_AUTH_SECRET` | signiert das **eigene** Session-Cookie, hat mit GitHub nichts zu tun |
| `MONGODB_URI` | Zugang zur Datenbank |

### Authentifizierung und Autorisierung

- **Wer bist du?** OAuth mit GitHub und die Session (Login).
- **Was darfst du?** Das regelt die App selbst: `owner` im Schema und der Filter `{ _id, owner }`.

---

## Deployment auf Render: Login mit Cookie

**Ziel:** Frontend (Static Site) und Backend (Web Service) laufen auf Render, der GitHub-Login funktioniert.

**Problem:** Beide haben eigene Adressen. Ein Cookie, das auf der Frontend-Adresse gilt, wird bei einem Aufruf an die Backend-Adresse nicht mitgeschickt. Lokal löst das der Vite-Proxy, auf Render gibt es ihn nicht.

**Lösung:** Eine Regel auf der Static Site macht aus beiden eine Adresse.
- Static Site, **Redirects/Rewrites**: Source `/api/*`, Destination `https://recap-project-7-to-do-api.onrender.com/api/*`, Action **Rewrite** (nicht Redirect).
- Frontend-Environment: `VITE_API_URL` auf `/api`. Danach neu bauen (Clear build cache & deploy), weil Vite die Variable nur beim Build liest.
- Backend-Environment: `BETTER_AUTH_URL` ist die Adresse des **Frontends** (`https://recap-project-7-to-do.onrender.com`), nicht die vom Backend. Der Browser ruft den Login über das Frontend auf.
- Backend-Environment: `BETTER_AUTH_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `MONGODB_URI`. Die `.env` liegt nicht im Repo und damit nicht auf Render.
- Bei GitHub eine **zweite OAuth-App** nur für Render, mit Callback `https://recap-project-7-to-do.onrender.com/api/auth/callback/github`. Die lokale App behält `http://localhost:5173/api/auth/callback/github`.

**Merke:**
- Ohne `BETTER_AUTH_SECRET` stürzt Better Auth beim Start ab: `You are using the default secret`. Danach meldet Render `No open ports detected`, das ist nur die Folge.
- Die Warnung `Base URL is not set` heißt: `BETTER_AUTH_URL` fehlt.
- Secrets stehen nur in den Render-Einstellungen, nie im Chat, nie im Repo.
- Render baut aus `main`. Neuer Code erscheint erst nach dem Merge.

| Fehler | Richtig |
|---|---|
| Backend stürzt ab: `You are using the default secret` | `BETTER_AUTH_SECRET` in Render setzen |
| Frontend ruft `/api/...` auf der eigenen Adresse auf, dort gibt es kein Backend | Rewrite-Regel auf der Static Site |
| `VITE_API_URL` geändert, aber nicht neu gebaut | neu bauen, Vite liest die Variable beim Build |
| Eine GitHub-App für lokal und Render | zwei Apps, jede mit eigener Callback-URL |

---

## Befehle

| Befehl | Ordner | Zweck |
|---|---|---|
| `npm run dev` | `frontend/` | App auf http://localhost:5173 |
| `npm run dev` | `backend/` | API auf http://localhost:3001 |
| `npm run check` | `frontend/` | Typen prüfen |
| `npm run build` | `frontend/` | Produktions-Build |
| `npm run typecheck` | `backend/` | Typen prüfen |
| `gh issue view <nr>` | Projekt | Issue lesen |
