import nodemailer, { type Transporter } from "nodemailer";
import type { AppConfig } from "../config.js";

export class EmailService {
  private readonly transporter: Transporter | null;
  private readonly config: AppConfig;

  constructor(config: AppConfig) {
    this.config = config;
    this.transporter = config.smtp
      ? nodemailer.createTransport({
          host: config.smtp.host,
          port: config.smtp.port,
          secure: config.smtp.secure,
          auth: config.smtp.user
            ? { user: config.smtp.user, pass: config.smtp.password ?? "" }
            : undefined,
          connectionTimeout: 10_000,
          greetingTimeout: 10_000,
          socketTimeout: 20_000,
        })
      : null;
  }

  get configured(): boolean {
    return this.transporter !== null;
  }

  private async send(to: string, subject: string, text: string): Promise<void> {
    if (!this.transporter || !this.config.smtp) return;
    await this.transporter.sendMail({
      from: this.config.smtp.from,
      to,
      subject,
      text,
    });
  }

  async sendPasswordReset(to: string, resetUrl: string): Promise<void> {
    await this.send(
      to,
      "Aether — redefinição de senha",
      `Recebemos um pedido de redefinição de senha para sua conta Aether.\n\nUse este link em até 30 minutos:\n${resetUrl}\n\nSe você não fez o pedido, ignore esta mensagem.`,
    );
  }

  async sendEmailVerification(to: string, verifyUrl: string): Promise<void> {
    await this.send(
      to,
      "Aether — confirme seu e-mail",
      `Confirme seu endereço de e-mail para concluir a configuração da conta Aether:\n\n${verifyUrl}`,
    );
  }

  async sendWorkspaceInvite(to: string, workspaceName: string, inviteUrl: string): Promise<void> {
    await this.send(
      to,
      `Convite para o workspace ${workspaceName} no Aether`,
      `Você foi convidado(a) para o workspace “${workspaceName}” no Aether.\n\nAceite o convite:\n${inviteUrl}\n\nO convite expira em 7 dias.`,
    );
  }
}
