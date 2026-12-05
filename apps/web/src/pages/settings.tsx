import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Copy,
  LogOut,
  Mail,
  Plus,
  Shield,
  Trash2,
  UserMinus,
  Users,
} from "lucide-react";
import type {
  SessionInfo,
  User,
  Workspace,
  WorkspaceInvitation,
  WorkspaceMember,
} from "@aether/core";
import { api, errorMessage } from "../lib/api";
import { formatDateTime, relativeTime } from "../lib/format";
import { useApp, useToast } from "../app/state";
import { AppearancePanel } from "./appearance";
import {
  Badge,
  Button,
  ConfirmDialog,
  CopyButton,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  InlineNote,
  Input,
  Modal,
  Select,
  Skeleton,
  Tabs,
  cn,
} from "../components/ui";

const ROLE_LABEL: Record<string, string> = {
  owner: "Proprietário",
  admin: "Administrador",
  member: "Membro",
};

export function SettingsPage() {
  const { meta } = useApp();
  const isLocal = meta?.deploymentMode === "local";
  const [tab, setTab] = useState("workspace");

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="page-eyebrow">Plataforma</span>
          <h1>Configurações</h1>
          <p className="page-description">
            {isLocal
              ? "Gerencie o workspace local, aparência e preferências da instância."
              : "Gerencie workspace, equipe, sessões e sua conta."}
          </p>
        </div>
      </header>

      <Tabs
        items={[
          { id: "workspace", label: "Workspace" },
          { id: "appearance", label: "Aparência" },
          ...(isLocal
            ? []
            : [
                { id: "team", label: "Equipe" },
                { id: "sessions", label: "Sessões" },
                { id: "account", label: "Conta" },
              ]),
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "workspace" ? <WorkspaceSettings /> : null}
      {tab === "appearance" ? <AppearancePanel compact /> : null}
      {!isLocal && tab === "team" ? <TeamSettings /> : null}
      {!isLocal && tab === "sessions" ? <SessionsSettings /> : null}
      {!isLocal && tab === "account" ? <AccountSettings /> : null}
    </div>
  );
}

