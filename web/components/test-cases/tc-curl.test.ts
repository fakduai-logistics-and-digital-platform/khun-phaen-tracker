import { describe, expect, it } from "vitest";
import { parseCurl, shellWords } from "./tc-curl";

describe("parseCurl", () => {
  it("reads a Chrome Copy as cURL (bash) command", () => {
    const parsed = parseCurl(`curl 'https://api.example.test/v1/login' \\
  -H 'accept: application/json' \\
  -H 'accept-encoding: gzip, deflate, br' \\
  -H 'authorization: Bearer abc' \\
  -H 'content-type: application/json' \\
  -H 'sec-fetch-mode: cors' \\
  --data-raw $'{"email":"ann@example.test","note":"it\\'s ok"}'`);
    expect(parsed?.request).toEqual({
      type: "request",
      method: "POST",
      url: "https://api.example.test/v1/login",
      headers: { accept: "application/json", authorization: "Bearer abc", "content-type": "application/json" },
      body: `{"email":"ann@example.test","note":"it's ok"}`,
    });
    expect(parsed?.sensitive).toEqual(["authorization"]);
  });

  it("handles methods, cookies, basic auth and double quotes", () => {
    const parsed = parseCurl(`curl -X delete "https://x.test/items/1?a=b" -b "sid=1" -u ann:pw --compressed -s`);
    expect(parsed?.request).toEqual({
      type: "request",
      method: "DELETE",
      url: "https://x.test/items/1?a=b",
      headers: { Cookie: "sid=1", Authorization: `Basic ${btoa("ann:pw")}` },
    });
    expect(parsed?.sensitive).toEqual(["Cookie", "Authorization"]);
    expect(parseCurl("curl --request=PUT --url=https://x.test --json '{\"a\":1}'")?.request).toMatchObject({
      method: "PUT",
      url: "https://x.test",
      body: '{"a":1}',
      headers: { "Content-Type": "application/json", Accept: "application/json" },
    });
  });

  it("rejects text that is not a curl command", () => {
    expect(parseCurl("wget https://x.test")).toBeNull();
    expect(parseCurl("curl -H 'a: b'")).toBeNull();
    expect(shellWords(`a "b \\"c\\"" 'd e' f\\ g`)).toEqual(["a", 'b "c"', "d e", "f g"]);
  });
});
