import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { InstanceMeta, Workspace } from "@aether/core";
import { api, errorMessage } from "../lib/api";
import { AetherMark } from "../components/celestial";
import { useApp } from "../app/state";
import {
  Button,
  Field,
  Input,
  InlineNote,
  Spinner,
  cn,
} from "../components/ui";

function AuthLayout({
  children,
  meta,
  title,
  subtitle,
}: {
  children: ReactNode;
  meta: InstanceMeta | null;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="auth-shell">
      <div className="auth-aside">
        <div className="auth-grid" aria-hidden />
        <div className="auth-orb auth-orb-1" aria-hidden />
        <div className="auth-orb auth-orb-2" aria-hidden />
        <div className="auth-stars" aria-hidden />
        <Link to="/" className="auth-brand" aria-label="Aether">
          <AetherMark size={30} />
          <span className="brand-word">
            aether
            <em>memory</em>
          </span>
        </Link>
        <div className="auth-aside-copy">
          <span className="auth-eyebrow">
            <Sparkles size={13} /> Memória compartilhada para agentes de IA
          </span>
          <h1>
            Agentes esquecem.
            <br />
            <span>O Aether lembra.</span>
          </h1>
          <p>
            Uma camada de memória open source, self-hosted e auditável para conectar Claude,
            OpenCode, Cursor e seus próprios agentes ao mesmo contexto.
          </p>
          <ul className="auth-points">
            <li>
              <Check size={14} /> Busca híbrida com Postgres + pgvector
            </li>
            <li>
              <Check size={14} /> Memórias versionadas, conflitos e proveniência
            </li>
            <li>
              <Check size={14} /> MCP nativo e API REST com escopos
            </li>
            <li>
              <Check size={14} /> Ollama local, provedores comerciais opcionais
            </li>
          </ul>
        </div>
        <div className="auth-aside-footer">
          <span>Licença Apache 2.0</span>
          <span>{meta?.communityName ?? "Code Nexus"}</span>
          <span>Self-hosted</span>
        </div>
      </div>

      <div className="auth-main">
        <div className="auth-card">
          <div className="auth-card-head">
            <div className="auth-mobile-brand">
              <AetherMark size={24} />
              <span>aether</span>
            </div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          {children}
          <div className="auth-footnote">
            <ShieldCheck size={13} />
            Sessão protegida por cookie HttpOnly e CSRF. Nenhum dado sai da sua instância
            sem um provedor configurado por você.
          </div>
        </div>
      </div>
    </div>
  );
}

function AuthMessage({ error }: { error: string | null }) {
  return error ? <InlineNote tone="danger">{error}</InlineNote> : null;
}

