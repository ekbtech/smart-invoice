import assert from "node:assert/strict";
import test from "node:test";
import { createDocumentMailer } from "./email.js";

test("document mailer sends a PDF attachment through configured SMTP", async () => {
  const messages = [];
  const transports = [];
  const mailer = createDocumentMailer({
    host: "smtp.example.test",
    port: 587,
    secure: false,
    user: "sender",
    password: "secret",
    fromEmail: "",
    fromName: "Example Business",
  }, (options) => {
    transports.push(options);
    return { sendMail: async (message) => messages.push(message) };
  });
  const attachment = Buffer.from("%PDF-test");

  await mailer.send({
    to: "customer@example.test",
    subject: "Invoice INV-1",
    text: "Please see the attached invoice.",
    filename: "INV-1.pdf",
    content: attachment,
    businessEmail: "billing@example.test",
  });

  assert.equal(mailer.configured, true);
  assert.deepEqual(transports, [{
    host: "smtp.example.test",
    port: 587,
    secure: false,
    auth: { user: "sender", pass: "secret" },
  }]);
  assert.equal(messages.length, 1);
  assert.deepEqual(messages[0].from, { name: "Example Business", address: "billing@example.test" });
  assert.equal(messages[0].to, "customer@example.test");
  assert.equal(messages[0].attachments[0].filename, "INV-1.pdf");
  assert.equal(messages[0].attachments[0].contentType, "application/pdf");
  assert.equal(messages[0].attachments[0].content, attachment);
});

test("document mailer requires SMTP configuration", async () => {
  const mailer = createDocumentMailer({
    host: "",
    port: 587,
    secure: false,
    user: "",
    password: "",
    fromEmail: "",
    fromName: "Smart Invoice Pro",
  });
  await assert.rejects(() => mailer.send({
    to: "customer@example.test",
    subject: "Invoice",
    text: "Attached.",
    filename: "invoice.pdf",
    content: Buffer.from("%PDF-test"),
    businessEmail: "billing@example.test",
  }), /SMTP is not configured/);
});
