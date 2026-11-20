const { test } = require("node:test");
const assert = require("node:assert/strict");
const { problems } = require("../src/checkConfig");

test("server menolak menyala dengan secret kosong, pendek, atau masih contoh", () => {
  const strong = "a".repeat(32),
    other = "b".repeat(40);
  assert.deepEqual(
    problems({ ACCESS_TOKEN_KEY: strong, REFRESH_TOKEN_KEY: other }),
    [],
  );
  assert.equal(problems({ REFRESH_TOKEN_KEY: other }).length, 1);
  assert.match(
    problems({ ACCESS_TOKEN_KEY: "pendek", REFRESH_TOKEN_KEY: other })[0],
    /ACCESS_TOKEN_KEY.*32/,
  );
  assert.match(
    problems({
      ACCESS_TOKEN_KEY: "GANTI_DENGAN_SECRET_KEY_ACAK_YANG_PANJANG_SEKALI",
      REFRESH_TOKEN_KEY: other,
    })[0],
    /contoh/,
  );
  // Kedua kunci tidak boleh sama.
  assert.equal(
    problems({ ACCESS_TOKEN_KEY: strong, REFRESH_TOKEN_KEY: strong }).length,
    1,
  );
  // PASSWORD_RESET_KEY boleh kosong (email dimatikan), tapi bila diisi harus kuat.
  assert.equal(
    problems({
      ACCESS_TOKEN_KEY: strong,
      REFRESH_TOKEN_KEY: other,
      PASSWORD_RESET_KEY: "123",
    }).length,
    1,
  );
});
