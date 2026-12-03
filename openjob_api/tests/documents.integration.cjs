const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

test("CV: batas jumlah per akun, batas unggah per jam, dan nama file non-ASCII", async (t) => {
  const sandbox = await createSandbox();
  const app = require("../src/server");
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  t.after(async () => {
    await new Promise((r) => server.close(r));
    await sandbox.close();
  });
  const email = "pelamar-cv@example.com",
    password = "TestOpenJob123!";
  await fetch(base + "/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Pelamar CV", email, password }),
  });
  await sandbox.pool.query(
    "UPDATE users SET email_verified_at=NOW() WHERE lower(email)=$1",
    [email],
  );
  const token = (
    await (
      await fetch(base + "/authentications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      })
    ).json()
  ).data.accessToken;
  const auth = { Authorization: "Bearer " + token };
  const pdf = await require("pdf-lib").PDFDocument.create();
  pdf.addPage().drawText("CV");
  const bytes = await pdf.save();
  const upload = async (name = "cv.pdf") => {
    const form = new FormData();
    form.append(
      "document",
      new Blob([bytes], { type: "application/pdf" }),
      name,
    );
    const r = await fetch(base + "/documents", {
      method: "POST",
      headers: auth,
      body: form,
    });
    return { code: r.status, body: await r.json() };
  };
  const remove = (id) =>
    fetch(base + "/documents/" + id, { method: "DELETE", headers: auth });

  // Nama file dengan huruf non-ASCII tersimpan utuh dan bisa diunduh kembali.
  const name = "CV – Rizky Ñ.pdf";
  const first = await upload(name);
  assert.equal(first.code, 201);
  assert.equal(first.body.data.originalName, name);
  const download = await fetch(
    base + "/documents/" + first.body.data.documentId,
    { headers: auth },
  );
  assert.equal(download.status, 200);
  assert.match(
    download.headers.get("content-disposition"),
    /filename\*=UTF-8''CV%20%E2%80%93%20Rizky%20%C3%91\.pdf/,
  );

  // Paling banyak 10 CV per akun.
  const ids = [first.body.data.documentId];
  for (let i = 1; i < 10; i++) {
    const r = await upload();
    assert.equal(r.code, 201);
    ids.push(r.body.data.documentId);
  }
  const full = await upload();
  assert.equal(full.code, 409);
  assert.match(full.body.message, /10 CV/);

  // Paling banyak 20 unggahan per jam, walaupun CV lama dihapus.
  for (let i = 10; i < 20; i++) {
    await remove(ids.shift());
    const r = await upload();
    assert.equal(r.code, 201, "unggahan ke-" + (i + 1));
    ids.push(r.body.data.documentId);
  }
  await remove(ids.shift());
  assert.equal((await upload()).code, 429);
});
