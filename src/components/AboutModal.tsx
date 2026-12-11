import { Sparkles, X } from "lucide-react";
import { useIde } from "../lib/store";

const SHORTCUTS = [
  ["Command palette", "Ctrl Shift P"],
  ["Toggle sidebar", "Ctrl B"],
  ["Toggle panel", "Ctrl J"],
  ["Toggle assistant", "Ctrl Shift A"],
  ["Explorer", "Ctrl Shift E"],
  ["Search in files", "Ctrl Shift F"],
  ["Source control", "Ctrl Shift G"],
  ["Find in editor", "Ctrl F"],
  ["Close editor", "Ctrl W"],
];

export function AboutModal() {
  const ide = useIde();

  return (
    <div className="overlay" onMouseDown={() => ide.setAbout(false)}>
      <div className="modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <img className="brand-icon" src="/favicon.svg" alt="" width={18} height={18} />
          <h3>Project Tachibana</h3>
          <span className="ai-model">0.4.2</span>
          <div style={{ flex: 1 }} />
          <button className="icon-btn" onClick={() => ide.setAbout(false)} title="Close">
            <X size={15} />
          </button>
        </div>
        <div className="modal-body">
          <p>
            An AI first, collaborative IDE. The assistant reads the same buffers
            as you and your team, and it writes through proposals you review.
            Nothing reaches a buffer without a click.
          </p>
          <p style={{ color: "var(--accent)", display: "flex", alignItems: "center", gap: 6 }}>
            <Sparkles size={12} /> Presence is real: every signed-in person
            shares this workspace. The assistant runs on your own OpenRouter
            key, which stays in this browser.
          </p>
          <div style={{ marginTop: 12 }}>
            {SHORTCUTS.map(([label, keys]) => (
              <div className="shortcut-row" key={label}>
                <span>{label}</span>
                <span style={{ display: "flex", gap: 4 }}>
                  {keys.split(" ").map((key) => (
                    <kbd className="k" key={key}>
                      {key}
                    </kbd>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
