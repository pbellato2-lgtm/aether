import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Brain, Compass, Orbit, Sparkles } from "lucide-react";
import { useApp, useToast } from "../app/state";
import { api } from "../lib/api";
import { Button, Modal } from "./ui";
import { AetherMark } from "./celestial";

const STORAGE_KEY = "aether.onboarding.completed";

function alreadyCompleted(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function OnboardingOverlay() {
  const { isLocal, user, refreshSession, setWorkspace } = useApp();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(
    () => Boolean(isLocal && user && !user.onboardingCompletedAt && !alreadyCompleted()),
  );
  const [busy, setBusy] = useState<"demo" | null>(null);

  if (!open || !isLocal || !user) return null;

  const finish = async () => {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // armazenamento indisponível
    }
    setOpen(false);
    if (!user.onboardingCompletedAt) {
      try {
        await api.patch("/api/v1/auth/profile", { onboardingCompleted: true });
        await refreshSession();
      } catch {
        // O onboarding é opcional; não bloqueia o uso local.
      }
    }
  };

  const go = async (path: string) => {
    await finish();
    navigate(path);
  };

  const loadDemo = async () => {
    setBusy("demo");
    try {
      const result = await api.post<{ workspace: { id: string }; memoryCount: number }>(
        "/api/v1/demo",
      );
      await finish();
      await refreshSession();
      setWorkspace(result.workspace.id);
      toast.success(
        "Demonstração carregada",
        `${result.memoryCount} memórias reais foram criadas para explorar.`,
      );
      navigate("/");
    } catch (error) {
      toast.failure(error);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => void finish()}
      title={
        <span className="onboarding-title">
          <AetherMark size={32} />
          Bem-vindo ao Aether.
        </span>
      }
      description="Sua memória para agentes de IA. Comece por onde fizer sentido — nada aqui é obrigatório."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => void finish()}>
            Pular por agora
          </Button>
          <Button variant="primary" icon={<ArrowRight size={15} />} onClick={() => void finish()}>
            Abrir o workspace
          </Button>
        </>
      }
    >
      <div className="onboarding-modal onboarding-modal-simple">
        <button type="button" className="onboarding-choice" onClick={() => void go("/memories?new=1")}>
          <span className="onboarding-choice-icon">
            <Brain size={19} />
          </span>
          <span>
            <strong>Criar a primeira memória</strong>
            <span>Registre uma decisão, preferência ou procedimento. A engine classifica e indexa.</span>
          </span>
          <ArrowRight size={15} />
        </button>

        <button type="button" className="onboarding-choice" onClick={() => void go("/knowledge")}>
          <span className="onboarding-choice-icon">
            <Orbit size={19} />
          </span>
          <span>
            <strong>Abrir o Knowledge Space</strong>
            <span>Explore projetos como ilhas e memórias como casas em uma vila 3D.</span>
          </span>
          <ArrowRight size={15} />
        </button>

        <button
          type="button"
          className="onboarding-choice"
          onClick={() => void loadDemo()}
          disabled={busy === "demo"}
        >
          <span className="onboarding-choice-icon">
            <Sparkles size={19} />
          </span>
          <span>
            <strong>{busy === "demo" ? "Criando demonstração…" : "Explorar demonstração"}</strong>
            <span>Um workspace completo com memórias, projetos e conflitos reais.</span>
          </span>
          <ArrowRight size={15} />
        </button>

        <p className="onboarding-footnote">
          <Compass size={14} /> Interface em português (Brasil). Sua instância escuta apenas em
          127.0.0.1 e não exige conta ou senha no modo local.
        </p>
      </div>
    </Modal>
  );
}
