import nodemailer from "nodemailer";
import { config } from "./config.js";

export function createDocumentMailer(smtp, createTransport = nodemailer.createTransport) {
  let transporter;
  return {
    configured: Boolean(smtp.host),
    async send({ to, subject, text, filename, content, businessEmail }) {
      if (!smtp.host) throw new Error("SMTP is not configured.");
      const fromEmail = smtp.fromEmail || businessEmail;
      if (!fromEmail) throw new Error("A sender email address is required.");
      transporter ??= createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.password } } : {}),
      });
      return transporter.sendMail({
        from: { name: smtp.fromName, address: fromEmail },
        to,
        subject,
        text,
        attachments: [{ filename, content, contentType: "application/pdf" }],
      });
    },
  };
}

export const documentMailer = createDocumentMailer(config.smtp);
