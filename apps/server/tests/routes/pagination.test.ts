import assert from "node:assert/strict";
import { test } from "node:test";
import { ListUsersQuerySchema } from "../../src/routes/user/user.schemas";
import { ListRolesQuerySchema } from "../../src/routes/role/role.schemas";
import {
  OnlineListQuerySchema,
  LoginListQuerySchema,
  SystemListQuerySchema
} from "../../src/routes/monitor/monitor.schemas";

for (const schema of [
  ListUsersQuerySchema,
  ListRolesQuerySchema,
  OnlineListQuerySchema,
  LoginListQuerySchema,
  SystemListQuerySchema
]) {
  test(`list pagination ${[ListUsersQuerySchema, ListRolesQuerySchema, OnlineListQuerySchema, LoginListQuerySchema, SystemListQuerySchema].indexOf(schema)} enforces the shared boundary`, () => {
    assert.equal(schema.parse({}).pageSize, 10);
    assert.equal(schema.parse({ pageSize: "200", pageNum: "2" }).pageSize, 200);
    for (const pageSize of ["201", "100000", "0", "-1", "1.5", "bad"]) {
      assert.equal(schema.safeParse({ pageSize }).success, false);
    }
    assert.equal(schema.safeParse({ pageNum: "0" }).success, false);
  });
}
