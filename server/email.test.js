import assert from "node:assert/strict";
import test from "node:test";
import { createAuthMailer, createDocumentMailer } from "./email.js";

test("auth mailer sends a one-time email verification link", async () => {
  const messages = [];
  const authMailer = createAuthMailer({
    host: "smtp.example.test",
    port: 587,
    secure: false,
    user: "sender@example.test",
    password: "secret",
    fromEmail: "",
    fromName: "Smart Invoice Pro",
  }, "https://invoices.example.test", () => ({
    sendMail: async (message) => messages.push(message),
  }));
  const verificationUrl = "https://invoices.example.test/verify-email?token=one-time-token";
  await authMailer.sendEmailVerification({
    to: "user@example.test",
    fullName: "Example User",
    verificationUrl,
  });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, "user@example.test");
  assert.match(messages[0].text, /expires in 24 hours/);
  assert.match(messages[0].text, /one-time-token/);
});

test("auth mailer sends a password reset link without exposing a token in stored attachments", async () => {
  const messages = [];
  const authMailer = createAuthMailer({
    host: "smtp.example.test",
    port: 587,
    secure: false,
    user: "sender@example.test",
    password: "secret",
    fromEmail: "",
    fromName: "Smart Invoice Pro",
  }, "https://invoices.example.test", () => ({
    sendMail: async (message) => messages.push(message),
  }));

  await authMailer.sendPasswordReset({
    to: "user@example.test",
    fullName: "Example User",
    resetUrl: "https://invoices.example.test/?passwordResetToken=one-time-token",
  });

  assert.equal(authMailer.configured, true);
  assert.equal(messages.length, 1);
  assert.deepEqual(messages[0].from, { name: "Smart Invoice Pro", address: "sender@example.test" });
  assert.equal(messages[0].to, "user@example.test");
  assert.match(messages[0].text, /one-time-token/);
  assert.match(messages[0].text, /expires in 30 minutes/);
  assert.equal("attachments" in messages[0], false);
});

test("auth mailer requires SMTP and a valid sender address", async () => {
  const unconfigured = createAuthMailer({
    host: "",
    port: 587,
    secure: false,
    user: "",
    password: "",
    fromEmail: "",
    fromName: "Smart Invoice Pro",
  }, "http://localhost:5173");
  assert.equal(unconfigured.configured, false);
  await assert.rejects(() => unconfigured.sendPasswordReset({
    to: "user@example.test",
    fullName: "Example User",
    resetUrl: "http://localhost:5173/?passwordResetToken=token",
  }), /SMTP is not configured/);
});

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
