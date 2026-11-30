import { useMemo, useState, type CSSProperties } from "react";
import { Card, DiffBlock, Id, Page, Pill, Toolbar } from "../../ui/kit/index.tsx";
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
  illegalLevels,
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
  /** The host reads the settings again and passes a new fixture. */
  onReload?: () => void;
}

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
    <div className="cai-row" data-setting-key={row.key}>
      <span>
        <Id>{row.key}</Id>
        <span className="cai-muted">{row.meaning}</span>
      </span>
      {row.control === "readonly" || !onChange ? (
        <span className={band}>{value}</span>
      ) : (
        <input
          className={`cai-input ${band}`}
          aria-label={row.key}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      <span className="cai-muted">{`Default ${row.defaultValue}`}</span>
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
          <div key={row.key} className="cai-row" data-autonomy-row="" data-setting-key={row.key}>
            <span>
              <span>{row.meaning}</span>
              <Id>{row.key}</Id>
              {row.note ? <span className="cai-muted">{row.note}</span> : null}
            </span>
            <div role="group" aria-label={row.meaning}>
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
            <Pill tone={current === row.defaultValue ? "ok" : "warn"}>{`Default ${row.defaultValue}`}</Pill>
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
    <div>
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
      <Toolbar>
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
      </Toolbar>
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
  const illegal = useMemo(() => illegalLevels(fixture.yaml), [fixture.yaml]);

  if (seenYaml !== fixture.yaml) {
    setSeenYaml(fixture.yaml);
    setDraft(initial);
    setAdded([]);
    setForm(emptyOverride());
    setFormError("");
    setNotice("");
  }

  /** Read the yaml text again, drop the pending edits, and ask the host to reload. */
  function reload() {
    setDraft(valuesFromYaml(fixture.yaml));
    setAdded([]);
    setForm(emptyOverride());
    setFormError("");
    setNotice("");
    props.onReload?.();
  }

  if (status === "loading") {
    return (
      <div className="cai-shell">
        <LoadingState label="Loading settings" />
      </div>
    );
  }
  if (status === "error") {
    return (
      <div className="cai-shell">
        <ErrorState
          title="Settings did not load"
          detail={fixture.errorDetail ?? "The view cannot read the workspace settings."}
          onRetry={reload}
        />
      </div>
    );
  }
  if (status === "empty") {
    return (
      <div className="cai-shell">
        <EmptyState
          title="No workspace settings"
          detail="The fixture has no workspace.yaml text."
          actionLabel="Reload"
          onAction={reload}
        />
      </div>
    );
  }

  const highlight = draft["studio.highlight_color"] ?? "theme";
  const savedHighlight = initial["studio.highlight_color"] ?? "theme";
  const cssValue = highlightCss(highlight, savedHighlight);
  const diff = buildDiff(initial, draft, added);
  const highlightInvalid = highlight.length > 0 && highlight !== "theme" && !/^#[0-9a-fA-F]{6}$/.test(highlight);
  const previewStyle: CSSProperties = { ["--cai-highlight" as string]: cssValue };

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
      <Page
        title="Settings"
        lede="These settings stay in the workspace. The embedding provider default is local. The agent provider default is none."
      >
        {fixture.hostedProvider ? (
          <p role="status" aria-label="Hosted provider" className="cai-notice cai-band-warn">
            A hosted embedding provider or a hosted model provider is on.
          </p>
        ) : null}

        <section role="region" aria-label="Appearance">
          <Card>
            <h2>Appearance</h2>
            <p className="cai-muted">Colors follow the VS Code theme.</p>
            <p className="cai-muted">The highlight color is the accent for selection, focus, and primary buttons.</p>
            <div className="cai-row" data-setting-key="studio.highlight_color">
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
            <p className="cai-muted">Use theme or a six-digit hex color. Example: #112233.</p>
            {highlightInvalid ? <p className="cai-band-fail" role="alert">Use theme or a six-digit hex color.</p> : null}
          </Card>
        </section>

        <section role="region" aria-label="Autonomy matrix">
          <Card>
            <h2>Autonomy matrix</h2>
            <p className="cai-muted">One level applies to each action class. The default sits beside the value.</p>
            <p className="cai-muted">Agents cannot change these settings.</p>
            {illegal.length > 0 ? (
              <ul className="cai-list" aria-label="Levels that the view cannot show">
                {illegal.map((item) => (
                  <li key={item.key} className="cai-band-warn">
                    {`workspace.yaml sets ${item.key} to ${item.raw}. That level is not allowed. The view shows the default. The view does not change the file value.`}
                  </li>
                ))}
              </ul>
            ) : null}
            <LevelMatrix draft={draft} onPick={(key, level) => setValue(key, level)} />
            <OverrideForm form={form} error={formError} existing={existing} onChange={setForm} onAdd={addOverride} />
          </Card>
        </section>

        <section role="region" aria-label="Search ranking">
          <Card>
            <h2>Search ranking</h2>
            <p className="cai-muted">Priority uses the floor, the half-life, and the use bonus. 03 owns the priority formula.</p>
            <div className="cai-list">
              {rankRows.map((row) => (
                <SettingLine key={row.key} row={row} value={draft[row.key] ?? row.defaultValue} onChange={(value) => setValue(row.key, value)} />
              ))}
            </div>
          </Card>
        </section>

        <section role="region" aria-label="Thresholds and behavior">
          <Card>
            <h2>Thresholds and behavior</h2>
            <p className="cai-muted">The 5-second vault poll is a fixed default. It is not a setting.</p>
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
            <h3>Health check thresholds</h3>
            <p className="cai-muted">The warn value and the fail value come from 01. 01 gives no numeric weight.</p>
            <ul className="cai-list" aria-label="Health check thresholds">
              {HEALTH_CHECKS.map((check) => (
                <li key={check.name} className="cai-row">
                  <span>{check.name}</span>
                  <span>{`Warn ${check.warn}`}</span>
                  <span>{`Fail ${check.fail}`}</span>
                </li>
              ))}
            </ul>
            <h3>Schedule triggers</h3>
            <p className="cai-muted">The trigger comes from the automation catalog.</p>
            <ul className="cai-list" aria-label="Schedule triggers">
              {SCHEDULES.map((item) => (
                <li key={item.name} className="cai-row">
                  <span>{item.name}</span>
                  <span className="cai-muted">{item.trigger}</span>
                </li>
              ))}
            </ul>
          </Card>
        </section>

        <section role="region" aria-label="Domains and vocabulary">
          <Card>
            <h2>Domains and vocabulary</h2>
            <ul className="cai-list">
              {MODEL_FILES.map((file) => (
                <li key={file.file} className="cai-row">
                  <Id>{file.file}</Id>
                  <span className="cai-muted">{file.what}</span>
                </li>
              ))}
            </ul>
            <p className="cai-muted">This list is read-only. Edit the files in the editor.</p>
          </Card>
        </section>

        <section role="region" aria-label="Diff for workspace.yaml">
          <Card>
            <h2>Diff for workspace.yaml</h2>
            <p className="cai-muted">Do not write workspace.yaml before you read the diff.</p>
            <div data-testid="settings-diff">
              {diff.length > 0 ? <DiffBlock lines={diff} /> : "No pending changes."}
            </div>
            <Toolbar>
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
            </Toolbar>
            {notice ? <p className="cai-muted">{notice}</p> : null}
            <h3>Current workspace.yaml</h3>
            <p className="cai-muted">The fixture holds this workspace.yaml text.</p>
            <pre data-testid="settings-yaml">{fixture.yaml}</pre>
          </Card>
        </section>
      </Page>
    </div>
  );
}

export default View;