function WorkspaceSettings() {
  const { workspace, workspaces, setWorkspace, refreshSession, session } = useApp();
  const toast = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState(workspace?.name ?? "");
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const [leaveOpen, setLeaveOpen] = useState(false);

  useEffect(() => {
    setName(workspace?.name ?? "");
  }, [workspace?.id, workspace?.name]);

  const updateMutation = useMutation({
    mutationFn: () => api.patch<Workspace>(`/api/v1/workspaces/${workspace?.id}`, { name: name.trim() }),
    onSuccess: async () => {
      await refreshSession();
      void queryClient.invalidateQueries();
      toast.success("Workspace atualizado");
    },
    onError: (error) => toast.failure(error),
  });

  const createMutation = useMutation({
    mutationFn: () => api.post<Workspace>("/api/v1/workspaces", { name: newName.trim() }),
    onSuccess: async (created) => {
      await refreshSession();
      setWorkspace(created.id);
      void queryClient.invalidateQueries();
      setCreateOpen(false);
      setNewName("");
      toast.success("Workspace criado", created.name);
      navigate("/");
    },
    onError: (error) => toast.failure(error),
  });

  const deleteMutation = useMutation({
    mutationFn: () =>
      api.delete(`/api/v1/workspaces/${workspace?.id}`, { confirmation: deleteText }),
    onSuccess: async () => {
      await refreshSession();
      setDeleteOpen(false);
      toast.success("Workspace excluído");
      navigate("/");
    },
    onError: (error) => toast.failure(error),
  });

  const leaveMutation = useMutation({
    mutationFn: () => api.post(`/api/v1/workspaces/${workspace?.id}/leave`),
    onSuccess: async () => {
      await refreshSession();
      setLeaveOpen(false);
      toast.success("Você saiu do workspace");
      navigate("/");
    },
    onError: (error) => toast.failure(error),
  });

  if (!workspace) return null;
  const isAdmin = workspace.role === "owner" || workspace.role === "admin";
  const isOwner = workspace.role === "owner";

  return (
    <div className="settings-grid">
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Identidade do workspace</h2>
            <p>O nome aparece para todos os membros e nos convites.</p>
          </div>
        </div>
        <div className="form-grid">
          <Field label="Nome do workspace">
            <Input
              value={name}
              maxLength={80}
              disabled={!isAdmin}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <div className="info-pairs">
            <div>
              <span>ID</span>
              <code>{workspace.id}</code>
            </div>
            <div>
              <span>Seu papel</span>
              <Badge tone={isOwner ? "violet" : isAdmin ? "info" : "neutral"}>
                {ROLE_LABEL[workspace.role]}
              </Badge>
            </div>
            <div>
              <span>Criado em</span>
              <span>{formatDateTime(workspace.createdAt)}</span>
            </div>
            <div>
              <span>Tipo</span>
              <span>{workspace.isDemo ? "Demonstração" : "Produção"}</span>
            </div>
          </div>
          {session?.authType === "api_key" ? (
            <InlineNote tone="warning">
              Você está autenticado com uma chave de API. Alterações administrativas exigem uma
              sessão de navegador.
            </InlineNote>
          ) : null}
          <div className="form-actions">
            <Button
              variant="primary"
              loading={updateMutation.isPending}
              disabled={!isAdmin || name.trim().length < 2 || name.trim() === workspace.name}
              onClick={() => updateMutation.mutate()}
            >
              Salvar nome
            </Button>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Workspaces</h2>
            <p>Alterne ou crie um novo espaço isolado.</p>
          </div>
          <Button size="sm" variant="secondary" icon={<Plus size={14} />} onClick={() => setCreateOpen(true)}>
            Criar workspace
          </Button>
        </div>
        <div className="workspace-list">
          {workspaces.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cn("workspace-list-row", item.id === workspace.id && "is-current")}
              onClick={() => {
                setWorkspace(item.id);
                toast.info("Workspace alterado", item.name);
              }}
            >
              <span className="workspace-avatar">{item.name.slice(0, 2).toUpperCase()}</span>
              <div>
                <strong>{item.name}</strong>
                <span>
                  {ROLE_LABEL[item.role]}
                  {item.isDemo ? " · demonstração" : ""}
                </span>
              </div>
              {item.id === workspace.id ? <Check size={16} /> : null}
            </button>
          ))}
        </div>
      </section>

      <section className="panel panel-danger">
        <div className="panel-head">
          <div>
            <h2>Zona de risco</h2>
            <p>Ações destrutivas exigem confirmação explícita.</p>
          </div>
        </div>
        <div className="danger-actions">
          <div>
            <strong>Sair do workspace</strong>
            <p>Você deixa de acessar as memórias deste workspace. O proprietário não pode sair.</p>
            <Button
              variant="ghost"
              icon={<LogOut size={14} />}
              disabled={isOwner}
              onClick={() => setLeaveOpen(true)}
            >
              Sair do workspace
            </Button>
          </div>
          <div>
            <strong>Excluir workspace</strong>
            <p>Remove memórias, projetos, atividades e membros. Irreversível.</p>
            <Button
              variant="danger"
              icon={<Trash2 size={14} />}
              disabled={!isOwner}
              onClick={() => {
                setDeleteText("");
                setDeleteOpen(true);
              }}
            >
              Excluir workspace
            </Button>
          </div>
        </div>
      </section>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Novo workspace"
        description="Um espaço isolado para outro time, cliente ou contexto pessoal."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={createMutation.isPending}
              disabled={newName.trim().length < 2}
              onClick={() => createMutation.mutate()}
            >
              Criar
            </Button>
          </>
        }
      >
        <Field label="Nome">
          <Input value={newName} maxLength={80} onChange={(event) => setNewName(event.target.value)} />
        </Field>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        title="Excluir workspace definitivamente?"
        description={`“${workspace.name}” e todos os dados associados serão removidos. Esta ação não pode ser desfeita.`}
        confirmLabel="Excluir workspace"
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => deleteMutation.mutate()}
      >
        <Field label="Digite EXCLUIR para confirmar">
          <Input value={deleteText} onChange={(event) => setDeleteText(event.target.value)} />
        </Field>
      </ConfirmDialog>

      <ConfirmDialog
        open={leaveOpen}
        title="Sair do workspace?"
        description="Você perderá acesso até ser convidado novamente."
        confirmLabel="Sair"
        loading={leaveMutation.isPending}
        onCancel={() => setLeaveOpen(false)}
        onConfirm={() => leaveMutation.mutate()}
      />
    </div>
  );
}

