import { LEVELS, type Level } from "../lib/types";

interface Props {
  name: string;
  legend: string;
  hideLegend?: boolean;
  value: Level | null;
  onChange: (l: Level) => void;
  invalid?: boolean;
  describedBy?: string;
}

/** Os cinco níveis como teclas: uma escolha entre poucas. */
export function LevelPicker({ name, legend, hideLegend, value, onChange, invalid, describedBy }: Props) {
  return (
    <fieldset className="levels" aria-invalid={invalid || undefined} aria-describedby={describedBy}>
      <legend className={hideLegend ? "visually-hidden" : "levels__legend"}>{legend}</legend>
      <div className="levels__keys">
        {LEVELS.map((l) => {
          const id = `${name}-${l.value}`;
          return (
            <span key={l.value} className="levels__key">
              <input
                type="radio"
                id={id}
                name={name}
                value={l.value}
                checked={value === l.value}
                onChange={() => onChange(l.value)}
              />
              <label htmlFor={id} data-level={l.value}>
                {l.label}
              </label>
            </span>
          );
        })}
      </div>
    </fieldset>
  );
}
