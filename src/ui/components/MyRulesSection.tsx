import React, { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./common/Icon";
import type { HydratedContentRecord, SourceRecord } from "../../db/schema";
import {
  DEFAULT_PREFERENCES_V2,
  canonicalizeTokenKey,
  computeMuteExpiresAt,
  ensurePreferencesV2,
  getRulesByAction,
  moveRuleInGroup,
  removeRule,
  reorderRulesInGroup,
  upsertRule,
  type ContentRule,
  type MuteDuration,
  type PreferencesV2,
  type RuleAction,
  type RuleKind,
} from "../../utils/preferences";
import { countRuleMatches, filterCleanEntities } from "../../utils/ranking";
import { useOptionalToast } from "../context/ToastContext";
import { BotAvatar } from "./common/BotAvatar";
import { RuleChipRow } from "./algorithm/RuleChipRow";
import { RuleTagChip } from "./algorithm/RuleTagChip";

export interface MyRulesSectionProps {
  items: HydratedContentRecord[];
  sources: SourceRecord[];
  preferences: PreferencesV2;
  onUpdatePreferences: (newPrefs: PreferencesV2) => void;
  onNavigateToFeedWithTag?: (tagName: string, type: "source" | "entity" | "category") => void;
  onOpenSourcesTab?: () => void;
  initialFilterTag?: string | null;
  initialAboutMe?: {
    userPreferencesNotes: string;
    assistantMasterDirective: string;
  };
}

interface CatalogCandidate {
  key: string;
  kind: RuleKind;
  label: string;
  count: number;
}

const VIEW_MODE_STORAGE_KEY = "valet_my_rules_view";

function readInitialViewMode(): "tags" | "list" {
  try {
    return window.localStorage.getItem(VIEW_MODE_STORAGE_KEY) === "list" ? "list" : "tags";
  } catch {
    return "tags";
  }
}

/**
 * Plain-language content steering page with Tags/List view, Normal divider, inline + Add tag, and drag-to-Bin.
 */
export function MyRulesSection({
  items,
  sources,
  preferences,
  onUpdatePreferences,
  onNavigateToFeedWithTag,
  initialFilterTag = null,
  initialAboutMe,
}: MyRulesSectionProps) {
  const toast = useOptionalToast();
  const prefs = useMemo(() => ensurePreferencesV2(preferences), [preferences]);
  const [viewMode, setViewMode] = useState<"tags" | "list">(readInitialViewMode);
  const [activeAddZone, setActiveAddZone] = useState<RuleAction | null>(
    initialFilterTag ? "more" : null
  );
  const [addQuery, setAddQuery] = useState(initialFilterTag || "");
  const [activePopoverKey, setActivePopoverKey] = useState<string | null>(null);
  const [draggingRuleKey, setDraggingRuleKey] = useState<string | null>(null);
  const [draggingNewCandidate, setDraggingNewCandidate] = useState<CatalogCandidate | null>(null);
  const [dragTarget, setDragTarget] = useState<{
    key: string;
    side: "before" | "after";
    action: RuleAction | "bin";
  } | null>(null);
  const [dragZoneHint, setDragZoneHint] = useState<string | null>(null);
  const [userNotes, setUserNotes] = useState<string>(
    initialAboutMe?.userPreferencesNotes ?? ""
  );
  const [masterDirective, setMasterDirective] = useState<string>(
    initialAboutMe?.assistantMasterDirective ?? ""
  );
  const [aboutLoaded, setAboutLoaded] = useState<boolean>(Boolean(initialAboutMe));
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [auditResult, setAuditResult] = useState<{
    score: number;
    clarity: string;
    unfilledPlaceholders: string[];
    contradictions: string[];
    suggestions: Array<{ title: string; description: string; improvedSnippet?: string }>;
  } | null>(null);
  const [isAuditingNotes, setIsAuditingNotes] = useState(false);
  const notesSaveTimerRef = useRef<number | null>(null);

  const runSupervisorAudit = async (notesText: string) => {
    if (!notesText.trim()) {
      setAuditResult(null);
      return;
    }
    setIsAuditingNotes(true);
    try {
      const auditRes = await fetch("/api/assistant/check-preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: notesText }),
      });
      if (auditRes.ok) {
        const auditData = await auditRes.json();
        if (auditData && typeof auditData.score === "number") {
          setAuditResult({
            score: auditData.score,
            clarity: String(auditData.clarity || "good"),
            unfilledPlaceholders: Array.isArray(auditData.unfilledPlaceholders)
              ? auditData.unfilledPlaceholders
              : [],
            contradictions: Array.isArray(auditData.contradictions)
              ? auditData.contradictions
              : [],
            suggestions: Array.isArray(auditData.suggestions)
              ? auditData.suggestions
              : [],
          });
        }
      }
    } catch {
      // Non-fatal
    } finally {
      setIsAuditingNotes(false);
    }
  };

  useEffect(() => {
    if (initialAboutMe) return;
    let active = true;
    fetch("/api/settings/ai")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.settings) return;
        const notes = data.settings.userPreferencesNotes || "";
        setUserNotes(notes);
        setMasterDirective(data.settings.assistantMasterDirective || "");
        setAboutLoaded(true);
        if (notes.trim()) {
          void runSupervisorAudit(notes);
        }
      })
      .catch(() => {
        if (active) setAboutLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [initialAboutMe]);

  useEffect(() => {
    return () => {
      if (notesSaveTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(notesSaveTimerRef.current);
      }
    };
  }, []);

  const handleChangeUserNotes = (nextText: string) => {
    setUserNotes(nextText);
    if (initialAboutMe) return;
    if (notesSaveTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(notesSaveTimerRef.current);
    }
    notesSaveTimerRef.current = window.setTimeout(async () => {
      setIsSavingNotes(true);
      try {
        await fetch("/api/settings/ai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userPreferencesNotes: nextText }),
        });
        await runSupervisorAudit(nextText);
      } catch {
        // Non-fatal
      } finally {
        setIsSavingNotes(false);
      }
    }, 800);
  };

  const handleApplyRefinement = (snippet: string) => {
    const trimmed = snippet.trim();
    if (!trimmed) return;
    const nextText = userNotes.trim() ? `${userNotes.trim()}\n${trimmed}` : trimmed;
    handleChangeUserNotes(nextText);
    toast?.success("Refinement added to About Me.");
  };

  const handleUpdateExecutiveGuidance = async () => {
    if (initialAboutMe) return;
    setIsSynthesizing(true);
    try {
      const res = await fetch("/api/assistant/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: userNotes }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to update executive guidance");
      }
      if (data?.masterDirective) {
        setMasterDirective(data.masterDirective);
      }
      toast?.success("Executive guidance updated (rules take priority).");
    } catch (err) {
      toast?.error(
        err instanceof Error ? err.message : "Failed to update executive guidance"
      );
    } finally {
      setIsSynthesizing(false);
    }
  };

  const moreRules = useMemo(() => getRulesByAction(prefs, "more"), [prefs]);
  const lessRules = useMemo(() => getRulesByAction(prefs, "less"), [prefs]);
  const blockRules = useMemo(() => getRulesByAction(prefs, "block"), [prefs]);

  const isAnyDragging = Boolean(draggingRuleKey || draggingNewCandidate);

  const handleChangeViewMode = (mode: "tags" | "list") => {
    setViewMode(mode);
    setActivePopoverKey(null);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  };

  // Searchable catalog of topics, entities, and sources from current library
  const catalog = useMemo(() => {
    const map = new Map<string, CatalogCandidate>();
    const addCandidate = (kind: RuleKind, rawLabel: string) => {
      const canon = canonicalizeTokenKey(rawLabel);
      if (!canon || canon === "general") return;
      const fullKey = `${kind}:${canon}`;
      const existing = map.get(fullKey);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(fullKey, {
          key: fullKey,
          kind,
          label:
            kind === "topic"
              ? rawLabel.trim().charAt(0).toUpperCase() + rawLabel.trim().slice(1)
              : rawLabel.trim(),
          count: 1,
        });
      }
    };

    for (const src of sources) {
      addCandidate("source", src.name);
    }
    for (const item of items) {
      if (item.source_name) {
        addCandidate("source", item.source_name);
      }
      if (item.analysis?.category) {
        addCandidate("topic", item.analysis.category);
      }
      for (const ent of filterCleanEntities(item.analysis?.keyEntities, item.source_name)) {
        addCandidate("entity", ent);
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label)
    );
  }, [items, sources]);

  const addMatches = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    if (!q) return catalog.slice(0, 8);
    return catalog.filter((c) => c.label.toLowerCase().includes(q)).slice(0, 8);
  }, [catalog, addQuery]);

  const impactByRuleKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const rule of [...moreRules, ...lessRules, ...blockRules]) {
      map.set(rule.key, countRuleMatches(rule, items));
    }
    return map;
  }, [moreRules, lessRules, blockRules, items]);

  const notifyIfSourceChanged = (kind: RuleKind) => {
    if (kind === "source") {
      toast?.info("Source priority updated — this stays in sync with Sources.");
    }
  };

  const handleSetRuleAction = (
    kind: RuleKind,
    label: string,
    action: RuleAction,
    muteDuration?: MuteDuration
  ) => {
    const expiresAt =
      action === "block" && muteDuration ? computeMuteExpiresAt(muteDuration) : undefined;
    const next = upsertRule(prefs, {
      kind,
      label,
      action,
      expiresAt,
      insertAtTop: action !== "block",
    });
    onUpdatePreferences(next);
    notifyIfSourceChanged(kind);
  };

  const handleDeleteRule = (rule: ContentRule) => {
    onUpdatePreferences(removeRule(prefs, rule.key));
    notifyIfSourceChanged(rule.kind);
    toast?.info(`Removed rule for "${rule.label}" (back to Normal).`);
  };

  const clearDragState = () => {
    setDraggingRuleKey(null);
    setDraggingNewCandidate(null);
    setDragTarget(null);
    setDragZoneHint(null);
  };

  const computeDragHint = (
    targetAction: RuleAction | "bin",
    targetRule?: ContentRule,
    side?: "before" | "after"
  ) => {
    if (targetAction === "bin") {
      return "Drop to remove rule (back to Normal)";
    }
    if (draggingNewCandidate) {
      return targetAction === "more"
        ? `Adding "${draggingNewCandidate.label}" above Normal (boosted)`
        : targetAction === "less"
          ? `Adding "${draggingNewCandidate.label}" below Normal (reduced)`
          : `Blocking "${draggingNewCandidate.label}"`;
    }
    if (!draggingRuleKey) return null;
    const dragged = prefs.rules[draggingRuleKey];
    if (!dragged) return null;

    if (targetAction === "block") {
      return dragged.action === "block" ? "Reordering blocked rules" : "Moving to Blocked";
    }
    if (dragged.action === "block") {
      return targetAction === "more"
        ? "Unblocking → Boost above Normal"
        : "Unblocking → Push below Normal";
    }
    if (dragged.action !== targetAction) {
      return targetAction === "less"
        ? "Moving to lower priority than normal articles"
        : "Moving above normal articles (boosted)";
    }
    if (!targetRule) return null;
    const group = targetAction === "more" ? moreRules : lessRules;
    const fromIdx = group.findIndex((r) => r.key === draggingRuleKey);
    const toIdx = group.findIndex((r) => r.key === targetRule.key);
    const effectiveTo = side === "after" ? toIdx + 1 : toIdx;
    if (effectiveTo <= fromIdx) return "Raising priority";
    return "Lowering priority";
  };

  const handleDropOnRule = (targetRule: ContentRule, side: "before" | "after" = "before") => {
    if (draggingNewCandidate) {
      let nextPrefs = upsertRule(prefs, {
        kind: draggingNewCandidate.kind,
        label: draggingNewCandidate.label,
        action: targetRule.action,
      });
      const newKey = `${draggingNewCandidate.kind}:${canonicalizeTokenKey(draggingNewCandidate.label)}`;
      const keys = getRulesByAction(nextPrefs, targetRule.action)
        .map((r) => r.key)
        .filter((k) => k !== newKey);
      const targetIdx = keys.indexOf(targetRule.key);
      const insertIdx =
        targetIdx === -1 ? keys.length : side === "after" ? targetIdx + 1 : targetIdx;
      keys.splice(insertIdx, 0, newKey);
      onUpdatePreferences(reorderRulesInGroup(nextPrefs, targetRule.action, keys));
      notifyIfSourceChanged(draggingNewCandidate.kind);
      setAddQuery("");
      setActiveAddZone(null);
      clearDragState();
      return;
    }

    if (!draggingRuleKey || draggingRuleKey === targetRule.key) {
      clearDragState();
      return;
    }
    const dragged = prefs.rules[draggingRuleKey];
    if (!dragged) {
      clearDragState();
      return;
    }

    let nextPrefs = prefs;
    if (dragged.action !== targetRule.action) {
      nextPrefs = upsertRule(nextPrefs, {
        kind: dragged.kind,
        label: dragged.label,
        action: targetRule.action,
      });
    }

    const keys = getRulesByAction(nextPrefs, targetRule.action)
      .map((r) => r.key)
      .filter((k) => k !== draggingRuleKey);
    const targetIdx = keys.indexOf(targetRule.key);
    const insertIdx =
      targetIdx === -1 ? keys.length : side === "after" ? targetIdx + 1 : targetIdx;
    keys.splice(insertIdx, 0, draggingRuleKey);

    onUpdatePreferences(reorderRulesInGroup(nextPrefs, targetRule.action, keys));
    notifyIfSourceChanged(dragged.kind);
    clearDragState();
  };

  const handleDropOnZone = (action: RuleAction | "bin", insertAtTop = false) => {
    if (action === "bin") {
      if (draggingRuleKey && prefs.rules[draggingRuleKey]) {
        handleDeleteRule(prefs.rules[draggingRuleKey]);
      }
      clearDragState();
      return;
    }

    if (draggingNewCandidate) {
      handleSetRuleAction(draggingNewCandidate.kind, draggingNewCandidate.label, action);
      setAddQuery("");
      setActiveAddZone(null);
      clearDragState();
      return;
    }

    if (!draggingRuleKey) return;
    const dragged = prefs.rules[draggingRuleKey];
    if (!dragged) {
      clearDragState();
      return;
    }
    const nextPrefs = upsertRule(prefs, {
      kind: dragged.kind,
      label: dragged.label,
      action,
      insertAtTop,
    });
    onUpdatePreferences(nextPrefs);
    notifyIfSourceChanged(dragged.kind);
    clearDragState();
  };

  const summaryParts: string[] = [];
  if (moreRules.length > 0) {
    summaryParts.push(
      `more of ${moreRules.slice(0, 3).map((r) => r.label).join(", ")}${moreRules.length > 3 ? ` (+${moreRules.length - 3})` : ""}`
    );
  }
  if (lessRules.length > 0) {
    summaryParts.push(
      `less of ${lessRules.slice(0, 3).map((r) => r.label).join(", ")}${lessRules.length > 3 ? ` (+${lessRules.length - 3})` : ""}`
    );
  }
  if (blockRules.length > 0) {
    summaryParts.push(
      `blocking ${blockRules.slice(0, 3).map((r) => r.label).join(", ")}${blockRules.length > 3 ? ` (+${blockRules.length - 3})` : ""}`
    );
  }

  const totalRuleCount = moreRules.length + lessRules.length + blockRules.length;
  const priorityCount = moreRules.length + lessRules.length;

  const renderNavHandler = (rule: ContentRule) =>
    onNavigateToFeedWithTag
      ? () =>
          onNavigateToFeedWithTag(
            rule.label,
            rule.kind === "source" ? "source" : rule.kind === "entity" ? "entity" : "category"
          )
      : undefined;

  const renderTagChip = (rule: ContentRule, idx: number, totalInZone: number) => (
    <RuleTagChip
      key={rule.key}
      rule={rule}
      rankInZone={idx}
      totalInZone={totalInZone}
      impactCount={impactByRuleKey.get(rule.key) ?? 0}
      isDragging={draggingRuleKey === rule.key}
      isAnyDragging={isAnyDragging}
      isOpen={activePopoverKey === rule.key}
      onOpenChange={(open) => setActivePopoverKey(open ? rule.key : null)}
      insertSide={dragTarget?.key === rule.key ? dragTarget.side : null}
      onChangeAction={(nextAction, muteDuration) =>
        handleSetRuleAction(rule.kind, rule.label, nextAction, muteDuration)
      }
      onRemove={() => handleDeleteRule(rule)}
      onShowInFeed={renderNavHandler(rule)}
      onDragStart={(e) => {
        setActivePopoverKey(null);
        setDraggingRuleKey(rule.key);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!isAnyDragging || draggingRuleKey === rule.key) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const side: "before" | "after" =
          e.clientX < rect.left + rect.width / 2 ? "before" : "after";
        if (dragTarget?.key !== rule.key || dragTarget?.side !== side) {
          setDragTarget({ key: rule.key, side, action: rule.action });
          setDragZoneHint(computeDragHint(rule.action, rule, side));
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const side = dragTarget?.key === rule.key ? dragTarget.side : "before";
        handleDropOnRule(rule, side);
      }}
      onDragEnd={clearDragState}
    />
  );

  const renderListRow = (rule: ContentRule, globalIdx: number, totalPriority: number) => (
    <RuleChipRow
      key={rule.key}
      rule={rule}
      isFirstInPriority={globalIdx === 0}
      isLastInPriority={globalIdx === totalPriority - 1}
      impactCount={impactByRuleKey.get(rule.key) ?? 0}
      isDragging={draggingRuleKey === rule.key}
      isDragOver={dragTarget?.key === rule.key}
      onChangeAction={(nextAction, muteDuration) =>
        handleSetRuleAction(rule.kind, rule.label, nextAction, muteDuration)
      }
      onMove={(dir) => {
        onUpdatePreferences(moveRuleInGroup(prefs, rule.key, dir));
        notifyIfSourceChanged(rule.kind);
      }}
      onRemove={() => handleDeleteRule(rule)}
      onShowInFeed={renderNavHandler(rule)}
      onDragStart={(e) => {
        setDraggingRuleKey(rule.key);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!isAnyDragging || draggingRuleKey === rule.key) return;
        if (dragTarget?.key !== rule.key) {
          setDragTarget({ key: rule.key, side: "before", action: rule.action });
          setDragZoneHint(computeDragHint(rule.action, rule, "before"));
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        handleDropOnRule(rule, "before");
      }}
      onDragEnd={clearDragState}
    />
  );

  const renderInlineAdder = (zoneAction: RuleAction) => {
    const isExpanded = activeAddZone === zoneAction;
    if (!isExpanded) {
      return (
        <button
          type="button"
          className="rule-add-ghost-btn"
          onClick={() => {
            setActivePopoverKey(null);
            setActiveAddZone(zoneAction);
            setAddQuery("");
          }}
        >
          + Add tag
        </button>
      );
    }

    const customLabel = addQuery.trim();
    const hasExactMatch = addMatches.some(
      (m) => m.label.toLowerCase() === customLabel.toLowerCase()
    );

    return (
      <div className="rule-inline-adder">
        <form
          className="rule-inline-adder-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!customLabel) return;
            const first = addMatches[0];
            if (first && first.label.toLowerCase() === customLabel.toLowerCase()) {
              handleSetRuleAction(first.kind, first.label, zoneAction, zoneAction === "block" ? "forever" : undefined);
            } else {
              handleSetRuleAction("topic", customLabel, zoneAction, zoneAction === "block" ? "forever" : undefined);
            }
            setAddQuery("");
            setActiveAddZone(null);
          }}
        >
          <input
            type="search"
            autoFocus
            className="rule-inline-adder-input"
            placeholder="Type & press Enter, or drag a match…"
            aria-label={`Add tag to ${zoneAction}`}
            value={addQuery}
            onChange={(e) => setAddQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setAddQuery("");
                setActiveAddZone(null);
              }
            }}
          />
          <button
            type="button"
            className="rule-inline-adder-close"
            aria-label="Cancel adding tag"
            onClick={() => {
              setAddQuery("");
              setActiveAddZone(null);
            }}
          >
            ×
          </button>
        </form>

        <div className="rule-inline-suggestions">
          {customLabel && !hasExactMatch && (
            <button
              type="button"
              draggable
              className="rule-inline-suggestion is-custom"
              onDragStart={(e) => {
                setDraggingNewCandidate({
                  key: `topic:${canonicalizeTokenKey(customLabel)}`,
                  kind: "topic",
                  label: customLabel,
                  count: 0,
                });
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={clearDragState}
              onClick={() => {
                handleSetRuleAction("topic", customLabel, zoneAction, zoneAction === "block" ? "forever" : undefined);
                setAddQuery("");
                setActiveAddZone(null);
              }}
            >
              ⠿ + &ldquo;{customLabel}&rdquo;
            </button>
          )}
          {addMatches.map((cand) => (
            <button
              key={cand.key}
              type="button"
              draggable
              className="rule-inline-suggestion"
              title="Click to add here, or drag into any zone"
              onDragStart={(e) => {
                setDraggingNewCandidate(cand);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={clearDragState}
              onClick={() => {
                handleSetRuleAction(cand.kind, cand.label, zoneAction, zoneAction === "block" ? "forever" : undefined);
                setAddQuery("");
                setActiveAddZone(null);
              }}
            >
              ⠿ <span className="rule-tag-kind">{cand.kind}</span> {cand.label}
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="my-rules-section">
      <header className="my-rules-header">
        <div className="my-rules-header-copy">
          <h2>My Algorithm</h2>
          <p className="muted">
            {summaryParts.length > 0
              ? `You see ${summaryParts.join(" · ")}.`
              : "Shape your feed with rules and About Me context. Explicit rules always take priority."}
          </p>
        </div>

        <div className="my-rules-header-tools">
          {dragZoneHint && (
            <span className="my-rules-drag-hint" role="status">
              {dragZoneHint}
            </span>
          )}
          <span className="my-rules-count-pill">{priorityCount}</span>
        </div>
      </header>

      {/* Main Content: Unified Priority Tags with Normal Divider */}
      <section className="my-rules-group" aria-label="Priority rules">
        <div className="my-rules-tags-zones">
          <div
            className="my-rules-tag-cloud"
            onDragOver={(e) => {
              e.preventDefault();
              if (!dragTarget) setDragZoneHint(computeDragHint("more"));
            }}
            onDrop={(e) => {
              e.preventDefault();
              handleDropOnZone("more", false);
            }}
          >
            {moreRules.map((rule, idx) => renderTagChip(rule, idx, moreRules.length))}
            {renderInlineAdder("more")}
          </div>

          <div
            className={`my-rules-normal-divider ${draggingRuleKey ? "is-drop-ready" : ""} ${
              dragTarget?.action === "bin" ? "is-drag-over" : ""
            }`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragTarget({ key: "__normal_bin__", side: "before", action: "bin" });
              setDragZoneHint(computeDragHint("bin"));
            }}
            onDrop={(e) => {
              e.preventDefault();
              handleDropOnZone("bin");
            }}
          >
            <span>
              {draggingRuleKey ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Icon name="trash" size="xs" /> Drop onto Normal to remove rule
                </span>
              ) : (
                "Normal (un-ruled articles)"
              )}
            </span>
          </div>

          <div
            className="my-rules-tag-cloud"
            onDragOver={(e) => {
              e.preventDefault();
              if (!dragTarget) setDragZoneHint(computeDragHint("less"));
            }}
            onDrop={(e) => {
              e.preventDefault();
              handleDropOnZone("less", false);
            }}
          >
            {lessRules.map((rule, idx) => renderTagChip(rule, idx, lessRules.length))}
            {renderInlineAdder("less")}
          </div>

          <div
            className={`my-rules-normal-divider ${dragTarget?.key === "__block_zone__" ? "is-drag-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragTarget({ key: "__block_zone__", side: "before", action: "block" });
              setDragZoneHint(computeDragHint("block"));
            }}
            onDrop={(e) => {
              e.preventDefault();
              handleDropOnZone("block", false);
            }}
          >
            <span>Blocked &amp; Snoozed (hidden from feed)</span>
          </div>

          <div
            className="my-rules-tag-cloud"
            onDragOver={(e) => {
              e.preventDefault();
              setDragTarget({ key: "__block_zone__", side: "before", action: "block" });
              setDragZoneHint(computeDragHint("block"));
            }}
            onDrop={(e) => {
              e.preventDefault();
              handleDropOnZone("block", false);
            }}
          >
            {blockRules.map((rule, idx) => renderTagChip(rule, idx, blockRules.length))}
            {renderInlineAdder("block")}
          </div>
        </div>
      </section>

      {/* About Me & Executive Guidance (merged concept: rules take priority, text handles nuances) */}
      <section className="my-rules-group my-algorithm-about-card" aria-label="About Me and Executive Guidance">
        <div className="my-rules-group-header">
          <div>
            <h3>About Me &amp; Nuances</h3>
            <p className="muted">
              Personal background, hometown, tone, and subtle exceptions. Explicit rules above always take priority over this text.
            </p>
          </div>
          <div className="my-rules-header-tools">
            {isSavingNotes && <span className="muted">Saving…</span>}
            {isAuditingNotes && <span className="muted">Supervisor checking…</span>}
            {auditResult && (
              <span className="my-rules-count-pill" title={`Supervisor clarity: ${auditResult.clarity}`}>
                Supervisor {auditResult.score}/100
              </span>
            )}
          </div>
        </div>

        <div className="my-algorithm-about-split">
          <textarea
            id="myAlgorithmAboutMe"
            className="my-algorithm-textarea"
            rows={7}
            aria-label="About me and personal context"
            disabled={!aboutLoaded}
            value={userNotes}
            onChange={(e) => handleChangeUserNotes(e.target.value)}
            placeholder="E.g. I live in London and want deep technical analysis rather than short summaries. Keep Wrexham AFC updates even though Sport is blocked."
          />

          <aside className="my-algorithm-supervisor-pane" aria-label="Supervisor review">
            <div className="my-algorithm-supervisor-header">
              <div className="my-algorithm-bot-title">
                <BotAvatar bot="supervisor" size="xs" />
                <strong>Supervisor Review</strong>
              </div>
              <div className="my-algorithm-supervisor-tools">
                {auditResult && (
                  <span className={`clarity-badge ${auditResult.clarity}`}>
                    {auditResult.clarity.replace("_", " ")}
                  </span>
                )}
                <button
                  type="button"
                  className="rule-link-btn"
                  disabled={isAuditingNotes || !userNotes.trim()}
                  onClick={() => void runSupervisorAudit(userNotes)}
                >
                  {isAuditingNotes ? "Checking…" : "Check"}
                </button>
              </div>
            </div>

            {!auditResult ? (
              <p className="muted">
                {isAuditingNotes
                  ? "Supervisor is reviewing your notes on your local LLM…"
                  : "Supervisor feedback on clarity, contradictions, and missing details appears here."}
              </p>
            ) : (
              <div className="my-algorithm-supervisor-body">
                {auditResult.unfilledPlaceholders.length > 0 && (
                  <div className="my-algorithm-supervisor-warn">
                    Unfilled placeholders: {auditResult.unfilledPlaceholders.join(", ")}
                  </div>
                )}
                {auditResult.contradictions.length > 0 && (
                  <div className="my-algorithm-supervisor-warn">
                    Contradictions: {auditResult.contradictions.join("; ")}
                  </div>
                )}
                {auditResult.suggestions.length === 0 ? (
                  <p className="muted">Looks clear and ready.</p>
                ) : (
                  auditResult.suggestions.map((sug, idx) => (
                    <div key={idx} className="my-algorithm-supervisor-item">
                      <div className="my-algorithm-supervisor-title">{sug.title}</div>
                      <div className="my-algorithm-supervisor-desc">{sug.description}</div>
                      {sug.improvedSnippet && (
                        <button
                          type="button"
                          className="rule-link-btn"
                          onClick={() => handleApplyRefinement(sug.improvedSnippet!)}
                        >
                          + Apply refinement
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </aside>
        </div>

        <div className="my-algorithm-guidance-block">
          <div className="my-algorithm-guidance-header">
            <div>
              <div className="my-algorithm-bot-title">
                <BotAvatar bot="assistant" size="xs" />
                <strong>Executive Guidance</strong>
              </div>
              <p className="muted">
                Synthesized by Assistant for Scout &amp; Reader — considers your rules, About Me notes, and read/favourited articles.
              </p>
            </div>
            <button
              type="button"
              className="secondary-btn my-algorithm-bot-btn"
              disabled={isSynthesizing}
              onClick={() => void handleUpdateExecutiveGuidance()}
            >
              <BotAvatar bot="assistant" size="xs" />
              <span>{isSynthesizing ? "Assistant updating…" : "Update"}</span>
            </button>
          </div>
          {isSynthesizing && (
            <div className="my-algorithm-bot-progress" role="status">
              <span className="disc-spinner" aria-hidden="true" />
              <span>
                Assistant is synthesizing your rules and About Me notes on your local LLM (usually 10–30s)…
              </span>
            </div>
          )}
          <p className="my-algorithm-guidance-text">
            {masterDirective ||
              "No executive guidance synthesized yet. Add personal context above and click Update."}
          </p>
        </div>
      </section>

      {totalRuleCount > 0 && (
        <div className="my-rules-quiet-footer">
          <button
            type="button"
            className="rule-reset-quiet-btn"
            onClick={() => {
              if (
                window.confirm(
                  `Reset all ${totalRuleCount} rules back to Normal? Your article votes stay intact.`
                )
              ) {
                onUpdatePreferences({
                  ...DEFAULT_PREFERENCES_V2,
                  articleVotes: prefs.articleVotes,
                });
              }
            }}
          >
            Reset all rules
          </button>
        </div>
      )}
    </div>
  );
}
