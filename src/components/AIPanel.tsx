import { useEffect, useRef, useState } from "react";
import {
  Check,
  CornerDownLeft,
  ExternalLink,
  FileCode2,
  KeyRound,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useIde } from "../lib/store";
import { suggestedPrompts, type ChatMessage, type Proposal } from "../lib/ai";
import { MODEL_PRESETS, maskKey } from "../lib/settings";

export function AIPanel() {
  const ide = useIde();
  const [draft, setDraft] = useState("");
  const [showKey, setShowKey] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const node = list.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [ide.chat]);

  const submit = (text: string) => {
    if (!text.trim()) return;
    ide.sendPrompt(text);
    setDraft("");
  };

  if (!ide.aiOpen) return null;

  const keyOpen = showKey || !ide.apiKey;

  return (
    <aside className="ai-panel" aria-label="AI assistant">
      <div className="ai-head">
        <span className="ai-title">
          <Sparkles size={13} /> Assistant
        </span>
        <span className="ai-model" title="OpenRouter model">
          {ide.model.split("/").pop()}
        </span>
        <div className="ai-head-spacer" />
        <button
          className="icon-btn"
          data-on={keyOpen}
          title="OpenRouter key"
          onClick={() => setShowKey((open) => !open)}
        >
          <KeyRound size={14} />
        </button>
        <button className="icon-btn" title="New chat" onClick={ide.newChat}>
          <MessageSquarePlus size={14} />
        </button>
        <button className="icon-btn" title="Hide assistant" onClick={ide.toggleAi}>
          <X size={15} />
        </button>
      </div>

      <div className="context-row">
        <span className="chip">
          <FileCode2 size={10} />
          {ide.activeTab ?? "no file"}
        </span>
        <span className="chip">{ide.openTabs.length} open files</span>
        <span className="chip ai">
          <ShieldCheck size={10} /> review before apply
        </span>
      </div>

      <div className="messages" ref={list}>
        {keyOpen && <KeyCard onDone={() => setShowKey(false)} />}

        {ide.chat.map((message) => (
          <Bubble key={message.id} message={message} />
        ))}

        {ide.chat.length <= 1 && ide.apiKey && (
          <div className="suggestions">
            {suggestedPrompts.map((prompt) => (
              <button key={prompt} className="suggestion" onClick={() => submit(prompt)}>
                {prompt}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="composer">
        <div className="composer-box">
          <textarea
            ref={composer}
            value={draft}
            placeholder={
              ide.apiKey
                ? "Ask about this file, or describe a change…"
                : "Add an OpenRouter key to ask…"
            }
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(draft);
              }
            }}
          />
          <div className="composer-foot">
            <button
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              title="OpenRouter key"
              onClick={() => setShowKey((open) => !open)}
            >
              <KeyRound size={13} />
            </button>
            <span className="composer-hint">
              <CornerDownLeft size={9} /> send · shift+enter newline
            </span>
            <button
              className="send-btn"
              disabled={!draft.trim() || !ide.apiKey}
              onClick={() => submit(draft)}
              title="Send"
            >
              <Send size={12} />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

function KeyCard({ onDone }: { onDone: () => void }) {
  const ide = useIde();
  const [value, setValue] = useState(ide.apiKey);
  const [model, setModel] = useState(ide.model);

  return (
    <div className="ai-key">
      <div className="ai-key-head">
        <KeyRound size={12} /> Your OpenRouter key
      </div>
      <p>
        The assistant uses your own key. It stays in this browser, and it goes
        only to openrouter.ai. This app has no key and cannot read yours.
      </p>

      <label htmlFor="or-key">API key</label>
      <input
        id="or-key"
        type="password"
        value={value}
        autoComplete="off"
        spellCheck={false}
        placeholder="sk-or-v1-…"
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            ide.setApiKey(value);
            ide.setModel(model);
            onDone();
          }
        }}
      />

      <label htmlFor="or-model">Model</label>
      <input
        id="or-model"
        list="tachibana-models"
        value={model}
        spellCheck={false}
        onChange={(event) => setModel(event.target.value)}
      />
      <datalist id="tachibana-models">
        {MODEL_PRESETS.map((preset) => (
          <option key={preset} value={preset} />
        ))}
      </datalist>

      <div className="ai-key-row">
        <button
          className="btn btn-primary"
          disabled={!value.trim()}
          onClick={() => {
            ide.setApiKey(value);
            ide.setModel(model);
            onDone();
          }}
        >
          <Check size={11} /> Save key
        </button>
        {ide.apiKey && (
          <button
            className="btn"
            onClick={() => {
              ide.setApiKey("");
              setValue("");
            }}
          >
            Remove
          </button>
        )}
        <a
          className="ai-key-link"
          href="https://openrouter.ai/keys"
          target="_blank"
          rel="noreferrer"
        >
          Get a key <ExternalLink size={9} />
        </a>
      </div>

      {ide.apiKey && (
        <p className="ai-key-hint">
          Saved on this device: {maskKey(ide.apiKey)}
        </p>
      )}
    </div>
  );
}

function Bubble({ message }: { message: ChatMessage }) {
  const ide = useIde();
  const mine = message.role === "user";

  return (
    <div className={mine ? "msg user" : "msg"}>
      <div className="msg-head">
        {!mine && (
          <span
            className="msg-avatar"
            style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
          >
            T
          </span>
        )}
        {mine ? "You" : "Tachibana"}
      </div>

      {message.thinking ? (
        <div className="thinking">
          <span className="dots">
            <i />
            <i />
            <i />
          </span>
          Reading {ide.activeTab ?? "the workspace"}…
        </div>
      ) : message.error ? (
        <div className="msg-error">{message.error}</div>
      ) : (
        <div className="msg-body">{message.text}</div>
      )}

      {message.proposal && <ProposalCard proposal={message.proposal} />}
    </div>
  );
}

function ProposalCard({ proposal }: { proposal: Proposal }) {
  const ide = useIde();

  return (
    <div className="proposal" data-status={proposal.status}>
      <div className="proposal-head">
        <FileCode2 size={12} color="var(--accent)" />
        <span className="proposal-file">{proposal.file}</span>
      </div>

      <div className="proposal-summary">{proposal.summary}</div>

      <div className="diff">
        {proposal.removed.map((line, index) => (
          <div className="diff-line del" key={`d${index}`}>
            - {line}
          </div>
        ))}
        {proposal.added.map((line, index) => (
          <div className="diff-line add" key={`a${index}`}>
            + {line}
          </div>
        ))}
      </div>

      {proposal.status === "pending" ? (
        <div className="proposal-actions">
          <button
            className="btn btn-primary"
            onClick={() => ide.resolveProposal(proposal.id, true)}
          >
            <Check size={11} /> Apply
          </button>
          <button
            className="btn"
            onClick={() => ide.resolveProposal(proposal.id, false)}
          >
            Reject
          </button>
          <button className="btn btn-ghost" onClick={() => ide.openFile(proposal.file)}>
            Open
          </button>
        </div>
      ) : proposal.status === "applied" ? (
        <div className="proposal-state">
          <Check size={12} /> Applied to {proposal.file.split("/").pop()} · press
          Ctrl+Z in the editor to undo
        </div>
      ) : (
        <div className="proposal-state rejected">
          <X size={12} /> Rejected · the buffer is unchanged
        </div>
      )}
    </div>
  );
}
