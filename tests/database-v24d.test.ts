import { test } from "node:test";
import assert from "node:assert/strict";
import { createProject, setCollectionStorage, setDatabase, validateProject, dbTarget } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { dbHttp, dbResult } from "../packages/compiler-react/runtime/db.ts";

test("v2.4d: database steps + live lists compile; client builds the right requests", () => {
  let p = createProject("Board", "typescript");
  p = { ...p, data: { collections: [{ id: "posts", name: "Posts", fields: [{ key: "title", label: "Title", type: "text", required: true }], items: [{ id: "a", title: "Hi" }] } as never] } };
  p = setCollectionStorage(p, "posts", true);
  p = setDatabase(p, { id: "db1", base: "https://wren.example" });
  p.logic.state.push({ key: "rows", type: "list", initial: [] } as never);
  p.logic.actions.push({ id: "load", name: "Load", steps: [{ kind: "dbLoad", collection: "posts", key: "rows", sort: "_created", dir: "desc" }, { kind: "dbAdd", collection: "posts", fields: [{ key: "title", value: "'New'" }] }] } as never);
  const errs = validateProject(p).filter((i) => i.level === "error" && /record|database/i.test(i.message));
  assert.deepEqual(errs, []);
  assert.equal(dbTarget(p)?.slugs.posts, "posts");
  const files = compileReact(p).files;
  assert.match(files["src/logic/actions.ts"]!, /dbCall\(DB, \{ op: "load", collection: "posts"/);
  assert.ok(files["src/runtime/db.ts"]);
  const h = dbHttp(dbTarget(p)!, { op: "load", collection: "posts", query: { mine: true, where: { title: "Hi" }, limit: 5 } }, "tok");
  assert.equal(h.url, "https://wren.example/db/db1/posts?where.title=Hi&limit=5&mine=1");
  assert.equal(h.headers.Authorization, "Bearer tok");
  assert.deepEqual(dbResult({ op: "load", collection: "posts" }, 200, '{"items":[{"id":"1"}]}'), [{ id: "1" }]);
  assert.throws(() => dbResult({ op: "add", collection: "posts", data: {} }, 403, '{"message":"Only signed-in people can add"}'), /Only signed-in/);
  const bad = structuredClone(p); bad.logic.actions[0]!.steps.push({ kind: "dbDelete", collection: "nope", id: "" } as never);
  assert.ok(validateProject(bad).some((i) => /Delete record: pick a collection/.test(i.message)));
});
