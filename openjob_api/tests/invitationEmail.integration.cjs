const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("crypto");
const { createSandbox, seed } = require("../dev/sandbox.cjs");
const load = require("./loadWithMocks.cjs");

test("email undangan: outbox, antrean, isi email, dan tidak dikirim dua kali", async (t) => {
  const sandbox = await createSandbox();
  await seed(sandbox.pool);
  t.after(() => sandbox.close());
  const pool = sandbox.pool,
    QUEUE = "openjob.application.created",
    INVITE_QUEUE = "openjob.candidate.invited";
  const previous = process.env.WEB_BASE_URL;
  process.env.WEB_BASE_URL = "https://openjob.example/";
  t.after(() => {
    if (previous === undefined) delete process.env.WEB_BASE_URL;
    else process.env.WEB_BASE_URL = previous;
  });
  const publisher = load("../src/publisher.js", {
    dotenv: { config() {} },
    "./database": pool,
    "./rabbit": { QUEUE, INVITE_QUEUE },
  });
  const consumer = () =>
    load("../../openjob_consumer/src/consumer.js", {
      dotenv: { config() {} },
      nodemailer: {},
      "./database": pool,
      "./rabbit": { QUEUE, INVITE_QUEUE },
    });
  const sent = [];
  const channel = {
    sendToQueue(queue, body, options, callback) {
      sent.push({ queue, content: body, options });
      callback(null);
    },
    ack() {},
  };
  const emails = [];
  const mailer = { sendMail: async (email) => emails.push(email) };

  // Undangan contoh untuk pelamar demo, ditambah satu event notifikasinya.
  const { rows } = await pool.query(
    `SELECT i.id, j.title, c.name AS company, u.email
     FROM candidate_invitations i JOIN jobs j ON j.id=i.job_id
     JOIN companies c ON c.id=i.company_id JOIN users u ON u.id=i.user_id
     WHERE i.id='demo-invitation-1'`,
  );
  const inv = rows[0];
  const event = randomUUID();
  await pool.query(
    "INSERT INTO invitation_outbox(id,invitation_id) VALUES($1,$2)",
    [event, inv.id],
  );

  await publisher.dispatch(channel);
  const msg = sent.find((m) => m.queue === INVITE_QUEUE);
  assert.ok(msg, "terkirim ke antrean undangan");
  assert.deepEqual(JSON.parse(msg.content), { id: event });

  await consumer().handleDelivery(channel, INVITE_QUEUE, "invite", msg, mailer);
  assert.equal(emails.length, 1);
  const [email] = emails;
  assert.equal(email.to, inv.email);
  assert.equal(email.subject, "Undangan melamar: " + inv.title);
  assert.equal(
    email.messageId,
    "<candidate-invitation-" + event + "@openjob.local>",
  );
  assert.ok(email.text.includes(inv.company));
  assert.ok(email.text.includes("Halo Nadia, pengalaman Anda"));
  assert.ok(
    email.text.includes("https://openjob.example/#/account/invitations"),
  );
  assert.ok(email.text.includes("OpenJob tidak pernah meminta biaya"));
  const done = (
    await pool.query("SELECT notified_at FROM invitation_outbox WHERE id=$1", [
      event,
    ])
  ).rows[0];
  assert.ok(done.notified_at);

  // Pengiriman ulang dari RabbitMQ tidak membuat email kedua.
  await consumer().handleDelivery(channel, INVITE_QUEUE, "invite", msg, mailer);
  assert.equal(emails.length, 1);

  // Undangan yang sudah dijawab tidak perlu diberitahukan lagi.
  await pool.query(
    "UPDATE candidate_invitations SET status='declined' WHERE id='demo-invitation-1'",
  );
  const late = randomUUID();
  await pool.query(
    "INSERT INTO invitation_outbox(id,invitation_id) VALUES($1,'demo-invitation-1')",
    [late],
  );
  sent.length = 0;
  await publisher.dispatch(channel);
  await consumer().handleDelivery(
    channel,
    INVITE_QUEUE,
    "invite",
    sent[0],
    mailer,
  );
  assert.equal(emails.length, 1);
  assert.ok(
    (
      await pool.query(
        "SELECT notified_at FROM invitation_outbox WHERE id=$1",
        [late],
      )
    ).rows[0].notified_at,
  );
});
