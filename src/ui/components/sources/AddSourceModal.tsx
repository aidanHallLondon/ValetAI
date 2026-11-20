import React, { useState } from "react";
import type { SourceRecord } from "../../../db/schema";
import { CONFIG } from "../../../config";

export interface AddSourceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSourceAdded: (createdSource: SourceRecord) => Promise<void> | void;
}

/**
 * Modal dialog for inspecting and adding new RSS or web content sources.
 */
export function AddSourceModal({
  isOpen,
  onClose,
  onSourceAdded,
}: AddSourceModalProps) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<"web" | "rss" | "json">("web");
  const [description, setDescription] = useState("");
  const [siteUrl, setSiteUrl] = useState("");
  const [isInspecting, setIsInspecting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!isOpen) {
    return null;
  }

  const handleInspectUrl = async (inputUrl: string) => {
    if (!inputUrl || !inputUrl.startsWith("http")) return;
    setIsInspecting(true);
    try {
      const res = await fetch(
        `/api/sources/inspect?url=${encodeURIComponent(inputUrl)}`
      );
      if (res.ok) {
        const data = await res.json();
        if (data.name && !name) {
          setName(data.name);
        }
        if (data.type) {
          setType(data.type);
        }
        if (data.description && !description) {
          setDescription(data.description);
        }
        if (data.siteUrl && !siteUrl) {
          setSiteUrl(data.siteUrl);
        }
      }
    } catch {
      // Ignore inspection errors and allow manual form entry
    } finally {
      setIsInspecting(false);
    }
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name || url,
          url,
          type,
          description: description || undefined,
          site_url: siteUrl || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add source");

      const createdSource: SourceRecord | undefined = data.source;
      if (createdSource) {
        await onSourceAdded(createdSource);
      }

      setName("");
      setUrl("");
      setType("web");
      setDescription("");
      setSiteUrl("");
      onClose();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Error saving source");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-source-title"
    >
      <div className="add-source-modal" onClick={(e) => e.stopPropagation()}>
        <header className="modal-header">
          <h3 id="add-source-title">Add new source</h3>
          <button
            type="button"
            className="icon-close-btn"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </header>

        <form onSubmit={handleAddSource} className="admin-form">
          <div className="field">
            <label htmlFor="modal-feed-url">
              Endpoint URL <span className="required-star">*</span>
            </label>
            <div className="inspect-input-wrap">
              <input
                id="modal-feed-url"
                type="url"
                required
                autoFocus
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onBlur={(e) => handleInspectUrl(e.target.value)}
                placeholder="https://feeds.bbci.co.uk/news/rss.xml"
              />
              {isInspecting && (
                <span className="inspecting-indicator">Auto-detecting...</span>
              )}
            </div>
            <span className="field-hint">
              Enter the URL first; we'll automatically detect the title, feed format, and favicon.
            </span>
          </div>

          <div className="field">
            <label htmlFor="modal-feed-name">
              Source Name <span className="required-star">*</span>
            </label>
            <input
              id="modal-feed-name"
              type="text"
              required
              minLength={CONFIG.UI.VALIDATION.SOURCE_NAME_MIN_LENGTH}
              maxLength={CONFIG.UI.VALIDATION.SOURCE_NAME_MAX_LENGTH}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. BBC News"
            />
          </div>

          <div className="field">
            <label htmlFor="modal-feed-type">Type</label>
            <select
              id="modal-feed-type"
              value={type}
              onChange={(e) => setType(e.target.value as "web" | "rss" | "json")}
            >
              <option value="rss">RSS / Atom (XML)</option>
              <option value="web">Web Page (HTML)</option>
              <option value="json">JSON API</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="modal-feed-desc">Description (Optional)</label>
            <input
              id="modal-feed-desc"
              type="text"
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. World breaking news, features and analysis"
            />
          </div>

          <div className="field">
            <label htmlFor="modal-feed-site">Website URL (Optional)</label>
            <input
              id="modal-feed-site"
              type="url"
              value={siteUrl}
              onChange={(e) => setSiteUrl(e.target.value)}
              placeholder="https://www.bbc.co.uk/news"
            />
          </div>

          {feedback && <div className="feedback-note error">{feedback}</div>}

          <div className="modal-footer">
            <button
              type="button"
              className="secondary-btn"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="primary-btn"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Adding..." : "Add source"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