export function LoginPage() {
  const { meta, login, session, loading } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next") || "/";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && session) navigate(next, { replace: true });
  }, [loading, session, navigate, next]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email.trim(), password);
      navigate(next, { replace: true });
    } catch (errorValue) {
      setError(errorMessage(errorValue));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      meta={meta}
      title="Entrar no Aether"
      subtitle="Continue de onde seu contexto parou."
    >
      <form className="auth-form" onSubmit={submit}>
        {meta?.setupRequired ? (
          <InlineNote tone="info" title="Primeiro acesso desta instância">
            Nenhum usuário existe ainda. <Link to="/register">Crie a conta de administrador</Link>{" "}
            para começar.
          </InlineNote>
        ) : null}
        <Field label="E-mail" htmlFor="login-email">
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            placeholder="voce@exemplo.com"
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field label="Senha" htmlFor="login-password">
          <div className="input-with-action">
            <Input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              placeholder="Sua senha"
              onChange={(event) => setPassword(event.target.value)}
            />
            <button
              type="button"
              className="input-action"
              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              onClick={() => setShowPassword((current) => !current)}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </Field>
        <AuthMessage error={error} />
        <div className="auth-form-row">
          <Link to="/forgot-password" className="text-link">
            Esqueci minha senha
          </Link>
        </div>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="auth-submit"
          loading={busy}
          icon={<ArrowRight size={16} />}
        >
          Entrar
        </Button>
        {meta?.registrationEnabled !== false && !meta?.setupRequired ? (
          <p className="auth-switch">
            Ainda não tem conta? <Link to="/register">Criar conta</Link>
          </p>
        ) : null}
      </form>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const { meta, register, session, loading } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next") || "/";
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    workspaceName: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const setupMode = Boolean(meta?.setupRequired);

  useEffect(() => {
    if (!loading && session) navigate(next, { replace: true });
  }, [loading, session, navigate, next]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (form.password.length < 10) {
      setError("A senha deve ter pelo menos 10 caracteres.");
      return;
    }
    setBusy(true);
    try {
      await register({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        workspaceName: form.workspaceName.trim() || undefined,
      });
      navigate(next, { replace: true });
    } catch (errorValue) {
      setError(errorMessage(errorValue));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      meta={meta}
      title={setupMode ? "Configurar o Aether" : "Criar conta"}
      subtitle={
        setupMode
          ? "Sua instância está pronta. A primeira conta vira administradora."
          : "Crie seu espaço de memória compartilhada."
      }
    >
      <form className="auth-form" onSubmit={submit}>
        {setupMode ? (
          <InlineNote tone="info" title="Instância auto-hospedada">
            Nenhum usuário existe. Esta conta terá papel de administrador da instância e
            proprietário do primeiro workspace.
          </InlineNote>
        ) : null}
        <Field label="Nome" htmlFor="register-name">
          <Input
            id="register-name"
            required
            minLength={2}
            maxLength={80}
            autoComplete="name"
            value={form.name}
            placeholder="Como devemos chamar você?"
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
        </Field>
        <Field label="E-mail" htmlFor="register-email">
          <Input
            id="register-email"
            type="email"
            required
            autoComplete="email"
            value={form.email}
            placeholder="voce@exemplo.com"
            onChange={(event) => setForm({ ...form, email: event.target.value })}
          />
        </Field>
        <Field
          label="Senha"
          hint="Mínimo de 10 caracteres. Senhas comuns são rejeitadas."
          htmlFor="register-password"
        >
          <Input
            id="register-password"
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
          />
        </Field>
        <Field label="Nome do workspace" optional htmlFor="register-workspace">
          <Input
            id="register-workspace"
            value={form.workspaceName}
            placeholder="Ex.: Produto, Pesquisa, Pessoal"
            onChange={(event) => setForm({ ...form, workspaceName: event.target.value })}
          />
        </Field>
        <AuthMessage error={error} />
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="auth-submit"
          loading={busy}
          icon={<ArrowRight size={16} />}
        >
          {setupMode ? "Criar administrador" : "Criar conta"}
        </Button>
        <p className="auth-switch">
          Já tem uma conta? <Link to="/login">Entrar</Link>
        </p>
      </form>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const { meta } = useApp();
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<{
    message: string;
    developmentToken?: string;
    developmentUrl?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await api.post<{
        message: string;
        developmentToken?: string;
        developmentUrl?: string;
      }>("/api/v1/auth/forgot-password", { email: email.trim() });
      setResult(response);
    } catch (errorValue) {
      setError(errorMessage(errorValue));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      meta={meta}
      title="Redefinir senha"
      subtitle="Enviaremos instruções para o e-mail cadastrado, se ele existir."
    >
      {result ? (
        <div className="auth-form">
          <InlineNote tone="success" title="Solicitação registrada">
            {result.message}
          </InlineNote>
          {result.developmentUrl ? (
            <InlineNote tone="warning" title="Token de desenvolvimento">
              SMTP não está configurado. Use este link apenas em ambiente local:{" "}
              <a href={result.developmentUrl} className="text-link">
                abrir redefinição
              </a>
              <br />
              <code className="mono wrap">{result.developmentToken}</code>
            </InlineNote>
          ) : null}
          <Button variant="secondary" onClick={() => setResult(null)}>
            Enviar outro e-mail
          </Button>
          <p className="auth-switch">
            <Link to="/login">Voltar para o login</Link>
          </p>
        </div>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          <Field label="E-mail">
            <Input
              type="email"
              required
              value={email}
              placeholder="voce@exemplo.com"
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          <AuthMessage error={error} />
          <Button type="submit" variant="primary" size="lg" loading={busy} className="auth-submit">
            Enviar instruções
          </Button>
          <p className="auth-switch">
            <Link to="/login">
              <ArrowLeft size={13} /> Voltar para o login
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const { meta } = useApp();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (!token) {
    return (
      <AuthLayout meta={meta} title="Link inválido" subtitle="O token de redefinição está ausente.">
        <InlineNote tone="danger">Solicite um novo link de redefinição.</InlineNote>
        <Link to="/forgot-password" className="text-link">
          Solicitar novo link
        </Link>
      </AuthLayout>
    );
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("As senhas não coincidem.");
      return;
    }
    if (password.length < 10) {
      setError("A senha deve ter pelo menos 10 caracteres.");
      return;
    }
    setBusy(true);
    try {
      await api.post("/api/v1/auth/reset-password", { token, password });
      setDone(true);
    } catch (errorValue) {
      setError(errorMessage(errorValue));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      meta={meta}
      title={done ? "Senha redefinida" : "Criar nova senha"}
      subtitle={done ? "Todas as sessões foram encerradas." : "Escolha uma senha forte e única."}
    >
      {done ? (
        <div className="auth-form">
          <InlineNote tone="success">
            Sua senha foi alterada. Entre novamente com a nova credencial.
          </InlineNote>
          <Button variant="primary" size="lg" onClick={() => navigate("/login")}>
            Ir para o login
          </Button>
        </div>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          <Field label="Nova senha" hint="Mínimo de 10 caracteres.">
            <Input
              type="password"
              required
              minLength={10}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
          <Field label="Confirmar senha">
            <Input
              type="password"
              required
              minLength={10}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </Field>
          <AuthMessage error={error} />
          <Button type="submit" variant="primary" size="lg" loading={busy} className="auth-submit">
            Salvar nova senha
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function VerifyEmailPage() {
  const { meta } = useApp();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !token) return;
    started.current = true;
    api
      .post("/api/v1/auth/verify-email", { token })
      .then(() => setStatus("ok"))
      .catch((error) => {
        setStatus("error");
        setMessage(errorMessage(error));
      });
  }, [token]);

  return (
    <AuthLayout
      meta={meta}
      title="Verificar e-mail"
      subtitle="Confirmando o endereço da sua conta."
    >
      {!token ? (
        <InlineNote tone="danger">Token de verificação ausente.</InlineNote>
      ) : status === "loading" ? (
        <div className="auth-center">
          <Spinner /> <span>Verificando…</span>
        </div>
      ) : status === "ok" ? (
        <div className="auth-form">
          <InlineNote tone="success">E-mail verificado com sucesso.</InlineNote>
          <Link to="/" className="button button-primary button-md">
            Continuar
          </Link>
        </div>
      ) : (
        <InlineNote tone="danger">{message || "Token inválido ou expirado."}</InlineNote>
      )}
    </AuthLayout>
  );
}

export function InvitePage() {
  const { meta, session, refreshSession, setWorkspace } = useApp();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const [preview, setPreview] = useState<{
    workspaceName: string;
    email: string;
    role: string;
    expiresAt: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    api
      .get<typeof preview>(`/api/v1/invitations/${encodeURIComponent(token)}`)
      .then((value) => setPreview(value))
      .catch((errorValue) => setError(errorMessage(errorValue)));
  }, [token]);

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const workspace = await api.post<Workspace>(
        `/api/v1/invitations/${encodeURIComponent(token)}/accept`,
      );
      await refreshSession();
      setWorkspace(workspace.id);
      navigate("/");
    } catch (errorValue) {
      setError(errorMessage(errorValue));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      meta={meta}
      title="Convite de workspace"
      subtitle="Acesse o contexto compartilhado deste workspace."
    >
      <div className="auth-form">
        {!token ? <InlineNote tone="danger">Token de convite ausente.</InlineNote> : null}
        <AuthMessage error={error} />
        {preview ? (
          <>
            <div className="invite-card">
              <span className="invite-role">{preview.role}</span>
              <h3>{preview.workspaceName}</h3>
              <p>
                Convite para <strong>{preview.email}</strong>
              </p>
              <small>Expira em {new Date(preview.expiresAt).toLocaleString("pt-BR")}</small>
            </div>
            {session ? (
              <Button
                variant="primary"
                size="lg"
                loading={busy}
                className="auth-submit"
                icon={<Check size={16} />}
                onClick={accept}
              >
                Aceitar convite
              </Button>
            ) : (
              <InlineNote tone="info">
                Entre com o e-mail convidado para aceitar.{" "}
                <Link
                  className="text-link"
                  to={`/login?next=${encodeURIComponent(`/invite?token=${token}`)}`}
                >
                  Entrar agora
                </Link>
              </InlineNote>
            )}
          </>
        ) : !error ? (
          <div className="auth-center">
            <Spinner /> <span>Carregando convite…</span>
          </div>
        ) : null}
        <p className="auth-switch">
          <Link to="/login">
            <ArrowLeft size={13} /> Voltar
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}

export function AuthSplash({ className }: { className?: string }) {
  return (
    <div className={cn("auth-center", className)}>
      <Spinner />
    </div>
  );
}

export function AuthLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="text-link">
      <KeyRound size={13} /> {children}
    </Link>
  );
}
