import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Project } from "@aether/core";
import { api, errorMessage } from "../lib/api";
import { useApp, useToast } from "../app/state";
import { Button, Checkbox, Field, Input, InlineNote, Modal, Select, Textarea } from "./ui";

const ICONS = [
  ["layers", "Camadas"],
  ["code", "Código"],
  ["sparkles", "Faíscas"],
  ["rocket", "Foguete"],
  ["bot", "Agente"],
  ["book", "Livro"],
  ["database", "Banco de dados"],
  ["palette", "Design"],
  ["terminal", "Terminal"],
  ["globe", "Global"],
] as const;

const COLORS = ["#6d7cff", "#42e8c8", "#f5b85a", "#f578b8", "#b38cff", "#65d68b", "#6ea8ff"];

interface ProjectEditorProps {
  open: boolean;
  onClose: () => void;
  project?: Project | null;
  onSaved?: (project: Project) => void;
}

export function ProjectEditor({ open, onClose, project, onSaved }: ProjectEditorProps) {
  const { workspaceId } = useApp();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("layers");
  const [color, setColor] = useState("#6d7cff");
  const [tags, setTags] = useState("");
  const [visibility, setVisibility] = useState<"workspace" | "members">("workspace");
  const [archived, setArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (project) {
      setName(project.name);
      setDescription(project.description);
      setIcon(project.icon);
      setColor(project.color);
      setTags(project.tags.join(", "));
      setVisibility(project.visibility);
      setArchived(Boolean(project.archivedAt));
    } else {
      setName("");
      setDescription("");
      setIcon("layers");
      setColor("#6d7cff");
      setTags("");
      setVisibility("workspace");
      setArchived(false);
    }
  }, [open, project]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!workspaceId) throw new Error("Workspace não selecionado.");
      if (name.trim().length < 2) throw new Error("Informe um nome com pelo menos 2 caracteres.");
      const payload = {
        name: name.trim(),
        description: description.trim(),
        icon,
        color,
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 20),
        visibility,
        ...(project ? { archived } : {}),
      };
      if (project) {
        return api.patch<Project>(`/api/v1/projects/${project.id}`, payload);
      }
      return api.post<Project>(
        `/api/v1/workspaces/${workspaceId}/projects`,
        payload,
      );
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries();
      toast.success(project ? "Projeto atualizado" : "Projeto criado", result.name);
      onSaved?.(result);
      onClose();
    },
    onError: (errorValue) => setError(errorMessage(errorValue)),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={project ? "Editar projeto" : "Novo projeto"}
      description="Projetos agrupam memórias, contexto e membros com escopo próprio."
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            loading={mutation.isPending}
            onClick={() => {
              setError(null);
              mutation.mutate();
            }}
          >
            {project ? "Salvar" : "Criar projeto"}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Nome">
          <Input
            value={name}
            maxLength={120}
            placeholder="Ex.: Aether Core"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Descrição" optional>
          <Textarea
            rows={3}
            maxLength={2000}
            value={description}
            placeholder="O que este projeto representa e quais memórias pertencem a ele?"
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <div className="form-row">
          <Field label="Ícone">
            <Select value={icon} onChange={(event) => setIcon(event.target.value)}>
              {ICONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Visibilidade">
            <Select
              value={visibility}
              onChange={(event) =>
                setVisibility(event.target.value as "workspace" | "members")
              }
            >
              <option value="workspace">Todo o workspace</option>
              <option value="members">Somente membros do projeto</option>
            </Select>
          </Field>
        </div>
        <Field label="Cor">
          <div className="color-picker">
            {COLORS.map((option) => (
              <button
                key={option}
                type="button"
                aria-label={`Usar cor ${option}`}
                className={`color-swatch ${color === option ? "is-active" : ""}`}
                style={{ background: option }}
                onClick={() => setColor(option)}
              />
            ))}
            <input
              type="color"
              value={color}
              aria-label="Cor personalizada"
              onChange={(event) => setColor(event.target.value)}
            />
            <code>{color}</code>
          </div>
        </Field>
        <Field label="Tags" optional hint="Separadas por vírgula.">
          <Input
            value={tags}
            placeholder="produto, infraestrutura"
            onChange={(event) => setTags(event.target.value)}
          />
        </Field>
        {project ? (
          <Checkbox
            label="Projeto arquivado"
            description="Projetos arquivados ficam somente para consulta."
            checked={archived}
            onChange={(event) => setArchived(event.target.checked)}
          />
        ) : null}
        {error ? <InlineNote tone="danger">{error}</InlineNote> : null}
      </div>
    </Modal>
  );
}
