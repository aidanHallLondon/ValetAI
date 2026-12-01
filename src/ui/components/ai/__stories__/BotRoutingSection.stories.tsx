import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { BotRoutingSection, CapabilityIcons } from "../BotRoutingSection";
import type { LoadedModelMetadata, ModelSettings } from "../../../../db/schema";
import { computeSmartModelNames } from "../../../utils/smartModelNames";
import { makeModelRef } from "../../AiSection";

const meta: Meta<typeof BotRoutingSection> = {
  title: "Settings/AI/BotRoutingSection",
  component: BotRoutingSection,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Ordered model routing & tool ownership panel for all 7 bots (Scout, Reader, Organiser, Curator, Assistant, Supervisor, and Librarian).",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof BotRoutingSection>;

const MOCK_MODELS: LoadedModelMetadata[] = [
  {
    id: "qwen3-14b-abliterated",
    displayName: "Qwen3 14B Abliterated",
    type: "llm",
    status: "loaded",
    serverUrl: "http://localhost:1234/v1",
    serverName: "localhost:1234",
    paramsString: "14B",
  },
  {
    id: "qwen3.5-1.9b-decision",
    displayName: "Qwen3.5 1.9B Decision",
    type: "llm",
    status: "loaded",
    serverUrl: "http://localhost:1234/v1",
    serverName: "localhost:1234",
    paramsString: "1.9B",
  },
  {
    id: "bge-large-en-v1.5",
    displayName: "BGE Large EN v1.5",
    type: "embedding",
    status: "loaded",
    serverUrl: "http://localhost:1234/v1",
    serverName: "localhost:1234",
    paramsString: "335M",
  },
];

const INITIAL_FORM: ModelSettings = {
  llmBaseUrl: "http://localhost:1234/v1",
  embeddingsBaseUrl: "http://localhost:1234/v1",
  llmModel: "qwen3-14b-abliterated",
  scoutModel: "qwen3.5-1.9b-decision",
  embeddingModel: "bge-large-en-v1.5",
  agentModelPreferences: {
    scout: [makeModelRef(MOCK_MODELS[1])],
    reader: [makeModelRef(MOCK_MODELS[0]), makeModelRef(MOCK_MODELS[1])],
    organiser: [makeModelRef(MOCK_MODELS[0])],
    curator: [makeModelRef(MOCK_MODELS[0])],
    assistant: [makeModelRef(MOCK_MODELS[0])],
    supervisor: [makeModelRef(MOCK_MODELS[0])],
    librarian: [makeModelRef(MOCK_MODELS[2])],
  },
} as unknown as ModelSettings;

export const CapabilityBadges: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "1.5rem", alignItems: "center", padding: "1rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <CapabilityIcons types={["llm"]} />
        <span className="muted">Text / LLM</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <CapabilityIcons types={["llm", "json"]} />
        <span className="muted">LLM + Structured JSON</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <CapabilityIcons types={["embedding"]} />
        <span className="muted">Vector Embeddings</span>
      </div>
    </div>
  ),
};

export const AllSevenBots: Story = {
  render: () => {
    const [form, setForm] = useState<ModelSettings>(INITIAL_FORM);
    const smartNames = computeSmartModelNames(MOCK_MODELS, form.modelLabels);

    return (
      <div style={{ maxWidth: 980 }}>
        <BotRoutingSection
          availableModels={MOCK_MODELS}
          form={form}
          smartNames={smartNames}
          onUpdateBotModels={(botId, nextRefs) =>
            setForm((prev) => ({
              ...prev,
              agentModelPreferences: {
                ...(prev.agentModelPreferences || {}),
                [botId]: nextRefs,
              },
            }))
          }
          onAutoAssignAll={() => setForm(INITIAL_FORM)}
        />
      </div>
    );
  },
};
