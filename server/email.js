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

export function createAuthMailer(smtp, appOrigin, createTransport = nodemailer.createTransport) {
  let transporter;
  return {
    configured: Boolean(smtp.host && (smtp.fromEmail || smtp.user)),
    async sendEmailVerification({ to, fullName, verificationUrl }) {
      if (!smtp.host) throw new Error("SMTP is not configured.");
      const fromEmail = smtp.fromEmail || smtp.user;
      if (!fromEmail) throw new Error("A sender email address is required.");
      transporter ??= createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.password } } : {}),
      });
      return transporter.sendMail({
        from: { name: smtp.fromName || "Smart Invoice Pro", address: fromEmail },
        to,
        subject: "Verify your Smart Invoice Pro email",
        text: `Hello ${fullName},\n\nVerify your email address to activate your Smart Invoice Pro workspace. This link expires in 24 hours and can only be used once.\n\n${verificationUrl}\n\nIf you did not create this account, you can ignore this message.\n\n${appOrigin}`,
      });
    },
    async sendPasswordReset({ to, fullName, resetUrl }) {
      if (!smtp.host) throw new Error("SMTP is not configured.");
      const fromEmail = smtp.fromEmail || smtp.user;
      if (!fromEmail) throw new Error("A sender email address is required.");
      transporter ??= createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.password } } : {}),
      });
      return transporter.sendMail({
        from: { name: smtp.fromName || "Smart Invoice Pro", address: fromEmail },
        to,
        subject: "Reset your Smart Invoice Pro password",
        text: `Hello ${fullName},\n\nUse the link below to reset your Smart Invoice Pro password. This link expires in 30 minutes and can only be used once.\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.\n\n${appOrigin}`,
      });
    },
  };
}

export const authMailer = createAuthMailer(config.smtp, config.appOrigin);
