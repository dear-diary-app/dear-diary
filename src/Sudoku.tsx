import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "./lib/supabase";
import { useAuth } from "./store";
import { usePageLocked } from "./DesktopIdleLock";
import { otherId, personById } from "./model";
import { TopBar } from "./ui";
import { useHidePartner } from "./hidePartner";
import { ArrowLeft, Check, Clock, Users } from "./icons";
import { DIFFICULTIES, generate, type Difficulty } from "./sudokuPuzzle";
import "./Sudoku.css";

type Msg = { id: string; sender: string; body: string; created_at: string };
type Status = "waiting" | "playing" | "finished";
type State = {
  id: string;
  status: Status;
  difficulty: Difficulty;
  board: number[];
  puzzle: number[];
  owners: number[];
  mistakes: number;
  right_a: number;
  wrong_a: number;
  right_b: number;
  wrong_b: number;
  ms_a: number;
  ms_b: number;
  host: boolean;
  host_id: string;
  guest_id: string;
  winner: string | null;
  started_at: string | null;
  ended_at: string | null;
  version: number;
  server_now: string;
  messages: Msg[];
  solution: number[] | null;
};

const SOUND_KEY = "dd-sudoku-sound";
let audio: AudioContext | null = null;
function tone(freq: number, ms: number, type: OscillatorType, gain = 0.06, delay = 0) {
  try {
    const Ctor = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return;
    audio = audio || new Ctor();
    if (audio.state === "suspended") void audio.resume();
    const at = audio.currentTime + delay;
    const osc = audio.createOscillator(),
      vol = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    vol.gain.setValueAtTime(0, at);
    vol.gain.linearRampToValueAtTime(gain, at + 0.01);
    vol.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000);
    osc.connect(vol);
    vol.connect(audio.destination);
    osc.start(at);
    osc.stop(at + ms / 1000 + 0.02);
  } catch {
    /* sound is optional */
  }
}
const clock = (ms: number) => {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60),
    s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
};
const accuracy = (right: number, wrong: number) =>
  right + wrong === 0 ? 0 : Math.round((right / (right + wrong)) * 100);

