import React from "react";

export interface AssignedBotItem {
  key: string;
  emoji: string;
  name: string;
  color: string;
  title: string;
}

export interface ModelEndpointTestResult {
  ok: boolean;
  model?: string;
  error?: string;
  fallback?: boolean;
}

export interface ModelPricingConfig {
  currencySymbol: string;
  mode: "llm" | "embedding";
  inputValue: number;
  outputValue?: number;
  onInputChange: (value: number) => void;
  onOutputChange?: (value: number) => void;
}

export interface ModelEndpointCardProps {
  /**
   * Avatar or symbol shown next to the endpoint title.
   */
  icon: React.ReactNode;
  /**
   * Endpoint card heading, e.g. "Thinking LLM".
   */
  title: string;
  /**
   * Short description of the endpoint's role in the pipeline.
   */
  description: string;
  /**
   * Inherit shared server URL and credentials when true.
   */
  useCommonServer: boolean;
  /**
   * Callback fired when the Common Server checkbox changes.
   */
  onToggleCommonServer: (checked: boolean) => void;
  /**
   * Whether a connection test request is running.
   */
  isTesting: boolean;
  /**
   * Disables the connection test button when no model is selected.
   */
  testDisabled?: boolean;
  /**
   * Tooltip on the Test button.
   */
  testButtonTitle: string;
  /**
   * Callback fired when clicking the Test button.
   */
  onTest: () => void;
  /**
   * Result banner payload from the most recent test.
   */
  testResult?: ModelEndpointTestResult | null;
  /**
   * Subject name rendered inside the pass/fail banner.
   */
  testLabel: string;
  /**
   * Heading label for the assigned bots strip.
   */
  assignedLabel: string;
  /**
   * Bots or subsystems routed to this endpoint.
   */
  assignedItems: AssignedBotItem[];
  /**
   * Tint applied to the custom endpoint override panel.
   */
  customServerTone?: "blue" | "emerald";
  baseUrlId: string;
  baseUrlLabel: string;
  baseUrlValue: string;
  baseUrlPlaceholder: string;
  onBaseUrlChange: (value: string) => void;
  apiKeyId: string;
  apiKeyLabel: string;
  apiKeyValue: string;
  apiKeyPlaceholder: string;
  onApiKeyChange: (value: string) => void;
  /**
   * Model selector input/select controls and optional extra sliders.
   */
  modelField: React.ReactNode;
  /**
   * Optional per-model token pricing controls.
   */
  pricingConfig?: ModelPricingConfig;
  className?: string;
}

/**
 * Configuration card for an AI model endpoint, server override, assigned bots, and token pricing.
 */
