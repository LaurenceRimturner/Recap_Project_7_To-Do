import { Router } from "express";
import { todoModel, toTodo } from "../models/Todo";
import { NewTodo } from "../types";
import { requireAuth } from "../middleware/auth";

export const todosRouter = Router();

// Issue 2: add the routes here. The router is already mounted on /api/todos in app.ts.
//
// GET    /api/todos       -> 200 with the list of todos
// POST   /api/todos       -> 201 with the new todo
// PUT    /api/todos/:id   -> 200 with the updated todo, 404 for an unknown id
// DELETE /api/todos/:id   -> 204 without a body, 404 for an unknown id
//
// The contract is in docs/api-contract.md at the root of the project.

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
