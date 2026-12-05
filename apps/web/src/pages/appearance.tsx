import { Boxes, Gauge, Monitor, Moon, RotateCcw, Sun, Waves } from "lucide-react";
import {
  DEFAULT_APPEARANCE,
  useAppearance,
  type MotionPreference,
  type PerformanceMode,
} from "../app/appearance";
import { useTheme } from "../app/state";
import { Button, cn } from "../components/ui";

const PERFORMANCE_OPTIONS: Array<{
  value: PerformanceMode;
  label: string;
  description: string;
}> = [
  {
    value: "light",
    label: "Economia",
    description: "Menos efeitos e menor uso de GPU. Indicado para notebooks e mobile.",
  },
  {
    value: "balanced",
    label: "Equilibrado",
    description: "Qualidade visual estável com desempenho previsível.",
  },
  {
    value: "full",
    label: "Completo",
    description: "Todos os efeitos disponíveis. Recomendado para desktop com GPU dedicada.",
  },
];

const MOTION_OPTIONS: Array<{
  value: MotionPreference;
  label: string;
  description: string;
}> = [
  {
    value: "system",
    label: "Seguir o sistema",
    description: "Respeita a preferência de movimento reduzido do sistema operacional.",
  },
  {
    value: "reduced",
    label: "Reduzido",
    description: "Desliga animações contínuas e transições longas.",
  },
  {
    value: "full",
    label: "Completo",
    description: "Mantém as animações e o movimento ambiente.",
  },
];

function OptionGroup<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string; description: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="preference-options" role="radiogroup">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className={cn("preference-option", value === option.value && "is-active")}
          onClick={() => onChange(option.value)}
        >
          <span className="preference-option-dot" aria-hidden />
          <span>
            <strong>{option.label}</strong>
            <span>{option.description}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

export function AppearancePanel({ compact = false }: { compact?: boolean }) {
  const { settings, update, reset, reducedMotion } = useAppearance();
  const { theme, setTheme } = useTheme();

  return (
    <div className={cn("appearance-panel", compact && "is-compact")}>
      <section className="panel settings-section">
        <div className="panel-head">
          <div>
            <h2>Tema</h2>
            <p>Escolha entre a interface clara e a versão escura.</p>
          </div>
        </div>
        <div className="theme-choice" role="radiogroup" aria-label="Tema da interface">
          <button
            type="button"
            role="radio"
            aria-checked={theme === "light"}
            className={cn("theme-choice-option", theme === "light" && "is-active")}
            onClick={() => setTheme("light")}
          >
            <Sun size={17} />
            <span>
              <strong>Claro</strong>
              <span>Superfícies brancas e luz fria.</span>
            </span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={theme === "dark"}
            className={cn("theme-choice-option", theme === "dark" && "is-active")}
            onClick={() => setTheme("dark")}
          >
            <Moon size={17} />
            <span>
              <strong>Escuro</strong>
              <span>Azul profundo e contraste suave.</span>
            </span>
          </button>
        </div>
      </section>

      <section className="panel settings-section">
        <div className="panel-head">
          <div>
            <h2>
              <Gauge size={16} /> Desempenho da interface
            </h2>
            <p>Controla a carga visual das páginas fora do viewer 3D.</p>
          </div>
        </div>
        <OptionGroup
          value={settings.performance}
          options={PERFORMANCE_OPTIONS}
          onChange={(performance) => update({ performance })}
        />
      </section>

      <section className="panel settings-section">
        <div className="panel-head">
          <div>
            <h2>
              <Boxes size={16} /> Qualidade do viewer 3D
            </h2>
            <p>Define resolução, sombras, nuvens e densidade de estrelas no Knowledge Space.</p>
          </div>
        </div>
        <OptionGroup
          value={settings.viewerQuality}
          options={PERFORMANCE_OPTIONS}
          onChange={(viewerQuality) => update({ viewerQuality })}
        />
      </section>

      <section className="panel settings-section">
        <div className="panel-head">
          <div>
            <h2>
              <Waves size={16} /> Movimento
            </h2>
            <p>Animações contínuas e transições respeitam esta escolha.</p>
          </div>
        </div>
        <OptionGroup
          value={settings.motion}
          options={MOTION_OPTIONS}
          onChange={(motion) => update({ motion })}
        />
        {reducedMotion ? (
          <p className="settings-note">
            <Monitor size={14} /> O movimento reduzido está ativo neste momento.
          </p>
        ) : null}
      </section>

      <div className="settings-actions">
        <Button
          variant="ghost"
          icon={<RotateCcw size={14} />}
          onClick={reset}
          disabled={
            settings.performance === DEFAULT_APPEARANCE.performance &&
            settings.viewerQuality === DEFAULT_APPEARANCE.viewerQuality &&
            settings.motion === DEFAULT_APPEARANCE.motion
          }
        >
          Restaurar padrões
        </Button>
      </div>
    </div>
  );
}

export function AppearancePage() {
  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="page-eyebrow">Preferências</span>
          <h1>Aparência</h1>
          <p className="page-description">
            Tema, desempenho e movimento. Essas preferências ficam salvas neste navegador.
          </p>
        </div>
      </header>
      <AppearancePanel />
    </div>
  );
}
