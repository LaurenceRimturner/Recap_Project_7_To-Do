# Cheatsheet: Todo-App (Express 5 + MongoDB + React 19 + SWR)

Kurzfassung von `LERNNOTIZEN.md`, mit Fokus auf das **Warum**. Jeder Abschnitt hat die gleiche Form:

- **Was** = der Code oder die Regel
- **Warum** = was ohne diese Zeile passieren würde

## Inhalt

1. [Das große Bild](#1-das-große-bild)
2. [Backend](#2-backend)
3. [Frontend: api.ts](#3-frontend-apits)
4. [SWR](#4-swr)
5. [React-Muster](#5-react-muster)
6. [Fehlerbehandlung](#6-fehlerbehandlung-issue-7)
7. [Filter](#7-filter-issue-9)
8. [Design / CSS](#8-design--css)
9. [Login mit GitHub (OAuth)](#9-login-mit-github-oauth-better-auth)
10. [Typische Fehler](#10-typische-fehler)
11. [Befehle & Prüfliste](#11-befehle--prüfliste)

---

## 1. Das große Bild

```
Browser (React, :5173)
   │  fetch  (nur in frontend/src/api.ts)
   ▼
Express-API (:3001)  ──►  routes/todos.ts  ──►  Mongoose-Modell  ──►  MongoDB
                              │
                              └─ Fehler ──► middleware/errors.ts
```

Ein Klick im Browser wird zu einem `fetch` in `api.ts`, der trifft eine Route, die Route fragt MongoDB über das Modell, und die Antwort läuft den gleichen Weg zurück. Danach lädt SWR die Liste neu und React zeichnet sie neu.

### Wozu gibt es das überhaupt?

Jedes Werkzeug im Stack löst genau ein Problem, das sonst an dir hängen bliebe.

| Werkzeug | Das Problem ohne es | Was es löst |
|---|---|---|
| **Datenbank (MongoDB)** | Daten im Speicher des Servers sind weg, sobald er neu startet | Speichert dauerhaft auf der Festplatte |
| **Backend / API (Express)** | Der Browser darf nicht direkt an die Datenbank (jeder könnte alles lesen, ändern, löschen). Ein Passwort im Frontend-Code wäre für alle sichtbar | Ein Server dazwischen, der entscheidet, **was** erlaubt ist, und die Zugangsdaten für sich behält |
| **Express** | HTTP-Anfragen von Hand aus Rohdaten zu lesen und Antworten zu bauen ist mühsam | Routen (`get`, `post`, ...), `request` und `response` fertig |
| **Mongoose** | MongoDB hat keine Regeln und keine Typen | Schema (Regeln), Modell (Werkzeuge: `find`, `create`, ...) |
| **Frontend (React)** | Seiten von Hand zu aktualisieren (`document.getElementById(...)`) wird bei jeder Änderung unübersichtlich | Du beschreibst, wie die Seite zum aktuellen **State** aussieht. React aktualisiert sie selbst |
| **SWR** | Laden, Fehler, Neuladen, Cache müsstest du selbst mit `useEffect` und mehreren States bauen | Ein Hook mit allem fertig |
| **TypeScript** | Tippfehler und falsche Typen merkst du erst, wenn die App zur Laufzeit abstürzt | Meldet sie schon beim Schreiben |
| **`api-contract.md`** | Frontend und Backend werden getrennt gebaut. Jede Seite rät, was die andere meint | Eine feste Absprache: Pfade, Felder, Codes |
| **`api.ts`** | `fetch`-Details wären über alle Komponenten verstreut | Eine Datei, die mit dem Backend spricht |

### Dateien

| Datei | Aufgabe |
|---|---|
| `backend/src/app.ts` | App bauen: CORS, JSON, Routen, Error-Handler |
| `backend/src/index.ts` | DB verbinden, Port öffnen |
| `backend/src/routes/todos.ts` | Die Routen |
| `backend/src/models/Todo.ts` | Schema, Modell, `toTodo` |
| `backend/src/middleware/errors.ts` | 404- und Fehler-Handler |
| `backend/src/auth.ts` | Better Auth: GitHub-Login, Secrets, Datenbank |
| `backend/src/middleware/auth.ts` | `requireAuth`: 401 ohne Login, sonst `response.locals.userId` |
| `frontend/src/auth-client.ts` | Better-Auth-Client für `useSession`, `signIn`, `signOut` |
| `frontend/src/api.ts` | **Alle** API-Aufrufe |
| `frontend/src/App.tsx` | Liste, Edit, Delete, Filter |
| `frontend/src/components/Form/Form.tsx` | Neues Todo anlegen |
| `docs/api-contract.md` | Der API-Vertrag |

### Die Regeln und ihr Grund

| Regel | Warum |
|---|---|
| Alle `fetch`-Aufrufe nur in `api.ts` | URL, Header und Fehlertexte stehen an einer Stelle. Ändert sich die API, ändert man eine Datei statt jede Komponente |
| Routen rufen das Modell direkt auf | Bei einer so kleinen App wäre eine Zwischenschicht (Service, Repository) nur mehr Code ohne Nutzen |
| Kein `any` | `any` schaltet TypeScript für diese Stelle ab. Genau dort entstehen dann Fehler, die der Type-Check nicht sieht |
| `backend/.env` nie lesen, loggen, committen | Dort stehen die Zugangsdaten zur Datenbank. Was einmal in Git oder in einem Prompt steht, bleibt dort (Historie, Caches) |
| CORS nie ändern, nie `*` | `*` erlaubt jeder Webseite der Welt, deine API im Browser eines Nutzers aufzurufen |
| API ändern → Vertrag im selben Schritt ändern | Ein Vertrag, der nicht stimmt, ist schlimmer als keiner: Frontend und Backend verlassen sich auf ihn |
| Ein Branch pro Issue, nur das tun, was das Issue verlangt | Kleine Änderungen sind einfach zu prüfen, zu mergen und bei Problemen zurückzunehmen |

### Warum CORS überhaupt?

**Wozu gibt es das überhaupt?** Stell dir vor, du bist bei deiner Bank eingeloggt und öffnest in einem anderen Tab eine fremde Webseite. Ohne Schutz könnte deren JavaScript im Hintergrund Anfragen an deine Bank schicken und die Antworten lesen. Darum gilt im Browser die **Same-Origin-Policy**: Eine Seite darf nur Antworten von ihrer **eigenen** Origin lesen. CORS ist die Ausnahme-Regel: Ein Server darf sagen, "diese eine fremde Origin ist okay".

**Was:** `cors({ origin: "http://localhost:5173" })` in `backend/src/app.ts`.

**Warum:** Frontend (`:5173`) und Backend (`:3001`) haben verschiedene **Origins** (der Port gehört dazu). Browser blocken aus Sicherheitsgründen Anfragen an eine fremde Origin, außer der Server erlaubt sie ausdrücklich. Das Backend sagt hier: "Anfragen von `:5173` sind okay." Der Fehler zeigt sich nur im Browser, nicht in Bruno oder `curl`, weil nur Browser diese Regel durchsetzen.

---

## 2. Backend

### Die API

**Wozu gibt es das überhaupt?** Frontend und Backend sind zwei getrennte Programme, die nur über das Netzwerk reden. HTTP ist die gemeinsame Sprache dafür. Eine Anfrage hat immer: **Methode** (was tun?), **Pfad** (mit welcher Ressource?), optional einen **Body** (mit welchen Daten?). Die Antwort hat einen **Statuscode** (hat es geklappt?) und einen Body. Die vier Methoden entsprechen den vier Grundoperationen auf Daten (**CRUD**):

| Operation | HTTP | Bedeutung |
|---|---|---|
| **C**reate | POST | neu anlegen |
| **R**ead | GET | lesen |
| **U**pdate | PUT | ändern |
| **D**elete | DELETE | löschen |

**Wozu `express.json()` und `errors.ts`?** Ein Body kommt als Rohtext an. `express.json()` macht daraus ein Objekt (`request.body`). `errors.ts` fängt alle Fehler an einer Stelle und macht daraus saubere Antworten (404, 400), statt in jeder Route den gleichen Code zu schreiben. Ohne es bekäme der Client bei einem Fehler eine HTML-Fehlerseite statt `{ "error": "..." }`.

| Methode | Pfad | Erfolg | Fehler |
|---|---|---|---|
| GET | `/api/health` | 200 `{ "status": "ok" }` | – |
| GET | `/api/todos` (`?done=true\|false`) | 200 Liste | 401 |
| POST | `/api/todos` | 201 Todo | 400 (Validierung), 401 |
| PUT | `/api/todos/:id` | 200 Todo | 401, 404 |
| DELETE | `/api/todos/:id` | 204 ohne Body | 401, 404 |

Alle `/api/todos`-Routen brauchen einen Login (Abschnitt 9), sonst 401 `{ "error": "Not logged in" }`. Jeder User sieht nur seine eigenen Todos. Das Todo eines anderen ist ein 404.

Fehlerformat immer `{ "error": "..." }`, bei unbekannter `id` genau `Todo not found`.

**Warum diese Codes?** Der Statuscode ist die Antwort auf "hat es geklappt?", bevor das Frontend den Body liest. 201 = "neu angelegt" (nicht nur 200 "okay"), 204 = "geklappt, nichts zurückzugeben", 404 = "gibt es nicht", 400 = "deine Eingabe ist ungültig". Das Frontend prüft `response.ok` und muss nicht raten.

**Warum der genaue Text?** Der Vertrag ist der Deal zwischen Frontend und Backend. Weicht der Text ab, bricht jeder Code, der sich darauf verlässt.

### Schema, Modell, `toTodo`

**Wozu gibt es das überhaupt?** MongoDB speichert alles, was du ihm gibt: ein Todo ohne Titel, `done: "banane"`, beliebige Zusatzfelder. Und es gibt die Daten in seiner eigenen Form zurück (`_id` als Objekt, dazu `__v`), während der Vertrag `id`, `title`, `done` verlangt. Dafür gibt es drei Bausteine:

| Baustein | Aufgabe |
|---|---|
| **Schema** | Die Regeln: Welche Felder, welche Typen, was ist Pflicht? Gilt für jeden, der das Modell nutzt |
| **Modell** | Das Werkzeug: Das Schema allein kann nichts speichern. `model("todos", schema)` macht daraus `find`, `create`, `findByIdAndUpdate`, ... für die Collection `todos` |
| **`toTodo`** | Die Übersetzung nach außen: `_id` → `id` (String), `__v` weg, nur die Vertragsfelder |

Weg eines Todos: Frontend → Route → Schema prüft → MongoDB speichert → `toTodo` übersetzt → Frontend.

**Warum beides, TypeScript und Schema?** TypeScript prüft nur beim Schreiben des Codes. Was zur Laufzeit von außen ankommt (`{ title: 123 }`), prüft nur das Schema.

```ts
export const todoSchema = new Schema<NewTodo>({
  title: { type: String, required: true, trim: true },
  done: { type: Boolean, default: false },
  owner: { type: String, required: true },
});

export const todoModel = model("todos", todoSchema);

export const toTodo = (todo: HydratedDocument<NewTodo>): Todo => {
  return { id: todo._id.toString(), title: todo.title, done: todo.done };
};
```

| Teil | Warum |
|---|---|
| `required: true` | Ein Todo ohne Titel ist sinnlos. Die Datenbank-Schicht lehnt es ab, egal woher die Anfrage kommt |
| `trim: true` | `"   "` und `" Milch "` werden bereinigt. Ein Titel nur aus Leerzeichen zählt dann als leer |
| `default: false` | Ein neues Todo ist nie erledigt. Das Frontend muss `done` beim Anlegen nicht mitschicken |
| `owner` (`required: true`) | Die Id des Users, dem das Todo gehört. Sie kommt aus der Session, nie aus dem Body (Abschnitt 9). `toTodo` sendet sie nicht mit |
| `toTodo` | MongoDB nennt die ID `_id` (ein spezielles Objekt) und hängt `__v` an. Der Vertrag will `id` (String) und sonst nichts. Eine Stelle, die das übersetzt, statt in jeder Route |

### Die vier Routen

**Wozu gibt es das überhaupt?** Eine Route verbindet eine Anfrage (Methode + Pfad) mit Code. Ohne Routen wüsste der Server nicht, was `PUT /api/todos/123` bedeuten soll. Jede Route macht immer dasselbe in der gleichen Reihenfolge: Anfrage lesen → Modell fragen → Antwort mit passendem Statuscode senden.

```ts
todosRouter.use(requireAuth);

// READ
todosRouter.get("/", async (request, response) => {
  const owner = response.locals.userId as string;
  const done = request.query.done;
  const filter: { done?: boolean; owner: string } = { owner };
  // ... done-Filter (Abschnitt 7)
  const todos = await todoModel.find(filter);
  response.json(todos.map(toTodo));
});

// CREATE
todosRouter.post("/", async (request, response) => {
  const owner = response.locals.userId as string;

  const newTodo = await todoModel.create({ ...request.body, owner });
  response.status(201).json(toTodo(newTodo));
});

// UPDATE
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

// DELETE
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

### Warum so, und nicht anders?

| Detail | Warum |
|---|---|
| `await` bei jeder DB-Abfrage | Die Abfrage dauert. Ohne `await` hättest du ein Versprechen (Promise) statt der Daten und `todos.map` bricht |
| `todos.map(toTodo)` | Jedes Dokument wird in die Vertragsform gebracht, bevor es das Backend verlässt |
| `create` statt `new Todo().save()` | Wendet die Schema-Regeln an. Ein leerer Titel löst einen `ValidationError` aus, `errors.ts` macht daraus 400 |
| Kein `try/catch` in den Routen | Express 5 fängt Fehler aus `async`-Routen selbst und gibt sie an den Error-Handler weiter. Ein eigenes `try/catch` wäre doppelte Arbeit |
| `returnDocument: "after"` | Standard ist, das **alte** Dokument zurückzugeben. Das Frontend bekäme dann die Daten von vor der Änderung |
| `runValidators: true` | Validatoren laufen bei Updates **nicht** automatisch. Ohne die Option könnte man per PUT einen leeren Titel speichern |
| `if (!editTodo)` | `findBy…` liefert `null`, wenn es die ID nicht gibt. Das ist der Fall "nicht gefunden", also 404 |
| `return response.status(404)…` | Das `return` beendet die Funktion. Ohne es würde danach noch `toTodo(null)` laufen und abstürzen |
| `.status(204).send()` | 204 heißt "kein Body". `.json(...)` würde trotzdem einen Body senden und verletzt den Vertrag |
| `request.params.id` | Die ID steht in der URL (`/:id`), nicht im Body. Eine Ressource wird über ihre Adresse identifiziert |

### Wie ungültige IDs behandelt werden

- Unbekannte, aber gültig geformte `id`: `findBy…` gibt `null`, die Route antwortet 404.
- Ungültig geformte `id` (`abc`): Mongoose kann sie nicht in eine ObjectId umwandeln und wirft einen `CastError`. `errors.ts` macht daraus ebenfalls 404. Für den Nutzer ist das gleich: "Todo gibt es nicht".
- Zweimal löschen: Beim zweiten Mal gibt es das Todo nicht mehr, also 404.

### Bekannte Lücken (für Issue 8, erst in Bruno testen)

| Lücke | Warum sie entsteht |
|---|---|
| `PUT { "done": true }` ohne `title` ergibt vermutlich 200 statt 400 | Bei Updates prüft Mongoose `required` nur für Felder, die im Update **vorkommen**. Fehlt `title` ganz, gibt es nichts zu prüfen |
| `PUT` mit `done: "abc"` ergibt 404 statt 400 | Mongoose wirft hier auch einen `CastError`, also dieselbe Klasse wie bei einer ungültigen `id`. Der `errorHandler` kann beide nicht unterscheiden |

---

## 3. Frontend: api.ts

### Die vier Funktionen

**Wozu gibt es das überhaupt?**

| Baustein | Wozu |
|---|---|
| **`fetch`** | Der Browser kann Netzwerkanfragen senden. `fetch` ist der eingebaute Weg dafür. Es ist asynchron, weil das Netzwerk dauert und die Seite nicht einfrieren soll |
| **`async` / `await`** | Warten auf eine langsame Antwort, ohne den Rest der App zu blockieren. `await` heißt: "mach hier erst weiter, wenn das Ergebnis da ist" |
| **JSON** | Frontend (JavaScript) und Backend (Node) reden über das Netzwerk, das nur Text überträgt. JSON ist ein Textformat für Objekte, das beide verstehen |
| **`response.ok`** | Zeigt, ob der Statuscode im Bereich 200 bis 299 liegt. Nötig, weil `fetch` nur bei Netzwerkfehlern wirft, nicht bei 404 oder 500 |
| **`throw new Error`** | Gibt die Fehlerbehandlung an den Aufrufer weiter. `api.ts` kennt die UI nicht und soll nicht entscheiden, wie ein Fehler angezeigt wird |
| **Eine Datei `api.ts`** | Ändert sich die URL oder das Format, änderst du eine Stelle |

```ts
export const fetchTodos = async (): Promise<Todo[]> => {
  const response = await fetch(API_URL + "/todos");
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
  if (!response.ok) throw new Error("Todo konnte nicht erstellt werden");
  return response.json();
};

export const editTodo = async (id: string, title: string, done: boolean): Promise<Todo> => {
  const response = await fetch(`${API_URL}/todos/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, done }),
  });
  if (!response.ok) throw new Error("Todo konnte nicht bearbeitet werden");
  return response.json();
};

export const deleteTodo = async (id: string) => {
  const response = await fetch(`${API_URL}/todos/${id}`, { method: "DELETE" });
  if (!response.ok) throw new Error("Todo nicht gefunden");
};
```

### Warum so?

| Detail | Warum |
|---|---|
| `if (!response.ok) throw new Error(...)` | `fetch` wirft bei 404 oder 500 **nicht**. Es wirft nur bei Netzwerkfehlern. Ohne diese Zeile würde die App einen Fehler wie Erfolg behandeln |
| `throw` | Der Fehler soll dort landen, wo der Aufruf steht (`try/catch` im Handler, `error` von SWR). `api.ts` weiß nicht, wie die UI Fehler zeigt |
| `headers: { "Content-Type": "application/json" }` | Sagt dem Server, wie der Body gemeint ist. Ohne den Header liest `express.json()` ihn nicht, `request.body` ist leer |
| `JSON.stringify(...)` | Ein `fetch`-Body ist Text. Ein JS-Objekt würde zu `"[object Object]"` |
| `{ title, done }` beim PUT immer **beide** | PUT **ersetzt** das ganze Todo. Fehlt `done`, wäre der Wert undefiniert |
| `Promise<Todo>` am Rückgabetyp | TypeScript weiß dann in der Komponente, was ankommt, und meldet Tippfehler bei Feldnamen |
| GET und DELETE ohne Body und `Content-Type` | Es gibt nichts zu senden. Bei DELETE steht die `id` in der URL |
| `deleteTodo` ohne `response.json()` | Bei 204 gibt es keinen Body. `response.json()` würde werfen, obwohl das Löschen geklappt hat |
| `deleteTodo` ohne Rückgabetyp | TypeScript erkennt `Promise<void>` selbst. `Promise<Todo>` wäre falsch |
| Backticks mit `${id}` | Nur in Backticks wird `${...}` ersetzt. In normalen Anführungszeichen stünde es wörtlich im Text |

### Das Grundmuster jeder Änderung

```tsx
await apiAufruf(...);   // 1. speichern
await retry();          // 2. Liste neu laden
// 3. erst danach UI aufräumen (Feld leeren, Edit-Modus beenden)
```

**Warum diese Reihenfolge?**
1. Das `await` beim API-Aufruf wartet, bis der Server fertig ist. Ohne `await` läuft `retry()` sofort los, die Liste lädt mit dem alten Stand, und TypeScript meldet das nicht.
2. Erst nach dem Neuladen zeigt die Liste den neuen Stand.
3. UI-Aufräumen (Feld leeren, Edit-Modus beenden) kommt zuletzt. Schlägt Schritt 1 fehl, wird es nie erreicht, und der Nutzer verliert seinen Text nicht.

---

## 4. SWR

```tsx
const { data: todos, error, isLoading, mutate: retry } = useSWR(
  [`todos`, filter],
  ([, currentFilter]) => fetchTodos(currentFilter)
);
```

**Wozu gibt es SWR überhaupt?** Die Daten liegen auf dem Server. Das Frontend zeigt nur eine **Kopie**. Sobald sich etwas ändert (neues Todo, abgehakt), ist die Kopie veraltet, und jemand muss sie neu holen. Dazu kommen Ladezeit und Fehler. Ohne SWR müsstest du `useEffect`, drei `useState`s (Daten, Laden, Fehler) und die Neu-Lade-Logik selbst schreiben. SWR (von "stale-while-revalidate") zeigt die alte Kopie, holt im Hintergrund die neue und tauscht sie aus.

**Wozu der Schlüssel?** SWR muss wissen, **welche** Kopie gemeint ist, um sie zu speichern, wiederzufinden und gezielt neu zu laden.

| Konzept | Was es bedeutet | Warum wichtig |
|---|---|---|
| **Schlüssel** (erster Wert) | Name des Cache-Eintrags | Gleicher Schlüssel = gleiche Daten. Anderer Schlüssel = eigene Anfrage. So hat jeder Filter seinen eigenen Cache |
| **Fetcher** (zweiter Wert) | Funktion, die lädt | Bekommt den Schlüssel übergeben |
| `isLoading`, `error`, `data` | Die drei Zustände | Die UI muss alle drei zeigen können, sonst sieht der Nutzer eine leere Seite |
| `mutate` aus dem Hook | Lädt **diesen** Schlüssel neu | Nach jeder Änderung nötig, sonst zeigt die Liste alte Daten |
| `mutate: retry` | Umbenennen beim Destructuring | Sonst verdeckt es das globale `mutate` aus dem Import |
| Globales `mutate((key) => ...)` | Lädt alle passenden Schlüssel neu | Für Komponenten, die den Filter nicht kennen (`Form.tsx`) |
| `([, currentFilter]) =>` | Array-Destructuring, das Komma überspringt `"todos"` | Bei einem Array-Schlüssel bekommt der Fetcher das **ganze Array**, nicht nur den Filter |

**Warum zwei Arten von `mutate`?** `App.tsx` kennt seinen Schlüssel (`todos` + aktueller Filter), also reicht `retry()`. `Form.tsx` weiß nicht, welcher Filter gerade aktiv ist. Dort lädt eine Matcher-Funktion (`key[0] === "todos"`) alle Todo-Listen neu, egal bei welchem Filter.

---

## 5. React-Muster

### Wozu gibt es das überhaupt?

| Baustein | Das Problem ohne es | Was es löst |
|---|---|---|
| **State (`useState`)** | Normale Variablen verlieren ihren Wert bei jedem Rendern, und eine Änderung lässt die Seite nicht neu zeichnen | State ist ein Wert, den React **merkt** und bei dessen Änderung es die Komponente **neu zeichnet**. So ist die Seite immer eine Funktion des States |
| **Komponente** | Eine riesige Seite ist unübersichtlich und nicht wiederverwendbar | Kleine Bausteine (`Form`, `App`), jeder mit eigener Aufgabe |
| **Props** | Komponenten wären voneinander isoliert | Daten und Funktionen von Eltern an Kinder weitergeben (z. B. `setErrorMessage` an `Form`) |
| **Hooks** (`useState`, `useSWR`) | Funktionen vergessen alles nach dem Aufruf | Geben einer Funktionskomponente ein Gedächtnis. Müssen immer in gleicher Reihenfolge laufen, deshalb **vor** frühen `return`s |
| **`key`** | React weiß bei einer Liste nicht, welcher Eintrag nach einer Änderung welcher ist | Eine stabile Identität pro Element |
| **JSX** | HTML-Strings zusammenzubauen ist fehleranfällig | HTML-ähnliche Schreibweise im JavaScript-Code, mit Prüfung durch TypeScript |

### Kontrolliertes Eingabefeld

**Wozu?** Ein normales `<input>` verwaltet seinen Text selbst, dein Code weiß nichts davon. Willst du ihn prüfen oder leeren, musst du ihn erst auslesen. Kontrolliert heißt: Der State ist die einzige Wahrheit, das Feld zeigt ihn nur.

```tsx
<input type="text" value={newTodoTitle} onChange={(e) => setNewTodoTitle(e.target.value)} />
```

**Warum?** Der State ist die einzige Wahrheit. `value` zeigt den State, `onChange` schreibt jede Eingabe zurück (`e.target.value` ist der neue Text). So kann der Code das Feld jederzeit lesen, prüfen (`trim() === ""`) oder leeren (`setNewTodoTitle("")`).

### Formular

**Wozu `<form>`?** Das HTML-Formular ist der Standardweg für Eingaben. Es bringt Enter-Taste, Absenden und Tastatur-Bedienung kostenlos mit. Das Standardverhalten ("Seite neu laden und Daten an eine URL schicken") stammt aus einer Zeit ohne JavaScript-Apps, darum `preventDefault()`.

```tsx
async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
  e.preventDefault();
  ...
}
<form onSubmit={handleSubmit}>
<button disabled={newTodoTitle.trim() === ""} type="submit">
```

| Detail | Warum |
|---|---|
| `onSubmit` am `<form>` statt `onClick` am Button | Funktioniert auch mit Enter-Taste |
| `e.preventDefault()` | Ein Browser sendet ein Formular standardmäßig ab und lädt die Seite neu. Das würde den React-State zerstören |
| `disabled={... .trim() === ""}` | `trim()` entfernt Leerzeichen, sonst ginge `"   "` durch |

### Edit-Modus: eine `id` statt eines Booleans

**Wozu gibt es den Edit-Modus-State überhaupt?** Die Seite soll zwei Gesichter haben: normal (Titel anzeigen) und bearbeiten (Eingabefeld). React kennt keinen "Modus", es zeichnet nur, was der State vorgibt. Also braucht es einen State, der sagt, **welches** Todo gerade im Edit-Modus ist.

```tsx
const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
const [editingTitle, setEditingTitle] = useState<string>("");
```

| Entscheidung | Warum |
|---|---|
| `string \| null` statt `boolean` | Ein Boolean "wird gerade bearbeitet" gilt für **alle** Todos gleichzeitig. Die `id` sagt, **welches** |
| `editingTodoId === todo.id` | Pro Todo ein Vergleich: Bin ich das, das bearbeitet wird? |
| `editingTitle` getrennt von `newTodoTitle` | Zwei Felder, zwei Zwecke. Ein gemeinsamer State würde sich gegenseitig überschreiben |
| Hooks **vor** den frühen `return`s | React verlangt, dass Hooks bei jedem Render in der gleichen Reihenfolge laufen. Ein `return` davor lässt Hooks manchmal weg |

### Edit / Save / Cancel / Delete

| Button | Was passiert | Warum |
|---|---|---|
| Edit | `setEditingTodoId(todo.id); setEditingTitle(todo.title);` | Id merken, und das Feld mit dem alten Titel füllen, damit man nicht bei null anfängt |
| Save | Leer? `return`. Sonst `editTodo(todo.id, editingTitle, todo.done)`, `retry()`, `setEditingTodoId(null)` | Leerer Titel darf nicht raus. `editingTitle` ist der getippte Text. `todo.done` bleibt, weil PUT beide Felder braucht |
| Cancel | `setEditingTodoId(null)` | Nur den Modus beenden, kein Netzwerkaufruf, nichts ist ja geändert |
| Delete | `await deleteTodo(todo.id); await retry();` | Löschen, dann Liste aktualisieren |

### JSX-Merkregeln

| Regel | Warum |
|---|---|
| `onClick={() => setX(id)}` | `onClick` braucht eine **Funktion**. `onClick={setX(id)}` ruft `setX` sofort beim Rendern auf, das löst neues Rendern aus, das ruft wieder auf: Endlosschleife |
| `key={todo.id}` an jedem Listenelement | React erkennt damit, welches Element welches ist. Ohne Schlüssel gerät es bei Änderungen durcheinander (Eingaben landen im falschen Eintrag) |
| `<>...</>` | Ein Zweig darf nur **ein** Element liefern. Das Fragment gruppiert, ohne ein extra `<div>` ins HTML zu schreiben |
| In `{ }` ist JavaScript | Werte schreibst du direkt (`todo.title`). `${...}` ist nur in Backticks gültig |
| `aria-label` am **Button** | Ein Screenreader liest den Namen des Buttons vor. Ein Icon-Button ohne Label ist für ihn ein stummer Knopf |
| `type="button"` an jedem Button | In einem `<form>` ist jeder Button standardmäßig ein Submit-Button. Nur der echte Submit-Button lässt es weg |
| Nach dem Kopieren `onClick` **und** Label prüfen | Ein kopierter Edit-Button, der "save" heißt, aber noch editiert, ist der häufigste Copy-Paste-Fehler |
| Bedingung laut lesen | `if (editingTitle.trim() === "") return;` = "Wenn der Titel leer ist, brich ab." Wer `!==` schreibt, verwechselt das |

---

## 6. Fehlerbehandlung (Issue 7)

### Wozu gibt es das überhaupt?

Das Netzwerk ist unzuverlässig: Der Server kann aus sein, das WLAN weg, die Antwort ein Fehler. Eine App, die nur den Erfolgsfall kennt, wirkt dann kaputt: nichts passiert, ohne dass der Nutzer weiß, warum. Darum zeigt die App immer einen von vier Zuständen: **Laden**, **Fehler**, **leer**, **Daten**.

| Baustein | Wozu |
|---|---|
| **`try`** | "Versuche das, es kann schiefgehen" |
| **`catch`** | "Wenn es schiefgeht, mach stattdessen das." Ohne es bricht der Handler ab, der Nutzer sieht nichts |
| **`finally`** | "Mach das in jedem Fall" (egal ob Erfolg oder Fehler). Für Aufräumen, z. B. den Button wieder freigeben |
| **Fehler-State** | Eine Meldung muss irgendwo gemerkt werden, damit React sie anzeigt (State = Gedächtnis) |
| **Laden-State** | Zeigt, dass etwas passiert, und verhindert doppelte Klicks |
| **Leer-Meldung** | Eine leere Liste sieht aus wie ein Fehler. Der Text erklärt, dass es normal ist |

### Zwei verschiedene Fehlerarten

| | Ladefehler | Aktionsfehler (Add, Edit, Delete, Checkbox) |
|---|---|---|
| Quelle | `error` von `useSWR` | `try/catch` im Handler |
| Anzeige | ersetzt die Seite (früher `return`) | State `errorMessage` im Haupt-`return` |
| Liste | weg | bleibt sichtbar |
| Button | "Try again" → `retry()` | – |

**Warum zwei Arten?** Beim Ladefehler gibt es **nichts anzuzeigen**, also ersetzt die Fehlermeldung die Seite. Bei einem Aktionsfehler (z. B. Speichern) ist die Liste weiterhin korrekt. Sie zu verstecken würde dem Nutzer Daten wegnehmen, die er noch braucht. Deshalb ist die Meldung ein State im Haupt-`return` und kein frühes `return`.

### Ladefehler

```tsx
if (error)
  return (
    <main>
      <div className="alert alert-danger ..." role="alert">
        failed to load
        <button className="btn btn-sm btn-accent" onClick={() => retry()}>Try again</button>
      </div>
    </main>
  );
```

`retry()` ist das `mutate` des Hooks: Es lädt denselben Schlüssel noch einmal. `role="alert"` lässt Screenreader die Meldung sofort vorlesen.

### Aktionsfehler

```tsx
const [errorMessage, setErrorMessage] = useState("");

try {
  await editTodo(todo.id, editingTitle, todo.done);
  await retry();
  setEditingTodoId(null);
  setErrorMessage("");
} catch {
  setErrorMessage("Todo konnte nicht gespeichert werden. Bitte nochmal versuchen.");
}
```

**Warum die Reihenfolge im `try`?** Wirft `editTodo`, springt das Programm sofort ins `catch`. Alles dahinter im `try` wird übersprungen: der Edit-Modus bleibt an, der getippte Text bleibt stehen, der Nutzer kann es nochmal versuchen. `setEditingTodoId(null)` **vor** dem `await` würde den Text bei einem Fehler wegwerfen.

**Warum `setErrorMessage("")` im Erfolgsfall?** Sonst bliebe eine alte Fehlermeldung stehen, obwohl die nächste Aktion geklappt hat.

### Add mit Sperre gegen Doppelklick

```tsx
const [isSubmitting, setIsSubmitting] = useState(false);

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

<button disabled={newTodoTitle.trim() === "" || isSubmitting === true} type="submit">
```

| Detail | Warum |
|---|---|
| `isSubmitting` | Während der Anfrage läuft, ist der Button gesperrt. Zweiter Klick = kein doppeltes Todo |
| `finally` | Läuft bei Erfolg **und** bei Fehler. Würde man `setIsSubmitting(false)` nur im `try` setzen, bliebe der Button nach einem Fehler für immer gesperrt |
| `setNewTodoTitle("")` im `try` hinter dem `await` | Bei einem Fehler wird es nie erreicht, der Text bleibt (Anforderung aus dem Issue) |
| Form bekommt `setErrorMessage` als Prop | Der State liegt in `App.tsx`, damit die Meldung dort im Haupt-`return` stehen kann |

### Leere Liste (je nach Filter)

```tsx
{todos.length === 0 && (
  <p className="status-line">
    {filter === "all" ? "Noch keine Todos. Erstelle doch eins ඞ"
      : filter === "open" ? "Keine offenen Todos."
      : "Noch nichts erledigt."}
  </p>
)}
```

**Warum drei Texte?** "Erstelle doch eins" ist beim Filter "erledigt" irreführend. Die Meldung soll zum Zustand passen. Der verschachtelte ternäre Operator ist `BEDINGUNG ? A : B`, hier zweimal hintereinander.

### Was eine gute Fehlermeldung ausmacht

- Sie sagt, **was** passiert ist, und **was man tun kann** ("Bitte nochmal versuchen").
- Sie passt zur Aktion. Ein Copy-Paste-Text "nicht gelöscht" beim Speichern verwirrt.
- Ein `catch` ohne Variable reicht, wenn man einen eigenen Text zeigt. Rohe Texte wie `Failed to fetch` sagen einem Nutzer nichts.
- `try/catch` nur um Aufrufe, die fehlschlagen können (`await` auf die API). Um reine State-Änderungen (Stift-Button) bringt es nichts.

---

## 7. Filter (Issue 9)

### Wozu gibt es das überhaupt?

Der Nutzer will nur einen Teil der Daten sehen. Der Pfad `/api/todos` bezeichnet **welche Ressource**. Zusätzliche Wünsche, **wie** sie geliefert werden soll (filtern, sortieren, Seite 2), gehören nicht in den Pfad, sondern in den **Query-String**: `/api/todos?done=true`. Der Server liest ihn mit `request.query`. So bleibt der Pfad gleich, und der Parameter ist optional (ohne ihn kommt alles).

### Backend: String → Boolean

```ts
const done = request.query.done;
const filter: { done?: boolean } = {};
if (done === "true") filter.done = true;
if (done === "false") filter.done = false;
const todos = await todoModel.find(filter);
```

| Detail | Warum |
|---|---|
| `request.query.done` ist ein String oder `undefined` | Alles in einer URL ist Text. `"false"` ist ein nicht leerer String und damit in JS **truthy**. MongoDB würde `"false"` mit dem Boolean `false` nie gleichsetzen |
| Explizit `=== "true"` / `=== "false"` | Jeder andere Wert (`?done=abc`, kein Parameter) bleibt ein leerer Filter und liefert alle Todos |
| `find({})` | Ein leeres Objekt filtert nichts und liefert alles |
| `const filter: { done?: boolean } = {}` | `const filter = {}` hat den Typ `{}`, dort gibt es kein `done`, und `filter.done = true` wäre ein Typfehler. Der Typ muss hinter den Namen |

### Frontend

| Filter in der UI | Query-String |
|---|---|
| `"all"` | nichts |
| `"open"` | `?done=false` |
| `"done"` | `?done=true` |

| Entscheidung | Warum |
|---|---|
| Filtern im **Backend** statt im Frontend | Das Backend liefert nur, was gebraucht wird. Bei vielen Todos ist das weniger Daten. Im Netzwerk-Tab sieht man `?done=false` |
| `filter` im SWR-Schlüssel | Jeder Filter bekommt seine eigene Anfrage und seinen eigenen Cache. Wechselst du den Filter, lädt SWR passend neu |
| `filter`-State **vor** `useSWR` | `useSWR` liest den Wert beim Aufruf. Steht er danach, ist er noch nicht definiert |
| Nach der Schlüssel-Änderung nicht mehr `mutate("todos")` | Der Schlüssel heißt jetzt `["todos", filter]`. `"todos"` trifft keinen Eintrag mehr, es passiert still nichts |

---

## 8. Design / CSS

Cyberpunk-Look mit Bootstrap, Branch `design`. Nur Optik, keine Logik.

### Wozu gibt es das überhaupt?

| Baustein | Das Problem ohne es | Was es löst |
|---|---|---|
| **Bootstrap** | Buttons, Formulare, Abstände, Raster von Hand in CSS bauen kostet viel Zeit und sieht uneinheitlich aus | Fertige Klassen (`btn`, `alert`, `input-group`, `d-flex`) mit einheitlichem Stil |
| **CSS-Variablen (`--ui-yellow`)** | Eine Farbe steht an 30 Stellen, ein neues Gelb heißt 30 Änderungen | Einmal definieren, überall benutzen |
| **`data-bs-theme="dark"`** | Dunkel hieße, jede Bootstrap-Komponente einzeln umzufärben | Ein Attribut, alle Komponenten folgen |
| **Import-Reihenfolge** | CSS ist eine **Kaskade**: Bei gleicher Stärke gewinnt die später geladene Regel | Eigenes CSS zuletzt, damit es Bootstrap überstimmt |
| **`clip-path`** | CSS-Boxen sind rechteckig, `border-radius` rundet nur | Schneidet eine beliebige Form aus, hier die schrägen Ecken |
| **`:has(...)`** | Ein Elternelement konnte nicht auf den Zustand seiner Kinder reagieren, man brauchte JavaScript oder eine extra Klasse | Wählt ein Element danach aus, **was es enthält** |
| **`counter`** | Nummern in HTML zu schreiben heißt, sie bei jeder Änderung nachzuziehen | CSS zählt selbst |
| **`focus-visible`** | Ohne sichtbaren Fokus weiß man per Tastatur nicht, wo man ist | Zeigt den Fokus nur bei Tastaturbedienung |
| **`visually-hidden`** | `display: none` versteckt auch vor Screenreadern und Tastatur | Unsichtbar, aber weiter bedienbar |
| **`prefers-reduced-motion`** | Animationen können Menschen mit Bewegungsempfindlichkeit schaden | Respektiert die Systemeinstellung |
| **`@media` (Breakpoints)** | Ein festes 3-Spalten-Layout passt nicht auf ein Handy | Das Layout passt sich der Breite an |

### Setup

```bash
cd frontend
npm i bootstrap @fontsource/jetbrains-mono
```

```html
<html lang="en" data-bs-theme="dark">
```

```tsx
import "bootstrap/dist/css/bootstrap.min.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import App from "./App";
import "./styles.css";
```

| Detail | Warum |
|---|---|
| `data-bs-theme="dark"` am `<html>` | Ein Attribut schaltet alle Bootstrap-Komponenten auf dunkel. Kein einzelnes Umfärben nötig |
| Bootstrap **vor** `styles.css` importieren | Bei gleicher Spezifität gewinnt die später geladene Regel. Kommt Bootstrap zuletzt, überschreibt es deine Regeln |
| `@fontsource` statt Google-Fonts-Link | Die Schrift wird mit der App ausgeliefert, kein externer Server nötig |
| Bootstrap-Variablen überschreiben statt `!important` | Bootstrap baut auf CSS-Variablen auf. Wer sie ändert, arbeitet mit dem System statt dagegen. `!important` wird schnell unwartbar |
| Eigene `btn-accent`-Klasse setzt nur `--bs-btn-*`-Variablen | Bootstrap bleibt intakt, Hover und Fokus funktionieren weiter |
| Farbe vom Button, nicht vom Icon | Eine Quelle für die Farbe. Ein Inline-`color="red"` am Icon überschreibt später das Theme |

### Farben

| Variable | Wert | Einsatz |
|---|---|---|
| `--ui-bg` | `#050505` | Hintergrund |
| `--ui-panel` | `#111112` | Karten |
| `--ui-yellow` | `#fcee09` | Marke, Kopfzeile, Fokus |
| `--ui-cyan` | `#02d7f2` | Zweitaktionen, Nummern |
| `--ui-red` | `#ff003c` | Löschen, Fehler, erledigt |

**Warum Variablen in `:root`?** Eine Farbe wird an einer Stelle definiert und überall benutzt. Ein neues Gelb ist eine Zeile.

**Warum nur eine Akzentfarbe, kein Glow, keine Schatten?** Minimalistisch heißt: wenige Mittel, klare Wirkung. Jedes zusätzliche Element lenkt vom Titel ab, und der ist das Wichtigste auf der Karte.

### Techniken und ihr Grund

| Effekt | Technik | Warum so |
|---|---|---|
| Abgeschnittene Ecken | `clip-path: polygon(...)` mit `--cut: 8px` | CSS kennt keine diagonalen Ecken. Mit der Variable lässt sich die Größe zentral ändern |
| Kein Rahmen an Buttons und Zeilen | Füllung + linke Kante | `clip-path` schneidet auch Rahmen an der Ecke ab, sie sähen kaputt aus |
| Karte = Checkbox | Input mit `visually-hidden`, `::after` des Labels mit `position: absolute; inset: 0` | Ein Klick irgendwo auf der Karte schaltet um. Das Input bleibt im Markup, damit Tastatur und Screenreader funktionieren |
| Elternelement `position: relative` | – | Sonst richtet sich `absolute` am falschen Vorfahren aus und deckt mehr als die Karte ab |
| Buttons mit `position: relative; z-index: 1` | – | Sonst liegt das Label über ihnen und schluckt die Klicks |
| Erledigt-Kreuz | zwei `linear-gradient`s (`to top right`, `to bottom right`), ausgelöst mit `:has(.todo-title.done)` | Das Elternelement kann auf den Zustand des Kindes reagieren, ohne extra Klasse im JS |
| Tastatur-Fokus | `:has(input:focus-visible)` mit gelbem Innenrahmen | Ein normaler `outline` wird vom `clip-path` abgeschnitten. Ohne sichtbaren Fokus ist die Seite per Tastatur nicht bedienbar |
| Nummern an den Karten | `counter-reset` an der Liste, `counter-increment` + `::before` am Eintrag | Nummerierung ohne zusätzliches Markup und ohne JS |
| Blinkender Cursor `_` | aus bei `prefers-reduced-motion` | Menschen, die Animationen am System abgeschaltet haben, sollen keine bekommen |
| Raster | `grid-template-columns: repeat(3, 1fr)`, unter 768px 2, unter 480px 1 Spalte | Auf dem Handy bliebe sonst jede Karte zu schmal |
| Buttons unten in der Karte | `margin-top: auto` | Schiebt sie ans Ende, egal wie lang der Titel ist, sodass alle Karten gleich aussehen |
| Titel weiß, fett, 1.125rem, Nummer klein, Kreuz 30 % Deckkraft | – | Lesbarkeit: Der Titel ist das Wichtigste, alles andere ordnet sich unter |

### Prüfen

`npm run check` und `npm run build` prüfen keine Optik. Aussehen, Fokus und schmale Breite (~375px) sieht nur der Browser.

---

## 9. Login mit GitHub (OAuth, Better Auth)

### Wozu gibt es das überhaupt?

Das Backend muss wissen, **wer** anfragt, sonst kann es nicht entscheiden, wem Daten gehören. Passwörter selbst zu speichern ist riskant und viel Arbeit: Ein Leck der Datenbank wäre ein Leck aller Passwörter. Mit **OAuth** prüft GitHub die Identität, deine App bekommt nur das Ergebnis und sieht nie ein Passwort. **Better Auth** übernimmt den Ablauf (Weiterleitung, Rückkehr, Cookie, Session).

| Begriff | Bedeutung | Bei dir |
|---|---|---|
| **OAuth** | Ein Standard, bei dem ein Dienst (GitHub) für eine andere App bestätigt, wer der User ist | "Login with GitHub" |
| **Client** | Die App, die den Login haben will | Frontend und Backend zusammen |
| **Authentifizierung** | **Wer** bist du? | GitHub-Login und Session |
| **Autorisierung** | **Was** darfst du? | `owner` und der Filter `{ _id, owner }` |
| **Session** | Das Backend merkt sich: "diese Anfrage gehört zu User X" | Cookie `better-auth.session_token` |
| **Cookie** | Ein kleiner Text, den der Browser bei **jeder** Anfrage an dieselbe Adresse mitschickt | trägt die Session |

### Der Ablauf (Authorization Code Flow)

```
Browser                    Dein Backend                 GitHub
   │  1. Klick "Login"          │                          │
   │ ───────────────────────────┼────────────────────────► │  (Client-ID, Callback-URL, state)
   │  2. User meldet sich an und erlaubt den Zugriff       │
   │ ◄──────────────────────────┼───────────────────────── │
   │  3. Weiterleitung an /api/auth/callback/github?code=...&state=...
   │ ──────────────────────────►│                          │
   │                            │  4. code + Client Secret │
   │                            │ ────────────────────────►│
   │                            │  5. Token, dann Profil   │
   │                            │ ◄────────────────────────│
   │  6. Cookie gesetzt, zurück auf "/"                    │
   │ ◄──────────────────────────│                          │
   │  7. Jede Anfrage trägt das Cookie → requireAuth → userId
```

| Schritt | Warum so |
|---|---|
| Der Browser bekommt nur einen **Code**, kein Token | Der Code läuft durch die Adressleiste und ist ohne das Client Secret wertlos. Das Token bleibt im Backend |
| Der Tausch Code gegen Token passiert **Server zu Server** | Nur dort steht das Client Secret. Wer es hat, kann sich als deine App ausgeben |
| `state` (Zufallswert) kommt unverändert zurück | Schützt davor, dass jemand dem Browser einen fremden Login-Rücksprung unterschiebt (CSRF) |
| Die Callback-URL muss bei GitHub **exakt** stimmen | Sonst schickt GitHub den Code nicht dorthin zurück, der Login bricht ab |

### Drei Secrets, nicht verwechseln

| Variable | Wofür | Warum nur im Backend |
|---|---|---|
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Beweisen GitHub, dass das deine App ist | Das Secret ist das Passwort deiner App |
| `BETTER_AUTH_SECRET` | Signiert das **eigene** Session-Cookie. Hat mit GitHub nichts zu tun | Wer es kennt, kann sich Cookies selbst ausstellen |
| `MONGODB_URI` | Zugang zur Datenbank | Voller Zugriff auf alle Daten |
| `BETTER_AUTH_URL` | Adresse, unter der der Login erreichbar ist (kein Geheimnis) | Daraus baut Better Auth die Rücksprung-Adressen |

### Backend

```ts
// auth.ts
const client = new MongoClient(process.env.MONGODB_URI as string);
export const db = client.db();

export const auth = betterAuth({
  database: mongodbAdapter(db),
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  socialProviders: { github: { clientId: ..., clientSecret: ... } },
});

// app.ts
app.all("/api/auth/*splat", toNodeHandler(auth));
app.use(express.json());

// middleware/auth.ts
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

| Detail | Warum |
|---|---|
| `database: mongodbAdapter(db)` (Challenge 1) | Better Auth legt `user`, `account`, `session`, `verification` in MongoDB ab. Ohne Adapter steckt der Login nur im Cookie, und der Server vergisst seine Nutzer beim Neustart. Todos bleiben bei Mongoose, beide nutzen dieselbe Datenbank |
| `import "./env"` als **erster** Import in `index.ts` | `auth.ts` liest `process.env` beim Import. ES-Module laufen in Importreihenfolge. Wird die `.env` später geladen, sind die Werte `undefined`: "OAuth provider requires clientId" |
| `as string` an `clientId` | Beruhigt nur TypeScript. Fehlt die Variable, ist sie zur Laufzeit trotzdem leer |
| Handler **vor** `express.json()` | Better Auth liest den Body selbst. Hat `express.json()` ihn schon verbraucht, fehlt er |
| `getSession({ headers: fromNodeHeaders(request.headers) })` | Das Cookie steht in den Headern. Ohne sie sieht Better Auth keine Session |
| `401` mit `{ "error": "Not logged in" }` | Gleiches Fehlerformat wie die restliche API. 401 heißt "nicht eingeloggt" |
| `response.locals.userId` | `requireAuth` läuft **vor** der Route. In `locals` legt eine Middleware Daten für die nachfolgenden Handler ab |
| `next()` | Ohne den Aufruf bleibt die Anfrage in der Middleware hängen |
| Geheimnisse nur in `backend/.env` | `.gitignore` hält sie aus Git. Nie in Code, Prompt oder Commit |

### Eigene Todos pro User (Challenge 2)

**Wozu?** Login allein ändert nichts: Ohne Besitzer sieht jeder alle Todos. Jetzt hat jedes Todo ein Feld `owner` mit der User-Id.

```ts
// models/Todo.ts
owner: { type: String, required: true },

// routes/todos.ts
todosRouter.use(requireAuth);

todosRouter.get("/", async (request, response) => {
  const owner = response.locals.userId as string;
  const done = request.query.done;
  const filter: { done?: boolean; owner: string } = { owner };
  // ... done-Filter
  const todos = await todoModel.find(filter);
  response.json(todos.map(toTodo));
});

// POST:   todoModel.create({ ...request.body, owner })
// PUT:    todoModel.findOneAndUpdate({ _id: request.params.id, owner }, { title, done }, { ... })
// DELETE: todoModel.findOneAndDelete({ _id: request.params.id, owner })
```

| Detail | Warum |
|---|---|
| `todosRouter.use(requireAuth)` **vor** allen Routen | Express arbeitet von oben nach unten. Was darunter steht, ist geschützt, was darüber steht, ist offen |
| `owner` nur aus `response.locals.userId` | Der Body kommt vom Client und kann alles enthalten. Die Session ist die einzige vertrauenswürdige Quelle |
| POST: `{ ...request.body, owner }`, `owner` **hinter** dem Body | Ein falsches `owner` im Body wird überschrieben |
| PUT: nur `title` und `done` herausnehmen | Der ganze Body würde auch `owner` ändern. Ein User könnte sein Todo einer fremden Id schenken |
| Filter `{ _id, owner }` bei PUT und DELETE | Ein fremdes Todo wird nicht gefunden (`null`), das bestehende `if (!editTodo)` liefert 404 |
| `toTodo` sendet `owner` nicht | Der Vertrag nennt nur `id`, `title`, `done`. Die Id eines Users geht den Client nichts an |
| **404 statt 403** bei fremdem Todo | 403 verrät, dass es das Todo gibt. Damit könnte man Ids ausprobieren. 404 sieht aus wie eine unbekannte Id |
| Alte Todos ohne `owner` | Sie liegen weiter in der Datenbank, passen aber auf keinen Filter und erscheinen nirgends |

### Frontend

| Baustein | Warum |
|---|---|
| `proxy: { "/api": "http://localhost:3001" }` | Alle Aufrufe gehen über Vites eigene Origin (5173). Dann schickt der Browser das Cookie mit, und es braucht kein CORS. Ohne Proxy antwortet Vite mit `index.html` (Status 200) und `session` ist nie `null` |
| `API_URL = import.meta.env.VITE_API_URL ?? "/api"` | Auch die Todos gehen über den Proxy. Bei einer **anderen** Origin (`localhost:3001`) schickt `fetch` das Cookie nicht mit, das Backend antwortet 401, die Seite zeigt "failed to load" |
| `VITE_API_URL` in `frontend/.env` | Überschreibt den Standardwert. Steht dort noch `http://localhost:3001/api`, gilt die alte Adresse. Vite liest die Datei nur beim Start |
| `createAuthClient()` ohne `baseURL` | Ruft `/api/auth/...` auf dem Frontend-Origin auf, der Proxy leitet weiter |
| `useSession()` → `data`, `isPending` | `data` ist `null` ohne Login. Erst `isPending` prüfen, sonst blitzt kurz der Login-Screen |
| `useSWR(session ? [`todos`, filter] : null, ...)` | Ist der Schlüssel `null`, lädt SWR nichts. So gibt es ohne Login keinen 401-Fehler im Hintergrund |
| `<h1 className="status-line">Log in with GitHub to see your todos.</h1>` | Ausgeloggt weiß der Nutzer, was zu tun ist |
| `h1.status-line` in `styles.css` | `.status-line` färbt cyan, der `<h1>` ist gelb: cyan auf gelb ist kaum lesbar. Die Regel macht die Schrift schwarz und schaltet den blinkenden Cursor aus |
| `signIn.social({ provider: "github", callbackURL: "/" })` | Schickt den Browser zu GitHub und danach zurück zur App |
| `signOut()` + `setMe(null)` | Die Session wird beendet, die alte Antwort von "Who am I?" soll nicht stehen bleiben |
| Frühe `return`s: `isPending`, `!session` | Wie bei Ladefehlern (Abschnitt 6): ein Bildschirm pro Zustand |

### Login auf Render (Frontend und Backend getrennt)

**Wozu die Extra-Schritte?** Auf Render haben Frontend und Backend zwei eigene Adressen. Ein Cookie der einen Adresse wird bei Aufrufen an die andere nicht mitgeschickt, und der Vite-Proxy fehlt. Eine **Rewrite-Regel** baut den Proxy nach: Für den Browser gibt es nur eine Adresse.

| Einstellung | Warum |
|---|---|
| Static Site, Rewrite `/api/*` auf `https://<backend>.onrender.com/api/*` (**Rewrite**, nicht Redirect) | Ein Redirect schickt den Browser zur anderen Adresse, dann fehlt das Cookie wieder. Ein Rewrite leitet serverseitig weiter |
| Frontend: `VITE_API_URL=/api`, danach **neu bauen** | Vite liest die Variable beim Build, nicht zur Laufzeit |
| Backend: `BETTER_AUTH_URL` = Adresse des **Frontends** | Der Browser ruft den Login über das Frontend auf, daraus baut Better Auth die Rücksprung-Adressen |
| Backend: `BETTER_AUTH_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `MONGODB_URI` | Die `.env` liegt nicht in Git und damit nicht auf Render. Ohne `BETTER_AUTH_SECRET` stürzt Better Auth beim Start ab: `You are using the default secret` |
| Zweite GitHub OAuth-App, Callback `https://<frontend>.onrender.com/api/auth/callback/github` | Eine App hat eine Callback-URL. Mit zwei Apps laufen lokal und Render gleichzeitig, jede mit eigener Client-ID und eigenem Secret |
| Neuer Wert für `BETTER_AUTH_SECRET` auf Render | Produktion und lokal bekommen verschiedene Secrets. Ein Leck des einen trifft nicht das andere |

Folgemeldungen vom Absturz: `No open ports detected` heißt nur, dass der Server gar nicht erst gestartet ist. `Base URL is not set` heißt: `BETTER_AUTH_URL` fehlt.

### Prüfen

1. Netzwerk-Tab: `get-session` geht an die Adresse der Seite und liefert `null` oder ein Objekt, **kein HTML**.
2. Ausgeloggt: "Log in with GitHub to see your todos." Bruno ohne Cookie: `GET /api/todos` ergibt 401.
3. User A loggt sich ein, legt A1 und A2 an. User B loggt sich ein, sieht nur seine eigenen Todos.
4. Compass, Collection `todos`: jedes neue Todo hat ein `owner`, bei A und B verschieden.
5. Mit Mongo-Adapter: Backend neu starten, aus- und einloggen. In `user` bleibt **ein** Dokument für dich.

> **Offen:** Der Test mit zwei Usern (Punkte 3 und 4) ist noch nicht gemacht. `.env.example` nennt die neuen Variablen noch nicht.

---

## 10. Typische Fehler

| Fehler | Richtig | Warum |
|---|---|---|
| `todo.title` im PUT beim Speichern | `editingTitle` | Sonst wird der alte Titel gesendet, die Änderung geht verloren. Beide sind `string`, TypeScript sieht keinen Fehler |
| `if (editingTitle.trim() !== "") return;` | `=== ""` | Umgekehrte Bedingung: bricht ab, wenn der Titel **gültig** ist |
| `onClick={setX(id)}` | `onClick={() => setX(id)}` | Sonst läuft es beim Rendern und erzeugt eine Endlosschleife |
| Fehlermeldung (`:void()`) als Code übernommen | Meldung lesen, verstehen, Ursache beheben | Eine Meldung beschreibt den Fehler, sie ist kein Code |
| Edit-Button kopiert, `onClick`/Label nicht angepasst | Nach dem Kopieren beides prüfen | Sonst tut "Save" dasselbe wie "Edit" |
| `status(204).json(...)` | `status(204).send()` | 204 hat keinen Body |
| `deleteTodo` aus `editTodo` kopiert (Typ, Body, `response.json()`, Text) | Typ, Body, Rückgabe, Fehlertext anpassen | `response.json()` bei 204 wirft trotz erfolgreichem Löschen |
| Variable umbenannt, eine Stelle vergessen | `npm run typecheck` | Der Type-Check findet vergessene Stellen |
| `deleteTodo(todo.id);` ohne `await` | `await deleteTodo(todo.id);` | Sonst lädt die Liste, bevor gelöscht ist |
| `const filter = {done? :Boolean} = {}` | `const filter: { done?: boolean } = {};` | Typ gehört hinter den Namen, nach einem Doppelpunkt |
| `useSWR(["todos", filter], fetchTodos)` | `([, currentFilter]) => fetchTodos(currentFilter)` | Der Fetcher bekommt das ganze Array. Der Type-Check merkt es nicht |
| `mutate("todos")` nach Schlüssel-Änderung | `retry()` bzw. Matcher-Funktion | Der Schlüssel `"todos"` existiert nicht mehr |
| `setErrorMessage(instanceof Error.message)` | `fehler instanceof Error` | `instanceof` braucht links einen Wert |
| `err.message` außerhalb von `if (err instanceof Error)` | Eigenen Text nehmen | Die Typprüfung gilt nur im `if`-Block |
| Meldung als frühes `return` | Meldung im Haupt-`return` | Sonst verschwindet die Liste |
| Text "nicht gelöscht" beim Speichern | Meldung passend zur Aktion | Copy-Paste |
| Delete-Button beim Aufräumen in den Edit-Zweig gerutscht | Bewusst entscheiden, in welchem Zweig er steht | Das Issue will einen Button an jedem Todo |
| `lucide` installiert | `lucide-react`, im Ordner `frontend/` | `lucide` ist die Vanilla-Variante, für React gibt es ein eigenes Paket |
| Kein Proxy in `vite.config.ts`: `get-session` liefert HTML | `proxy: { "/api": "http://localhost:3001" }` | Vite antwortet mit `index.html` (200), `session` ist nie `null` |
| `fetch("/todos")` ohne `/api` und ohne `API_URL` | `fetch("/api/todos")` oder `API_URL + "/todos"` | Der Proxy greift nur bei Pfaden mit `/api`, sonst antwortet Vite |
| `.env` erst in `db.ts` geladen | `import "./env"` als erster Import | `auth.ts` liest `process.env` beim Import, sonst: "OAuth provider requires clientId" |
| `use(requireAuth)` steht **nach** dem GET | Vor **allen** Routen | Express arbeitet von oben nach unten, die Route darüber bleibt offen |
| Schema-Variable in `owner` umbenannt | `owner` ist ein **Feld** im Schema, wie `title` | Sonst gibt es kein Besitzer-Feld und das Schema heißt falsch |
| Bei `findOneAndUpdate` den Body gelöscht | Drei Argumente: Filter, Änderung, Optionen | Die Optionen rutschen an die Stelle der Änderung, nichts wird geändert. Der Type-Check merkt es nicht |
| `request.body as NewTodo` in die Klammern des Filters geschrieben | Eigenes zweites Argument | Der Typecheck meldet `',' expected` |
| `response.body` statt `request.body` | `request.body` | Der Body kommt mit der Anfrage, nicht mit der Antwort |
| Ganzer Body im PUT | Nur `title` und `done` | Sonst kann ein User `owner` ändern und sein Todo verschenken |
| `owner` aus `request.body` übernommen | Aus `response.locals.userId` | Der Client kann den Body fälschen, die Session nicht |
| 403 statt 404 bei fremdem Todo | 404 | 403 verrät, dass es die Id gibt |
| Todos "konnten nicht geladen werden": `fetch` direkt an `localhost:3001` | `API_URL` auf `/api`, über den Proxy | Bei einer anderen Origin schickt `fetch` das Cookie nicht mit, das Backend antwortet 401 |
| `VITE_API_URL=http://localhost:3001/api` in `frontend/.env` | Auf `/api` setzen, Frontend neu starten | Die `.env` überschreibt den Standardwert, Vite liest sie nur beim Start |
| Hinweistext cyan auf gelbem `<h1>` | Regel `h1.status-line` mit schwarzer Schrift | Kaum lesbar |
| Render: `You are using the default secret` | `BETTER_AUTH_SECRET` in Render setzen | Die `.env` liegt nicht in Git. Better Auth startet nicht ohne eigenes Secret |
| Render: Frontend ruft `/api/...` auf der eigenen Adresse auf | Rewrite `/api/*` auf das Backend | Auf der Static Site gibt es kein Backend und keinen Proxy |
| `VITE_API_URL` geändert, aber nicht neu gebaut | Neu bauen (Clear build cache & deploy) | Vite liest die Variable beim Build |
| Eine GitHub-App für lokal und Render | Zwei Apps mit je eigener Callback-URL | Eine App hat nur eine Callback-URL |

> **Merke:** `npm run check` prüft nur Typen. Alles, was gleiche Typen vertauscht (`string` für `string`), findet nur der Test im Browser.

---

## 11. Befehle & Prüfliste

### Wozu gibt es das überhaupt?

| Baustein | Das Problem ohne es | Was es löst |
|---|---|---|
| **`npm`, `package.json`** | Du müsstest jede Bibliothek von Hand herunterladen und Versionen verwalten | Listet alle Abhängigkeiten, `npm i` holt sie |
| **Zwei Projekte (`backend/`, `frontend/`)** | Beide laufen getrennt, mit eigenen Abhängigkeiten und Ports | Je ein `package.json`, je ein `npm run dev` |
| **`npm run dev`** | Starten mit Neustart bei jeder Änderung von Hand | Startet den Dev-Server mit automatischem Neuladen |
| **`.env`** | Zugangsdaten im Code landen in Git, und damit bei jedem, der das Repo sieht | Geheimnisse liegen außerhalb des Codes, `.gitignore` hält sie aus Git |
| **`.env.example`** | Andere wissen nicht, welche Variablen sie setzen müssen | Zeigt die Namen mit Platzhaltern, ohne Geheimnisse |
| **`typecheck` / `check`** | Typfehler fallen erst zur Laufzeit auf | Prüft den ganzen Code, ohne die App zu starten |
| **`build`** | Der Dev-Server ist nicht für die Auslieferung gedacht | Erzeugt kleine, optimierte Dateien für echte Server |
| **Bruno** | Zum Testen der API bräuchtest du ein fertiges Frontend, und Fehler dort verfälschen das Ergebnis | Sendet Anfragen direkt an die API und zeigt die rohe Antwort |
| **`gh`** | Issues stehen im Browser | Issues und PRs im Terminal |

| Befehl | Ordner | Zweck |
|---|---|---|
| `npm run dev` | `frontend/` | App auf http://localhost:5173 |
| `npm run dev` | `backend/` | API auf http://localhost:3001 |
| `npm run check` | `frontend/` | Typen prüfen |
| `npm run build` | `frontend/` | Produktions-Build |
| `npm run typecheck` | `backend/` | Typen prüfen |
| `gh issue view <nr>` | Projekt | Issue lesen |

### Setup (Issue 1)

1. MongoDB-Datenbank `todos` anlegen.
2. `backend/.env` aus `.env.example` erstellen, `MONGODB_URI` eintragen (Warum `.env.example`? Es zeigt, welche Variablen es gibt, ohne Geheimnisse zu enthalten).
3. `npm i` in `backend/` und `frontend/` (zwei getrennte Projekte, zwei `package.json`).
4. In zwei Terminals `npm run dev` (der Befehl läuft ewig, darum zwei Terminals).
5. Prüfen: `GET /api/health` ergibt `{ "status": "ok" }`, der Browser zeigt "Todos".

### Hand Over (Issue 8, noch offen)

**Ziel:** Jemand anderes kann das Projekt von einem frischen Clone starten und darauf aufbauen.

- [ ] `README.md`: Start von einem frischen Clone, URLs, 2–3 Sätze zum späteren Besitzer pro Todo (User)
- [ ] `docs/api-contract.md` stimmt mit der API überein (jedes Beispiel in Bruno prüfen)
- [ ] `backend/.env.example` listet jede Variable mit Platzhaltern, kein Passwort im Repo oder in der Historie
- [ ] Saubere Struktur: kein toter Code, keine ungenutzten Dateien, Beispielkommentare (`// Issue 2: ...`) entfernt
- [ ] `typecheck`, `check`, `build` laufen ohne Fehler
- [ ] Jede Story funktioniert im Browser

### Test-Routine nach jeder Änderung

| Test | Warum |
|---|---|
| **Bruno:** Erfolgsfall, dieselbe Anfrage nochmal (404), ungültige `id` (404) | Prüft die API ohne Frontend, also unabhängig von dessen Fehlern |
| **Browser:** Aktion ausführen, dann Reload | Prüft, dass es wirklich in der Datenbank steht und nicht nur im State |
| **Fehlerfall:** Backend stoppen, Aktion ausführen, Meldung prüfen, Backend starten, "Try again" | Fehlerzustände zeigen sich nur, wenn man sie herbeiführt |