export function Sudoku() {
  const auth = useAuth(),
    navigate = useNavigate(),
    locked = usePageLocked();
  const me = auth.session!.user.id;
  const partner = personById(otherId(auth.me!));
  const hide = useHidePartner(me);
  const partnerName = hide ? "User" : partner.name;

  const [state, setState] = useState<State | null>(null),
    [loaded, setLoaded] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [difficulty, setDifficulty] = useState<Difficulty>("easy"),
    [cell, setCell] = useState<number | null>(null),
    [draft, setDraft] = useState(""),
    [confirmEnd, setConfirmEnd] = useState(false),
    [sound, setSound] = useState(() => {
      try {
        return localStorage.getItem(SOUND_KEY) !== "off";
      } catch {
        return true;
      }
    }),
    [now, setNow] = useState(() => Date.now());

  const busyRef = useRef(false),
    latest = useRef<State | null>(null),
    seq = useRef(0),
    received = useRef(0),
    channel = useRef<ReturnType<typeof supabase.channel> | null>(null),
    live = useRef(false),
    at = useRef(Date.now()),
    chatEnd = useRef<HTMLDivElement>(null),
    seenVersion = useRef(-1);

  latest.current = state;
  busyRef.current = busy;

  const accept = useCallback((next: State | null) => {
    if (!next) return;
    if (next.id && latest.current?.id === next.id && (next.version ?? 0) < (latest.current?.version ?? 0)) return;
    at.current = Date.now();
    setState(next);
  }, []);

  const call = useCallback(
    async (action: string, extra: Record<string, unknown> = {}) => {
      const n = ++seq.current;
      const { data, error: e } = await supabase.rpc("sudoku", {
        p_action: action,
        p_match: latest.current?.id ?? null,
        ...extra,
      });
      if (e) throw Error(e.message || "Sudoku could not connect.");
      if (n >= received.current) {
        received.current = n;
        if (data?.ended || !data?.id) {
          setState(null);
          return data;
        }
        accept(data as State);
      }
      return data;
    },
    [accept],
  );

  const peek = useCallback(async () => {
    try {
      const data = await call("peek");
      if (!data?.id) setState(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [call]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await call("peek");
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [call]);

  // Live channel: the partner's moves announce a refresh; the RPC stays the truth.
  useEffect(() => {
    const id = state?.id;
    if (!id || locked) return;
    let alive = true;
    const c = supabase.channel("dd-sudoku-live-" + id, {
      config: { private: true, broadcast: { self: false } },
    });
    channel.current = c;
    live.current = false;
    c.on("broadcast", { event: "sudoku" }, ({ payload }: { payload: any }) => {
      if (!alive || !payload || typeof payload.at !== "number") return;
      if (Math.abs(Date.now() - payload.at) > 8000) return;
      void peek();
    }).subscribe((status) => {
      if (alive) live.current = status === "SUBSCRIBED";
    });
    return () => {
      alive = false;
      live.current = false;
      channel.current = null;
      void supabase.removeChannel(c);
    };
  }, [state?.id, locked, peek]);

  const announce = () => {
    if (!live.current || !channel.current) return;
    void channel.current
      .send({ type: "broadcast", event: "sudoku", payload: { at: Date.now() } })
      .catch(() => {});
  };

  useEffect(() => {
    if (!state || state.status !== "playing") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state?.status, state?.id]);

  // Safety net: if the live channel is unavailable the board still catches up.
  useEffect(() => {
    if (!state || state.status !== "playing" || locked) return;
    const timer = window.setInterval(() => {
      if (document.hidden || busyRef.current) return;
      void call("peek").catch(() => {});
    }, 6000);
    return () => window.clearInterval(timer);
  }, [state?.status, state?.id, locked, call]);

  useEffect(() => {
    try {
      localStorage.setItem(SOUND_KEY, sound ? "on" : "off");
    } catch {
      /* ignore */
    }
  }, [sound]);

  useEffect(() => {
    if (state?.messages?.length) chatEnd.current?.scrollIntoView({ block: "nearest" });
  }, [state?.messages?.length]);

  const sfx = {
    place: () => {
      if (!sound) return;
      tone(660, 90, "triangle");
      tone(990, 60, "sine", 0.035, 0.05);
    },
    wrong: () => {
      if (!sound) return;
      tone(180, 180, "sawtooth", 0.05);
    },
    done: () => {
      if (!sound) return;
      tone(523, 130, "sine", 0.05);
      tone(659, 130, "sine", 0.05, 0.14);
      tone(784, 220, "sine", 0.05, 0.28);
    },
  };

  const start = async (level: Difficulty = difficulty) => {
    if (busy || locked) return;
    setBusy(true);
    setError("");
    try {
      const { puzzle, solution } = generate(level);
      await call("create", { p_difficulty: level, p_puzzle: puzzle, p_solution: solution });
      announce();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const begin = async () => {
    if (busy || locked) return;
    setBusy(true);
    setError("");
    try {
      await call("start");
      announce();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const place = async (index: number, value: number) => {
    const s = latest.current;
    if (!s || s.status !== "playing" || locked || busy) return;
    if (s.puzzle[index] !== 0 || s.board[index] !== 0) return;
    const mine = s.host;
    const right = value === s.solution?.[index];
    // Optimistic: the number shows the moment it is tapped.
    const optimistic: State = {
      ...s,
      board: s.board.map((v, i) => (i === index ? value : v)),
      owners: s.owners.map((v, i) => (i === index ? (mine ? 1 : 2) : v)),
    };
    if (right) {
      optimistic.right_a = s.right_a + (mine ? 1 : 0);
      optimistic.right_b = s.right_b + (mine ? 0 : 1);
    } else {
      optimistic.mistakes = s.mistakes + 1;
      optimistic.wrong_a = s.wrong_a + (mine ? 1 : 0);
      optimistic.wrong_b = s.wrong_b + (mine ? 0 : 1);
    }
    if (right && optimistic.board.every((v) => v !== 0)) optimistic.status = "finished";
    else if (optimistic.mistakes >= 3) optimistic.status = "finished";
    setState(optimistic);
    if (!right) {
      sfx.wrong();
      try {
        navigator.vibrate?.(40);
      } catch {
        /* ignore */
      }
    } else {
      sfx.place();
      try {
        navigator.vibrate?.(12);
      } catch {
        /* ignore */
      }
    }
    setCell(null);
    setBusy(true);
    try {
      const data = await call("place", { p_cell: index, p_value: value });
      announce();
      if (data?.status === "finished") {
        sfx.done();
        try {
          navigator.vibrate?.([20, 60, 20, 60, 90]);
        } catch {
          /* ignore */
        }
      }
    } catch (e) {
      setError((e as Error).message);
      await peek();
    } finally {
      setBusy(false);
    }
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const s = latest.current;
    const body = draft.trim();
    if (!s || !body || busy || locked || s.status === "finished") return;
    setDraft("");
    try {
      await call("message", { p_body: body, p_message: crypto.randomUUID() });
      announce();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const endMatch = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await call("end");
      setConfirmEnd(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remaining = useMemo(() => {
    const counts = new Array(10).fill(9);
    if (!state) return counts;
    for (const v of state.board) if (v) counts[v] -= 1;
    return counts;
  }, [state?.board]);

  const peer = useMemo(() => {
    if (cell === null) return null;
    const r = (cell / 9) | 0,
      c = cell % 9;
    return { r, c, br: (r / 3) | 0, bc: (c / 3) | 0 };
  }, [cell]);

  const mine = state?.host ? "a" : "b";
  const elapsed = state?.status === "playing" ? Date.now() - at.current : 0;
  const msMine = state ? (mine === "a" ? state.ms_a : state.ms_b) + elapsed : 0;
  const msTheirs = state ? (mine === "a" ? state.ms_b : state.ms_a) + elapsed : 0;
  const rightMine = state ? (mine === "a" ? state.right_a : state.right_b) : 0;
  const wrongMine = state ? (mine === "a" ? state.wrong_a : state.wrong_b) : 0;
  const rightTheirs = state ? (mine === "a" ? state.right_b : state.right_a) : 0;
  const wrongTheirs = state ? (mine === "a" ? state.wrong_b : state.wrong_a) : 0;
  const filled = state ? state.board.filter(Boolean).length : 0;

  const onKey = (e: React.KeyboardEvent) => {
    if (!state || state.status !== "playing") return;
    if (/^[1-9]$/.test(e.key) && cell !== null) {
      e.preventDefault();
      void place(cell, Number(e.key));
    }
  };

  return (
    <main className="dd-sudoku" data-no-tab-swipe="" onKeyDown={onKey}>
      <TopBar />
      <header className="dd-sudoku-head">
        <button type="button" className="dd-sudoku-back" aria-label="Back" onClick={() => navigate("/")}>
          <ArrowLeft size={22} />
        </button>
        <div>
          <h1>Sudoku</h1>
          <p>One board, just you two.</p>
        </div>
        <button
          type="button"
          className="dd-sudoku-sound"
          aria-pressed={sound}
          aria-label={sound ? "Sound on. Turn sound off" : "Sound off. Turn sound on"}
          onClick={() => setSound((v) => !v)}
        >
          {sound ? "♪" : "♪̸"}
        </button>
      </header>

      {error && (
        <p className="dd-sudoku-notice" role="alert">
          {error}
        </p>
      )}

      {!loaded && <p className="dd-sudoku-loading" role="status">Loading the board...</p>}

      {loaded && !state && (
        <section className="dd-sudoku-start">
          <div className="dd-sudoku-art" aria-hidden="true">
            <span>5</span>
            <span>3</span>
            <span>9</span>
            <span>6</span>
          </div>
          <h2>A puzzle for two</h2>
          <p>
            You both play the same board at the same time. {partnerName} can open Sudoku and join
            without a code.
          </p>
          <div className="dd-sudoku-levels" role="group" aria-label="Difficulty">
            {DIFFICULTIES.map((d) => (
              <button
                key={d}
                type="button"
                className={"dd-sudoku-level" + (difficulty === d ? " is-on" : "")}
                aria-pressed={difficulty === d}
                disabled={busy || locked}
                onClick={() => setDifficulty(d)}
              >
                <strong>{d[0].toUpperCase() + d.slice(1)}</strong>
                <small>
                  {d === "easy" ? "42 clues" : d === "medium" ? "34 clues" : "27 clues"}
                </small>
              </button>
            ))}
          </div>
          <button className="dd-btn dd-btn-primary dd-sudoku-go" disabled={busy || locked} onClick={() => { try { setError("A"); void start(); setError("B"); } catch (err) { setError("THREW " + String(err)); } }}>
            {busy ? "Opening..." : "Create a match"}
          </button>
          <p className="dd-sudoku-fine">
            Three mistakes for the two of you together end the match. Chat in a match is deleted when
            the match ends.
          </p>
        </section>
      )}

      {loaded && state?.status === "waiting" && (
        <section className="dd-sudoku-waiting">
          <div className="dd-sudoku-wait-card">
            <Users size={26} />
            <h2>Your board is ready</h2>
            <p>
              {state.host
                ? `${partnerName} can open Sudoku on the other device. Start when you are both here.`
                : `${partnerName} opened this board. Start when you are both here.`}
            </p>
            <button className="dd-btn dd-btn-primary" disabled={busy || locked} onClick={() => void begin()}>
              {busy ? "Starting..." : "Start the match"}
            </button>
            <button className="dd-btn dd-btn-ghost" disabled={busy} onClick={() => void endMatch()}>
              Cancel
            </button>
          </div>
        </section>
      )}

      {state && state.status !== "waiting" && (
        <>
          <section className="dd-sudoku-hud" aria-label="Match status">
            <div className={"dd-sudoku-clock" + (state.status === "playing" ? " is-live" : "")}>
              <span>You</span>
              <strong>
                <Clock size={13} /> {clock(msMine)}
              </strong>
              <small>{accuracy(rightMine, wrongMine)}% right</small>
            </div>
            <div className="dd-sudoku-mistakes" aria-label={`Mistakes ${state.mistakes} of 3`}>
              <span>{state.mistakes} of 3 mistakes</span>
              <i aria-hidden="true">
                {[0, 1, 2].map((n) => (
                  <b key={n} className={n < state.mistakes ? "is-used" : ""} />
                ))}
              </i>
            </div>
            <div className={"dd-sudoku-clock" + (state.status === "playing" ? " is-live" : "")}>
              <span>{partnerName}</span>
              <strong>
                <Clock size={13} /> {clock(msTheirs)}
              </strong>
              <small>{accuracy(rightTheirs, wrongTheirs)}% right</small>
            </div>
          </section>

          <section className="dd-sudoku-board-wrap">
            <div
              className={"dd-sudoku-board" + (state.status === "finished" ? " is-done" : "")}
              role="grid"
              aria-label={`Sudoku board, ${filled} of 81 cells filled`}
            >
              {state.board.map((v, i) => {
                const given = state.puzzle[i] !== 0;
                const owner = state.owners[i];
                const isMine = (owner === 1 && state.host) || (owner === 2 && !state.host);
                const inPeer =
                  cell !== null &&
                  !!peer &&
                  ((i / 9 | 0) === peer.r || i % 9 === peer.c ||
                    ((((i / 9 | 0) / 3 | 0) === peer.br) && (((i % 9) / 3 | 0) === peer.bc)));
                return (
                  <button
                    key={i}
                    type="button"
                    role="gridcell"
                    disabled={state.status !== "playing" || given || v !== 0}
                    className={
                      "dd-sudoku-cell" +
                      (given ? " is-given" : "") +
                      (owner ? (isMine ? " is-mine" : " is-theirs") : "") +
                      (cell === i ? " is-selected" : "") +
                      (inPeer && cell !== i ? " is-peer" : "") +
                      ((i % 9 === 2 || i % 9 === 5) ? " edge-col" : "") +
                      (i === 26 || i === 53 ? " edge-row" : "")
                    }
                    aria-label={`Row ${(i / 9 | 0) + 1} column ${(i % 9) + 1}: ${v || "empty"}`}
                    onClick={() => setCell(v === 0 && state.status === "playing" ? i : null)}
                  >
                    {v || ""}
                  </button>
                );
              })}
            </div>
          </section>

          {state.status === "playing" && (
            <section className="dd-sudoku-pad" aria-label="Numbers">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <button
                  key={n}
                  type="button"
                  className="dd-sudoku-key"
                  disabled={!cell || cell === null || busy || locked || remaining[n] <= 0}
                  onClick={() => cell !== null && void place(cell, n)}
                  aria-label={`Place ${n}, ${remaining[n]} left`}
                >
                  <strong>{n}</strong>
                  <small>{remaining[n]}</small>
                </button>
              ))}
            </section>
          )}

          {state.status === "finished" && (
            <section className="dd-sudoku-result" aria-label="Match result">
              <h2>
                {state.winner === null
                  ? "Even match"
                  : state.winner === me
                    ? "You played better"
                    : `${partnerName} played better`}
              </h2>
              <p>
                {state.mistakes >= 3
                  ? "Three mistakes ended the match."
                  : "The board is complete."}
              </p>
              <table>
                <thead>
                  <tr>
                    <th />
                    <th>Time</th>
                    <th>Mistakes</th>
                    <th>Accuracy</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className={state.winner === me ? "is-best" : ""}>
                    <th>You</th>
                    <td>{clock(mine === "a" ? state.ms_a : state.ms_b)}</td>
                    <td>{wrongMine}</td>
                    <td>{accuracy(rightMine, wrongMine)}%</td>
                  </tr>
                  <tr className={state.winner !== null && state.winner !== me ? "is-best" : ""}>
                    <th>{partnerName}</th>
                    <td>{clock(mine === "a" ? state.ms_b : state.ms_a)}</td>
                    <td>{wrongTheirs}</td>
                    <td>{accuracy(rightTheirs, wrongTheirs)}%</td>
                  </tr>
                </tbody>
              </table>
              <div className="dd-sudoku-result-actions">
                <button className="dd-btn dd-btn-primary" disabled={busy || locked} onClick={() => void start(state.difficulty)}>
                  Play again
                </button>
                <button className="dd-btn dd-btn-ghost" disabled={busy} onClick={() => void endMatch()}>
                  Close the match
                </button>
              </div>
              <p className="dd-sudoku-fine">The match chat is deleted now that the match is over.</p>
            </section>
          )}

          {state.status === "playing" && (
            <section className="dd-sudoku-chat" aria-label="Match chat">
              <h2>
                Match chat <span>Deleted when the match ends</span>
              </h2>
              <div className="dd-sudoku-messages">
                {state.messages.length === 0 && <p className="dd-sudoku-empty">Say something to help each other.</p>}
                {state.messages.map((m) => (
                  <p key={m.id} className={m.sender === me ? "is-mine" : ""}>
                    <strong>{m.sender === me ? "You" : partnerName}</strong>
                    <span>{m.body}</span>
                  </p>
                ))}
                <div ref={chatEnd} />
              </div>
              <form onSubmit={send}>
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={1000}
                  placeholder="Message"
                  aria-label="Match message"
                  disabled={busy || locked}
                />
                <button className="dd-btn dd-btn-primary" type="submit" disabled={!draft.trim() || busy || locked}>
                  Send
                </button>
              </form>
            </section>
          )}

          {state.status === "finished" && !confirmEnd && (
            <section className="dd-sudoku-end">
              <button className="dd-btn dd-btn-ghost" onClick={() => setConfirmEnd(true)}>
                Delete this match
              </button>
            </section>
          )}
          {confirmEnd && (
            <section className="dd-sudoku-end">
              <p>Delete the match for both of you?</p>
              <button className="dd-btn" disabled={busy} onClick={() => void endMatch()}>
                Delete
              </button>
              <button className="dd-btn dd-btn-ghost" onClick={() => setConfirmEnd(false)}>
                Keep it
              </button>
            </section>
          )}
        </>
      )}

      <footer className="dd-sudoku-fine dd-sudoku-foot">
        <Check size={12} /> Standard Sudoku rules. Three mistakes for the two of you together. Time is
        counted only while you are both playing, so the two clocks compare how long each of you spent
        on your own moves.
      </footer>
    </main>
  );
}
