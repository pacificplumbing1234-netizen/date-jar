// City requests ("Not here yet" on the city sheet): only a cleaned city name is kept.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cityKey, cleanCity, memoryRequests } from "./requests";

test("a typed city is cleaned to a place name, and junk is refused", () => {
  assert.equal(cleanCity("  Chico,   CA "), "Chico, CA");
  assert.equal(cleanCity("San Luis Obispo <script>"), "San Luis Obispo script");
  assert.equal(cleanCity("Coeur d'Alene"), "Coeur d'Alene");
  assert.equal(cleanCity("Paso Robles 93446"), "Paso Robles");
  assert.equal(cleanCity("12345"), null);
  assert.equal(cleanCity(""), null);
  assert.equal(cleanCity(42), null);
  assert.ok((cleanCity("a".repeat(200)) ?? "").length <= 60);
});

test("one town is one request however it was typed", () => {
  assert.equal(cityKey("Chico, CA"), cityKey("chico ca."));
  assert.equal(cityKey("San José"), cityKey("san jose"));
  assert.notEqual(cityKey("Chico"), cityKey("Redding"));
});

test("requests are counted, passed on once, and come back only when asked again", async () => {
  const store = memoryRequests();
  await store.add("Chico, CA");
  await store.add("chico ca");
  await store.add("Eureka");
  const first = await store.unsent();
  assert.deepEqual(first.map((r) => [r.city, r.n]), [["Chico, CA", 2], ["Eureka", 1]]);
  await store.markSent(first.map((r) => r.key));
  assert.equal((await store.unsent()).length, 0);
  await new Promise((r) => setTimeout(r, 5));
  await store.add("Eureka");
  assert.deepEqual((await store.unsent()).map((r) => [r.city, r.n]), [["Eureka", 2]]);
});

test("the address takes a city and nothing else, and slows a caller who keeps asking", async () => {
  process.env.JAR_STORE = "memory";
  const { POST } = await import("../app/api/city/route");
  const ask = (body: unknown, ip = "203.0.113.9") =>
    POST(new Request("http://localhost/api/city", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(body) }));
  const ok = await ask({ city: "Eureka, CA", name: "kept nowhere" });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true, city: "Eureka, CA" });
  assert.equal((await ask({ city: "!!" })).status, 400);
  const statuses: number[] = [];
  for (let i = 0; i < 6; i++) statuses.push((await ask({ city: "Arcata" }, "198.51.100.7")).status);
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 200]);
  assert.equal((await ask({ city: "Arcata" }, "198.51.100.7")).status, 429);
});