function TeamSettings() {
  const { workspace, user, session } = useApp();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "member">("member");
  const [inviteResult, setInviteResult] = useState<{
    inviteUrl: string;
    emailSent: boolean;
    invitation: WorkspaceInvitation;
  } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<WorkspaceMember | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<WorkspaceInvitation | null>(null);

  const isAdmin = workspace?.role === "owner" || workspace?.role === "admin";

  const membersQuery = useQuery({
    queryKey: ["members", workspace?.id],
    queryFn: ({ signal }) =>
      api.get<WorkspaceMember[]>(`/api/v1/workspaces/${workspace?.id}/members`, signal),
    enabled: Boolean(workspace?.id),
  });

  const invitationsQuery = useQuery({
    queryKey: ["invitations", workspace?.id],
    queryFn: ({ signal }) =>
      api.get<WorkspaceInvitation[]>(
        `/api/v1/workspaces/${workspace?.id}/invitations`,
        signal,
      ),
    enabled: Boolean(workspace?.id) && isAdmin,
  });

  const pendingForMeQuery = useQuery({
    queryKey: ["pending-invitations", user?.id],
    queryFn: ({ signal }) => api.get<WorkspaceInvitation[]>("/api/v1/auth/invitations", signal),
    enabled: session?.authType === "session",
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      api.post<{
        invitation: WorkspaceInvitation;
        inviteUrl: string;
        emailSent: boolean;
      }>(`/api/v1/workspaces/${workspace?.id}/invitations`, {
        email: email.trim(),
        role,
      }),
    onSuccess: (result) => {
      setInviteResult(result);
      setEmail("");
      void queryClient.invalidateQueries();
    },
    onError: (error) => toast.failure(error),
  });

  const updateMember = useMutation({
    mutationFn: ({ userId, role: memberRole }: { userId: string; role: string }) =>
      api.patch(`/api/v1/workspaces/${workspace?.id}/members/${userId}`, { role: memberRole }),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      toast.success("Papel atualizado");
    },
    onError: (error) => toast.failure(error),
  });

  const removeMember = useMutation({
    mutationFn: (member: WorkspaceMember) =>
      api.delete(`/api/v1/workspaces/${workspace?.id}/members/${member.userId}`),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      setRemoveTarget(null);
      toast.success("Membro removido");
    },
    onError: (error) => toast.failure(error),
  });

  const revokeInvitation = useMutation({
    mutationFn: (invitation: WorkspaceInvitation) =>
      api.delete(`/api/v1/workspaces/${workspace?.id}/invitations/${invitation.id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      setRevokeTarget(null);
      toast.success("Convite revogado");
    },
    onError: (error) => toast.failure(error),
  });

  return (
    <div className="settings-grid">
      {(pendingForMeQuery.data?.length ?? 0) > 0 ? (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Convites para você</h2>
              <p>Você foi convidado para outros workspaces.</p>
            </div>
          </div>
          <div className="invitation-list">
            {pendingForMeQuery.data?.map((invitation) => (
              <div key={invitation.id} className="invitation-row">
                <div>
                  <strong>Convite para {invitation.workspaceId.slice(0, 8)}…</strong>
                  <span>{invitation.email} · expira {formatDateTime(invitation.expiresAt)}</span>
                </div>
                <Badge tone="info">{invitation.role}</Badge>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Membros</h2>
            <p>{membersQuery.data?.length ?? 0} pessoas com acesso ao workspace.</p>
          </div>
          <Button
            size="sm"
            variant="primary"
            icon={<Plus size={14} />}
            onClick={() => {
              setInviteResult(null);
              setInviteOpen(true);
            }}
          >
            Convidar
          </Button>
        </div>
        {membersQuery.isLoading ? (
          <Skeleton lines={4} />
        ) : membersQuery.isError ? (
          <ErrorState error={membersQuery.error} onRetry={() => void membersQuery.refetch()} />
        ) : (
          <div className="member-list">
            {membersQuery.data?.map((member) => (
              <div key={member.userId} className="member-row">
                <span className="avatar avatar-sm">{member.name.slice(0, 2).toUpperCase()}</span>
                <div>
                  <strong>
                    {member.name}
                    {member.userId === user?.id ? <Badge tone="info">você</Badge> : null}
                  </strong>
                  <span>{member.email} · entrou {relativeTime(member.joinedAt)}</span>
                </div>
                {member.role === "owner" ? (
                  <Badge tone="violet">proprietário</Badge>
                ) : isAdmin ? (
                  <Select
                    value={member.role}
                    onChange={(event) =>
                      updateMember.mutate({ userId: member.userId, role: event.target.value })
                    }
                  >
                    <option value="member">Membro</option>
                    <option value="admin">Administrador</option>
                  </Select>
                ) : (
                  <Badge>{ROLE_LABEL[member.role]}</Badge>
                )}
                {isAdmin && member.role !== "owner" && member.userId !== user?.id ? (
                  <IconButton
                    label="Remover membro"
                    size="sm"
                    tone="danger"
                    onClick={() => setRemoveTarget(member)}
                  >
                    <UserMinus size={14} />
                  </IconButton>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      {isAdmin ? (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Convites pendentes</h2>
              <p>Links válidos por 7 dias. Revogue para bloquear o acesso.</p>
            </div>
          </div>
          {invitationsQuery.isLoading ? (
            <Skeleton lines={3} />
          ) : invitationsQuery.isError ? (
            <ErrorState error={invitationsQuery.error} />
          ) : (invitationsQuery.data?.length ?? 0) === 0 ? (
            <EmptyState title="Nenhum convite pendente" compact />
          ) : (
            <div className="invitation-list">
              {invitationsQuery.data?.map((invitation) => (
                <div key={invitation.id} className="invitation-row">
                  <div>
                    <strong>{invitation.email}</strong>
                    <span>
                      {ROLE_LABEL[invitation.role]} · expira {formatDateTime(invitation.expiresAt)}
                    </span>
                  </div>
                  <Badge
                    tone={
                      invitation.status === "pending"
                        ? "info"
                        : invitation.status === "expired"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {invitation.status}
                  </Badge>
                  {invitation.status === "pending" ? (
                    <Button size="sm" variant="ghost" onClick={() => setRevokeTarget(invitation)}>
                      Revogar
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Convidar membro"
        description="O convite exige que a pessoa crie uma conta com o mesmo e-mail."
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setInviteOpen(false)}>
              Fechar
            </Button>
            {inviteResult ? (
              <Button
                variant="primary"
                onClick={() => {
                  setInviteOpen(false);
                  setInviteResult(null);
                }}
              >
                Concluir
              </Button>
            ) : (
              <Button
                variant="primary"
                loading={inviteMutation.isPending}
                disabled={!email.includes("@")}
                onClick={() => inviteMutation.mutate()}
              >
                Gerar convite
              </Button>
            )}
          </>
        }
      >
        {inviteResult ? (
          <div className="form-grid">
            <InlineNote tone={inviteResult.emailSent ? "success" : "warning"}>
              {inviteResult.emailSent
                ? "Convite enviado por e-mail."
                : "SMTP não está configurado. Copie o link abaixo e envie manualmente."}
            </InlineNote>
            <div className="secret-box">
              <code>{inviteResult.inviteUrl}</code>
              <CopyButton value={inviteResult.inviteUrl} label="Copiar link" variant="secondary" />
            </div>
            <p className="muted small">
              Destinatário: <strong>{inviteResult.invitation.email}</strong> · papel{" "}
              {ROLE_LABEL[inviteResult.invitation.role]}
            </p>
          </div>
        ) : (
          <div className="form-grid">
            <Field label="E-mail">
              <Input
                type="email"
                value={email}
                placeholder="pessoa@exemplo.com"
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <Field label="Papel">
              <Select value={role} onChange={(event) => setRole(event.target.value as "admin" | "member")}>
                <option value="member">Membro</option>
                <option value="admin">Administrador</option>
              </Select>
            </Field>
            <InlineNote tone="info">
              Administradores podem gerenciar membros e provedores. Somente o proprietário pode
              convidar ou promover outros administradores.
            </InlineNote>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Remover membro?"
        description={
          removeTarget ? `${removeTarget.name} perderá acesso ao workspace imediatamente.` : undefined
        }
        confirmLabel="Remover"
        loading={removeMember.isPending}
        onCancel={() => setRemoveTarget(null)}
        onConfirm={() => removeTarget && removeMember.mutate(removeTarget)}
      />

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revogar convite?"
        description={revokeTarget ? `O link enviado para ${revokeTarget.email} deixará de funcionar.` : undefined}
        confirmLabel="Revogar"
        loading={revokeInvitation.isPending}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => revokeTarget && revokeInvitation.mutate(revokeTarget)}
      />
    </div>
  );
}

function SessionsSettings() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [revokeTarget, setRevokeTarget] = useState<SessionInfo | null>(null);
  const [revokeOthersOpen, setRevokeOthersOpen] = useState(false);

  const sessionsQuery = useQuery({
    queryKey: ["sessions"],
    queryFn: ({ signal }) => api.get<SessionInfo[]>("/api/v1/auth/sessions", signal),
  });

  const revokeMutation = useMutation({
    mutationFn: (session: SessionInfo) => api.delete(`/api/v1/auth/sessions/${session.id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      setRevokeTarget(null);
      toast.success("Sessão revogada");
    },
    onError: (error) => toast.failure(error),
  });

  const revokeOthers = useMutation({
    mutationFn: () => api.post<{ revoked: number }>("/api/v1/auth/sessions/revoke-others"),
    onSuccess: (result) => {
      void queryClient.invalidateQueries();
      setRevokeOthersOpen(false);
      toast.success("Outras sessões revogadas", `${result.revoked} sessões encerradas.`);
    },
    onError: (error) => toast.failure(error),
  });

  return (
    <div className="settings-grid">
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Sessões de navegador</h2>
            <p>Revogue acessos em dispositivos que não reconhece.</p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            icon={<LogOut size={14} />}
            onClick={() => setRevokeOthersOpen(true)}
          >
            Revogar outras
          </Button>
        </div>
        {sessionsQuery.isLoading ? (
          <Skeleton lines={4} />
        ) : sessionsQuery.isError ? (
          <ErrorState error={sessionsQuery.error} onRetry={() => void sessionsQuery.refetch()} />
        ) : (sessionsQuery.data?.length ?? 0) === 0 ? (
          <EmptyState title="Autenticação por chave de API" description="Sessões de navegador não se aplicam a esta credencial." compact />
        ) : (
          <div className="session-list">
            {sessionsQuery.data?.map((session) => (
              <div key={session.id} className="session-row">
                <span className={cn("session-icon", session.current && "is-current")}>
                  <Shield size={16} />
                </span>
                <div>
                  <strong>
                    {session.current ? "Esta sessão" : session.userAgent ?? "Dispositivo desconhecido"}
                  </strong>
                  <span>
                    IP {session.ip ?? "desconhecido"} · início {formatDateTime(session.createdAt)} · visto{" "}
                    {relativeTime(session.lastSeenAt)}
                  </span>
                  <span>Expira em {formatDateTime(session.expiresAt)}</span>
                </div>
                {session.current ? (
                  <Badge tone="success" dot>
                    atual
                  </Badge>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => setRevokeTarget(session)}>
                    Revogar
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revogar sessão?"
        description="O dispositivo precisará fazer login novamente."
        confirmLabel="Revogar"
        loading={revokeMutation.isPending}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => revokeTarget && revokeMutation.mutate(revokeTarget)}
      />
      <ConfirmDialog
        open={revokeOthersOpen}
        title="Revogar todas as outras sessões?"
        description="Somente esta sessão permanecerá ativa."
        confirmLabel="Revogar outras"
        loading={revokeOthers.isPending}
        onCancel={() => setRevokeOthersOpen(false)}
        onConfirm={() => revokeOthers.mutate()}
      />
    </div>
  );
}

function AccountSettings() {
  const { user, refreshSession, refreshMeta, logout, session } = useApp();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState(user?.name ?? "");
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteForm, setDeleteForm] = useState({ password: "", confirmation: "" });
  const [verifyBusy, setVerifyBusy] = useState(false);

  useEffect(() => {
    setName(user?.name ?? "");
  }, [user?.name]);

  const profileMutation = useMutation({
    mutationFn: () => api.patch<User>("/api/v1/auth/profile", { name: name.trim() }),
    onSuccess: async () => {
      await refreshSession();
      toast.success("Perfil atualizado");
    },
    onError: (error) => toast.failure(error),
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      api.post("/api/v1/auth/change-password", {
        currentPassword: passwords.current,
        newPassword: passwords.next,
      }),
    onSuccess: () => {
      setPasswords({ current: "", next: "", confirm: "" });
      toast.success("Senha alterada");
    },
    onError: (error) => setPasswordError(errorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: () =>
      api.delete("/api/v1/auth/account", {
        password: deleteForm.password,
        confirmation: deleteForm.confirmation,
      }),
    onSuccess: async () => {
      await logout().catch(() => undefined);
      toast.success("Conta excluída");
      navigate("/login");
    },
    onError: (error) => toast.failure(error),
  });

  const requestVerification = async () => {
    setVerifyBusy(true);
    try {
      await api.post("/api/v1/auth/verify-email/request");
      toast.success("Verificação solicitada", "Se o SMTP estiver configurado, verifique sua caixa de entrada.");
    } catch (error) {
      toast.failure(error);
    } finally {
      setVerifyBusy(false);
    }
  };

  if (!user) return null;

  return (
    <div className="settings-grid">
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Perfil</h2>
            <p>Informações visíveis para os membros do workspace.</p>
          </div>
        </div>
        <div className="form-grid">
          <Field label="Nome">
            <Input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
          </Field>
          <div className="info-pairs">
            <div>
              <span>E-mail</span>
              <span>{user.email}</span>
            </div>
            <div>
              <span>Verificação</span>
              <Badge tone={user.emailVerified ? "success" : "warning"}>
                {user.emailVerified ? "verificado" : "pendente"}
              </Badge>
            </div>
            <div>
              <span>Papel na instância</span>
              <Badge tone={user.role === "admin" ? "violet" : "neutral"}>{user.role}</Badge>
            </div>
            <div>
              <span>Membro desde</span>
              <span>{formatDateTime(user.createdAt)}</span>
            </div>
          </div>
          <div className="form-actions">
            {!user.emailVerified ? (
              <Button
                variant="secondary"
                icon={<Mail size={14} />}
                loading={verifyBusy}
                onClick={requestVerification}
              >
                Reenviar verificação
              </Button>
            ) : null}
            <Button
              variant="primary"
              loading={profileMutation.isPending}
              disabled={name.trim().length < 2 || name.trim() === user.name}
              onClick={() => profileMutation.mutate()}
            >
              Salvar perfil
            </Button>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Senha</h2>
            <p>Use pelo menos 10 caracteres e evite senhas comuns.</p>
          </div>
        </div>
        {session?.authType === "api_key" ? (
          <InlineNote tone="warning">A troca de senha exige uma sessão de navegador.</InlineNote>
        ) : (
          <div className="form-grid">
            <Field label="Senha atual">
              <Input
                type="password"
                autoComplete="current-password"
                value={passwords.current}
                onChange={(event) => setPasswords({ ...passwords, current: event.target.value })}
              />
            </Field>
            <div className="form-row">
              <Field label="Nova senha">
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={passwords.next}
                  onChange={(event) => setPasswords({ ...passwords, next: event.target.value })}
                />
              </Field>
              <Field label="Confirmar nova senha">
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={passwords.confirm}
                  onChange={(event) => setPasswords({ ...passwords, confirm: event.target.value })}
                />
              </Field>
            </div>
            {passwordError ? <InlineNote tone="danger">{passwordError}</InlineNote> : null}
            {passwords.next && passwords.confirm && passwords.next !== passwords.confirm ? (
              <InlineNote tone="warning">As senhas não coincidem.</InlineNote>
            ) : null}
            <div className="form-actions">
              <Button
                variant="primary"
                loading={passwordMutation.isPending}
                disabled={
                  !passwords.current ||
                  passwords.next.length < 10 ||
                  passwords.next !== passwords.confirm
                }
                onClick={() => {
                  setPasswordError(null);
                  passwordMutation.mutate();
                }}
              >
                Alterar senha
              </Button>
            </div>
          </div>
        )}
      </section>

      <section className="panel panel-danger">
        <div className="panel-head">
          <div>
            <h2>Excluir conta</h2>
            <p>
              A conta só pode ser excluída se você não for o único membro de nenhum workspace.
            </p>
          </div>
        </div>
        <Button
          variant="danger"
          icon={<Trash2 size={14} />}
          disabled={session?.authType === "api_key"}
          onClick={() => {
            setDeleteForm({ password: "", confirmation: "" });
            setDeleteOpen(true);
          }}
        >
          Excluir minha conta
        </Button>
      </section>

      <ConfirmDialog
        open={deleteOpen}
        title="Excluir conta permanentemente?"
        description="Seus dados pessoais serão removidos. Workspaces compartilhados podem impedir a exclusão até serem transferidos ou excluídos."
        confirmLabel="Excluir conta"
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => deleteMutation.mutate()}
      >
        <div className="form-grid">
          <Field label="Senha atual">
            <Input
              type="password"
              value={deleteForm.password}
              onChange={(event) => setDeleteForm({ ...deleteForm, password: event.target.value })}
            />
          </Field>
          <Field label="Digite EXCLUIR para confirmar">
            <Input
              value={deleteForm.confirmation}
              onChange={(event) =>
                setDeleteForm({ ...deleteForm, confirmation: event.target.value })
              }
            />
          </Field>
        </div>
      </ConfirmDialog>
    </div>
  );
}
