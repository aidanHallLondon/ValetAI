import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { ModelEndpointCard } from "../ModelEndpointCard";
import { BotAvatar } from "../../common/BotAvatar";
import { ComponentAnatomy } from "../../common/__stories__/AnatomyCard";

const meta: Meta<typeof ModelEndpointCard> = {
  title: "Complex Components/ModelEndpointCard",
  component: ModelEndpointCard,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "AI model configuration card with server inheritance toggle, connection testing, assigned bots list, and per-model pricing inputs.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof ModelEndpointCard>;

export const ThinkingEndpoint: Story = {
  render: () => {
    const [useCommon, setUseCommon] = useState(true);
    const [baseUrl, setBaseUrl] = useState("");
    const [apiKey, setApiKey] = useState("");
    const [model, setModel] = useState("qwen3-14b");
    const [inputPrice, setInputPrice] = useState(0.15);
    const [outputPrice, setOutputPrice] = useState(0.45);

    return (
      <div style={{ maxWidth: 820, padding: "1rem" }}>
        <ModelEndpointCard
          icon={<BotAvatar bot="reader" size="sm" />}
          title="Thinking LLM"
          description="Primary generative model for deep reading, entity extraction, and assistant distillation."
          useCommonServer={useCommon}
          onToggleCommonServer={setUseCommon}
          isTesting={false}
          testButtonTitle="Send test prompt to Thinking LLM"
          onTest={() => {}}
          testResult={{ ok: true, model }}
          testLabel="Thinking model"
          assignedLabel="Assigned Bots:"
          assignedItems={[
            { key: "reader", emoji: "🦉", name: "Reader", color: "var(--color-agent-reader)", title: "Reader" },
            { key: "curator", emoji: "🎨", name: "Curator", color: "var(--color-agent-curator)", title: "Curator" },
          ]}
          baseUrlId="story-thinking-url"
          baseUrlLabel="Thinking LLM Base URL"
          baseUrlValue={baseUrl}
          baseUrlPlaceholder="http://localhost:1234/v1"
          onBaseUrlChange={setBaseUrl}
          apiKeyId="story-thinking-key"
          apiKeyLabel="Thinking LLM API Key"
          apiKeyValue={apiKey}
          apiKeyPlaceholder="lm-studio"
          onApiKeyChange={setApiKey}
          modelField={
            <div className="field-group model-select-field-group">
              <label htmlFor="story-llm-model">Model</label>
              <input
                id="story-llm-model"
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
              />
            </div>
          }
          pricingConfig={{
            currencySymbol: "$",
            mode: "llm",
            inputValue: inputPrice,
            outputValue: outputPrice,
            onInputChange: setInputPrice,
            onOutputChange: setOutputPrice,
          }}
        />
      </div>
    );
  },
};

export const Anatomy: Story = {
  render: () => (
    <ComponentAnatomy
      level="Complex Component"
      componentName="ModelEndpointCard"
      description="Unifies endpoint override credentials, assigned agent pills, test connectivity feedback, and pricing inputs."
      primitives={["BotAvatar"]}
      tokens={["--surface-card", "--surface-subtle", "--border-subtle", "--color-status-success"]}
    />
  ),
};