export function ModelEndpointCard({
  icon,
  title,
  description,
  useCommonServer,
  onToggleCommonServer,
  isTesting,
  testDisabled = false,
  testButtonTitle,
  onTest,
  testResult,
  testLabel,
  assignedLabel,
  assignedItems,
  customServerTone = "blue",
  baseUrlId,
  baseUrlLabel,
  baseUrlValue,
  baseUrlPlaceholder,
  onBaseUrlChange,
  apiKeyId,
  apiKeyLabel,
  apiKeyValue,
  apiKeyPlaceholder,
  onApiKeyChange,
  modelField,
  pricingConfig,
  className = "",
}: ModelEndpointCardProps) {
  return (
    <div className={`model-endpoint-card admin-card ${className}`.trim()}>
      <div className="card-title-row">
        <div>
          <div className="model-card-heading">
            {icon}
            <h4 className="model-card-title">{title}</h4>
          </div>
          <p className="muted model-card-description">{description}</p>
        </div>

        <div className="model-card-header-actions">
          <label
            className="common-server-checkbox"
            title="Inherits shared Server Base URL and credentials from Server settings. Uncheck to specify a custom endpoint for this model."
          >
            <input
              type="checkbox"
              checked={useCommonServer}
              onChange={(e) => onToggleCommonServer(e.target.checked)}
            />
            <span>Common Server</span>
          </label>

          <button
            type="button"
            className={`single-line-test-btn ${
              isTesting
                ? "test-testing"
                : testResult
                ? testResult.ok
                  ? "test-success"
                  : "test-error"
                : ""
            }`}
            onClick={onTest}
            disabled={isTesting || testDisabled}
            title={testButtonTitle}
          >
            {isTesting ? (
              <>
                <span className="spinner-icon">⟳</span>
                <span>Testing…</span>
              </>
            ) : testResult ? (
              testResult.ok ? (
                <>
                  <span className="model-test-status-icon is-ok">✓</span>
                  <span>Passed</span>
                </>
              ) : (
                <>
                  <span className="model-test-status-icon is-err">✗</span>
                  <span>Failed</span>
                </>
              )
            ) : (
              <>
                <span>⚡</span>
                <span>Test</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="model-assigned-bots-box">
        <span className="model-assigned-label">{assignedLabel}</span>
        <div className="model-assigned-list">
          {assignedItems.map((b) => (
            <span
              key={b.key}
              className="bot-assigned-pill"
              style={{ "--bot-accent": b.color } as React.CSSProperties}
              title={b.title}
            >
              <span>{b.emoji}</span>
              <span>{b.name}</span>
            </span>
          ))}
        </div>
      </div>

      {!useCommonServer && (
        <div className={`settings-grid model-custom-endpoint-grid tone-${customServerTone}`}>
          <div className="field-group">
            <label htmlFor={baseUrlId}>
              <span>{baseUrlLabel}</span>
            </label>
            <input
              id={baseUrlId}
              type="url"
              value={baseUrlValue}
              onChange={(e) => onBaseUrlChange(e.target.value)}
              placeholder={baseUrlPlaceholder}
            />
          </div>
          <div className="field-group">
            <label htmlFor={apiKeyId}>
              <span>{apiKeyLabel}</span>
            </label>
            <input
              id={apiKeyId}
              type="password"
              value={apiKeyValue}
              onChange={(e) => onApiKeyChange(e.target.value)}
              placeholder={apiKeyPlaceholder}
            />
          </div>
        </div>
      )}

      {modelField}

      {pricingConfig && (
        <div className="model-pricing-box">
          <div className="model-pricing-header">
            <span className="model-pricing-title">
              <span>🏷️</span>
              <span>Pricing Rates</span>
            </span>
          </div>
          <div className="model-pricing-row">
            <div className="model-pricing-field">
              <label htmlFor={`pricing-input-${title.toLowerCase().replace(/\s+/g, "-")}`} className="model-pricing-label">
                {pricingConfig.mode === "embedding" ? "Embedding Price:" : "Input Price:"}
              </label>
              <div className="input-with-affix model-pricing-affix">
                <span className="input-prefix">{pricingConfig.currencySymbol}</span>
                <input
                  id={`pricing-input-${title.toLowerCase().replace(/\s+/g, "-")}`}
                  type="number"
                  step="0.001"
                  min="0"
                  className="compact-numeric-input"
                  value={pricingConfig.inputValue}
                  onChange={(e) =>
                    pricingConfig.onInputChange(parseFloat(e.target.value) || 0)
                  }
                />
                <span className="muted model-pricing-unit">/M</span>
              </div>
            </div>

            {pricingConfig.mode === "llm" && pricingConfig.onOutputChange && (
              <div className="model-pricing-field">
                <label htmlFor={`pricing-output-${title.toLowerCase().replace(/\s+/g, "-")}`} className="model-pricing-label">
                  Output Price:
                </label>
                <div className="input-with-affix model-pricing-affix">
                  <span className="input-prefix">{pricingConfig.currencySymbol}</span>
                  <input
                    id={`pricing-output-${title.toLowerCase().replace(/\s+/g, "-")}`}
                    type="number"
                    step="0.001"
                    min="0"
                    className="compact-numeric-input"
                    value={pricingConfig.outputValue ?? 0}
                    onChange={(e) =>
                      pricingConfig.onOutputChange?.(parseFloat(e.target.value) || 0)
                    }
                  />
                  <span className="muted model-pricing-unit">/M</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {testResult && (
        <div
          className={`model-test-pill model-test-pill-spaced ${
            testResult.ok ? "success" : "error"
          }`}
        >
          {testResult.ok
            ? `✓ ${testLabel} (${testResult.model}) responded successfully!`
            : `✗ ${testLabel} test failed: ${testResult.error}`}
          {testResult.fallback && " (Using Analyst model fallback)"}
        </div>
      )}
    </div>
  );
}
