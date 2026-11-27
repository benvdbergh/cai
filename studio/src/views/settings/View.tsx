import { useMemo, useState, type CSSProperties } from "react";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import {
  HEALTH_CHECKS,
  LEVELS,
  MODEL_FILES,
  SCHEDULES,
  autonomyRows,
  buildDiff,
  defaultFixture,
  emptyOverride,
  highlightCss,
  indexRows,
  overrideError,
  parseWorkspaceYaml,
  readOverrides,
  valuesFromYaml,
  type Level,
  type SettingRow,
  type SettingsFixture,
  type SettingsOverride,
} from "./settingsModel.ts";

export type { SettingsFixture } from "./settingsModel.ts";
export { defaultFixture } from "./settingsModel.ts";

export interface ViewProps {
  fixture?: SettingsFixture;
}

const pageStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 16,
  maxWidth: "64rem",
  padding: 16,
};

const stackStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 8,
};

const wrapStyle: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: 8,
  alignItems: "center",
};

const LEVEL_LABEL: Record<Level, string> = {
  auto: "auto",
  notify: "notify",
  propose: "propose",
  blocked: "blocked",
};

function classId(key: string): string {
  return key.startsWith("autonomy.") ? key.slice("autonomy.".length) : key;
}

function bandFor(row: SettingRow, value: string): string {
  if (row.key === "studio.highlight_color" && value !== "theme" && !/^#[0-9a-fA-F]{6}$/.test(value)) return "cai-band-fail";
  return value === row.defaultValue ? "cai-band-ok" : "cai-band-warn";
}

function SettingLine(props: {
  row: SettingRow;
  value: string;
  onChange?: (value: string) => void;
}) {
  const { row, value, onChange } = props;
  const band = bandFor(row, value);
  return (
    <div className="cai-row" data-setting-key={row.key} style={wrapStyle}>
      <span style={{ flex: "1 1 16rem" }}>
        <span>{row.key}</span>
        <span className="cai-muted" style={{ display: "block" }}>
          {row.meaning}
        </span>
      </span>
      {row.control === "readonly" || !onChange ? (
        <span className={band} style={{ width: "12rem" }}>{value}</span>
      ) : (
        <input
          className={`cai-input ${band}`}
          aria-label={row.key}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          style={{ width: "12rem" }}
        />
      )}
      <span className="cai-muted" style={{ width: "14rem" }}>{`Default ${row.defaultValue}`}</span>
    </div>
  );
}

function LevelMatrix(props: {
  draft: Record<string, string>;
  onPick: (key: string, level: Level) => void;
}) {
  return (
    <div className="cai-list">
      {autonomyRows.map((row) => {
        const current = props.draft[row.key] ?? row.defaultValue;
        return (
          <div key={row.key} className="cai-row" data-autonomy-row="" data-setting-key={row.key} style={wrapStyle}>
            <span style={{ flex: "1 1 18rem" }}>
              <span>{row.meaning}</span>
              <span className="cai-muted" style={{ display: "block" }}>{row.key}</span>
              {row.note ? <span className="cai-muted" style={{ display: "block" }}>{row.note}</span> : null}
            </span>
            <div role="group" aria-label={row.meaning} style={wrapStyle}>
              {LEVELS.map((level) => {
                const disabled = row.disableLevels?.includes(level) ?? false;
                const selected = current === level;
                return (
                  <button
                    key={level}
                    type="button"
                    className={selected ? "cai-button cai-button-primary" : "cai-button"}
                    aria-pressed={selected}
                    disabled={disabled}
                    onClick={() => {
                      if (disabled) return;
                      props.onPick(row.key, level);
                    }}
                  >
                    {LEVEL_LABEL[level]}
                  </button>
                );
              })}
            </div>
            <span className={current === row.defaultValue ? "cai-band-ok" : "cai-band-warn"}>
              {`Default ${row.defaultValue}`}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function OverrideForm(props: {
  form: SettingsOverride;
  error: string;
  existing: SettingsOverride[];
  onChange: (next: SettingsOverride) => void;
  onAdd: () => void;
}) {
  return (
    <div style={stackStyle}>
      <p className="cai-muted">An override names a profile, a domain, an input type, or a target type.</p>
      {props.existing.length === 0 ? <p className="cai-muted">The fixture has no overrides.</p> : (
        <ul className="cai-list">
          {props.existing.map((item) => (
            <li key={`${item.classId}-${item.level}-${item.profile}-${item.domain}-${item.inputType}-${item.targetType}`} className="cai-row">
              {`${item.classId} ${item.level}`}
            </li>
          ))}
        </ul>
      )}
      <div style={wrapStyle}>
        <label>
          <span className="cai-muted">Class</span>
          <select
            className="cai-input"
            aria-label="Override class"
            value={props.form.classId}
            onChange={(event) => props.onChange({ ...props.form, classId: event.target.value })}
          >
            {autonomyRows.map((row) => {
              const id = classId(row.key);
              return <option key={id} value={id}>{id}</option>;
            })}
          </select>
        </label>
        <label>
          <span className="cai-muted">Level</span>
          <select
            className="cai-input"
            aria-label="Override level"
            value={props.form.level}
            onChange={(event) => props.onChange({ ...props.form, level: event.target.value })}
          >
            {LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
          </select>
        </label>
        <input className="cai-input" aria-label="Override profile" placeholder="Profile" value={props.form.profile} onChange={(event) => props.onChange({ ...props.form, profile: event.target.value })} />
        <input className="cai-input" aria-label="Override domain" placeholder="Domain" value={props.form.domain} onChange={(event) => props.onChange({ ...props.form, domain: event.target.value })} />
        <input className="cai-input" aria-label="Override input type" placeholder="Input type" value={props.form.inputType} onChange={(event) => props.onChange({ ...props.form, inputType: event.target.value })} />
        <input className="cai-input" aria-label="Override target type" placeholder="Target type" value={props.form.targetType} onChange={(event) => props.onChange({ ...props.form, targetType: event.target.value })} />
        <button type="button" className="cai-button" onClick={props.onAdd}>Add override</button>
      </div>
      {props.error ? <p className="cai-band-fail" role="alert">{props.error}</p> : null}
    </div>
  );
}

/** Settings view. The fixture holds the current yaml text. The view does not write a file. */
export function View(props: ViewProps = {}) {
  const fixture = props.fixture ?? defaultFixture;
  const status = fixture.status ?? "ready";
  const initial = useMemo(() => valuesFromYaml(fixture.yaml), [fixture.yaml]);
  const existing = useMemo(() => readOverrides(parseWorkspaceYaml(fixture.yaml)), [fixture.yaml]);
  const [draft, setDraft] = useState(initial);
  const [added, setAdded] = useState<SettingsOverride[]>([]);
  const [form, setForm] = useState<SettingsOverride>(emptyOverride);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [seenYaml, setSeenYaml] = useState(fixture.yaml);

  if (seenYaml !== fixture.yaml) {
    setSeenYaml(fixture.yaml);
    setDraft(initial);
    setAdded([]);
    setForm(emptyOverride());
    setFormError("");
    setNotice("");
  }

  if (status === "loading") {
    return (
      <div className="cai-shell" style={pageStyle}>
        <LoadingState label="Loading settings" />
      </div>
    );
  }
  if (status === "error") {
    return (
      <div className="cai-shell" style={pageStyle}>
        <ErrorState
          title="Settings did not load"
          detail={fixture.errorDetail ?? "The view cannot read the workspace settings."}
          onRetry={() => setNotice("")}
        />
      </div>
    );
  }
  if (status === "empty") {
    return (
      <div className="cai-shell" style={pageStyle}>
        <EmptyState
          title="No workspace settings"
          detail="The fixture has no workspace.yaml text."
          actionLabel="Reload"
          onAction={() => setNotice("")}
        />
      </div>
    );
  }

  const highlight = draft["studio.highlight_color"] ?? "theme";
  const savedHighlight = initial["studio.highlight_color"] ?? "theme";
  const cssValue = highlightCss(highlight, savedHighlight);
  const diff = buildDiff(initial, draft, added);
  const highlightInvalid = highlight.length > 0 && highlight !== "theme" && !/^#[0-9a-fA-F]{6}$/.test(highlight);
  const previewStyle: CSSProperties = { ...pageStyle, ["--cai-highlight" as string]: cssValue };

  function setValue(key: string, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
    setNotice("");
  }

  function addOverride() {
    const error = overrideError(form);
    if (error) {
      setFormError(error);
      return;
    }
    setAdded((current) => [...current, form]);
    setForm(emptyOverride());
    setFormError("");
    setNotice("");
  }

  function discard() {
    setDraft(initial);
    setAdded([]);
    setForm(emptyOverride());
    setFormError("");
    setNotice("The view restored the fixture values.");
  }

  const textRows = indexRows.filter((row) => row.section === "thresholds");
  const rankRows = indexRows.filter((row) => row.section === "ranking");

  return (
    <div className="cai-shell" data-testid="settings-preview" style={previewStyle}>
      <header style={stackStyle}>
        <h1 style={{ margin: 0 }}>Settings</h1>
        <p className="cai-muted" style={{ margin: 0 }}>These settings stay in the workspace.</p>
        <p className="cai-muted" style={{ margin: 0 }}>The embedding provider default is local. The agent provider default is none.</p>
        {fixture.hostedProvider ? (
          <p role="status" aria-label="Hosted provider" className="cai-band-warn" style={{ margin: 0 }}>
            A hosted embedding provider or a hosted model provider is on.
          </p>
        ) : null}
      </header>

      <section role="region" aria-label="Appearance" style={stackStyle}>
        <h2 style={{ margin: 0 }}>Appearance</h2>
        <p className="cai-muted" style={{ margin: 0 }}>Colors follow the VS Code theme.</p>
        <p className="cai-muted" style={{ margin: 0 }}>The highlight color is the accent for selection, focus, and primary buttons.</p>
        <div className="cai-row" data-setting-key="studio.highlight_color" style={wrapStyle}>
          <span>Highlight color</span>
          <input
            className={`cai-input ${highlightInvalid ? "cai-band-fail" : highlight === "theme" ? "cai-band-ok" : "cai-band-warn"}`}
            aria-label="Highlight color"
            aria-invalid={highlightInvalid}
            value={highlight}
            onChange={(event) => setValue("studio.highlight_color", event.target.value)}
          />
          <span className="cai-muted">Default theme</span>
        </div>
        <p className="cai-muted" style={{ margin: 0 }}>Use theme or a six-digit hex color. Example: #112233.</p>
        {highlightInvalid ? <p className="cai-band-fail" role="alert">Use theme or a six-digit hex color.</p> : null}
      </section>

      <section role="region" aria-label="Autonomy matrix" style={stackStyle}>
        <h2 style={{ margin: 0 }}>Autonomy matrix</h2>
        <p className="cai-muted" style={{ margin: 0 }}>One level applies to each action class. The default sits beside the value.</p>
        <p className="cai-muted" style={{ margin: 0 }}>Agents cannot change these settings.</p>
        <LevelMatrix draft={draft} onPick={(key, level) => setValue(key, level)} />
        <OverrideForm form={form} error={formError} existing={existing} onChange={setForm} onAdd={addOverride} />
      </section>

      <section role="region" aria-label="Search ranking" style={stackStyle}>
        <h2 style={{ margin: 0 }}>Search ranking</h2>
        <p className="cai-muted" style={{ margin: 0 }}>Priority uses the floor, the half-life, and the use bonus. 03 owns the priority formula.</p>
        <div className="cai-list">
          {rankRows.map((row) => (
            <SettingLine key={row.key} row={row} value={draft[row.key] ?? row.defaultValue} onChange={(value) => setValue(row.key, value)} />
          ))}
        </div>
      </section>

      <section role="region" aria-label="Thresholds and behavior" style={stackStyle}>
        <h2 style={{ margin: 0 }}>Thresholds and behavior</h2>
        <p className="cai-muted" style={{ margin: 0 }}>The 5-second vault poll is a fixed default. It is not a setting.</p>
        <div className="cai-list">
          {textRows.map((row) => (
            <SettingLine
              key={row.key}
              row={row}
              value={draft[row.key] ?? row.defaultValue}
              onChange={row.control === "text" ? (value) => setValue(row.key, value) : undefined}
            />
          ))}
        </div>
        <h3 style={{ margin: 0 }}>Health check thresholds</h3>
        <p className="cai-muted" style={{ margin: 0 }}>The warn value and the fail value come from 01. 01 gives no numeric weight.</p>
        <ul className="cai-list" aria-label="Health check thresholds">
          {HEALTH_CHECKS.map((check) => (
            <li key={check.name} className="cai-row" style={wrapStyle}>
              <span style={{ flex: "1 1 12rem" }}>{check.name}</span>
              <span>{`Warn ${check.warn}`}</span>
              <span>{`Fail ${check.fail}`}</span>
            </li>
          ))}
        </ul>
        <h3 style={{ margin: 0 }}>Schedule triggers</h3>
        <p className="cai-muted" style={{ margin: 0 }}>The trigger comes from the automation catalog.</p>
        <ul className="cai-list" aria-label="Schedule triggers">
          {SCHEDULES.map((item) => (
            <li key={item.name} className="cai-row" style={wrapStyle}>
              <span style={{ flex: "1 1 16rem" }}>{item.name}</span>
              <span className="cai-muted">{item.trigger}</span>
            </li>
          ))}
        </ul>
      </section>

      <section role="region" aria-label="Domains and vocabulary" style={stackStyle}>
        <h2 style={{ margin: 0 }}>Domains and vocabulary</h2>
        <ul className="cai-list">
          {MODEL_FILES.map((file) => (
            <li key={file.file} className="cai-row" style={wrapStyle}>
              <span>{file.file}</span>
              <span className="cai-muted">{file.what}</span>
            </li>
          ))}
        </ul>
        <p className="cai-muted" style={{ margin: 0 }}>This list is read-only. Edit the files in the editor.</p>
      </section>

      <section role="region" aria-label="Diff for workspace.yaml" style={stackStyle}>
        <h2 style={{ margin: 0 }}>Diff for workspace.yaml</h2>
        <p className="cai-muted" style={{ margin: 0 }}>Do not write workspace.yaml before you read the diff.</p>
        <pre className="cai-list" data-testid="settings-diff">{diff.length > 0 ? diff.join("\n") : "No pending changes."}</pre>
        <div style={wrapStyle}>
          <button
            type="button"
            className="cai-button-primary"
            disabled={diff.length === 0}
            onClick={() => setNotice("The view does not write workspace.yaml.")}
          >
            Write workspace.yaml
          </button>
          <button type="button" className="cai-button" disabled={diff.length === 0} onClick={discard}>
            Discard
          </button>
        </div>
        {notice ? <p className="cai-muted">{notice}</p> : null}
        <h3 style={{ margin: 0 }}>Current workspace.yaml</h3>
        <p className="cai-muted" style={{ margin: 0 }}>The fixture holds this workspace.yaml text.</p>
        <pre data-testid="settings-yaml">{fixture.yaml}</pre>
      </section>
    </div>
  );
}

export default View;
