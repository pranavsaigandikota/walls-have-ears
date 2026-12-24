import * as Sentry from "@sentry/react";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import qrcode from "qrcode-generator";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { CARDS, cardById, COUNTED } from "../../shared/cards";
import { go } from "../App";
import { pretendSource, throughPretendWall } from "../ear/pretendWall";
import { useEar } from "../ear/useEar";
import { forgetHostKey, hostKeyFor } from "../keys";
import { LEVELS, SETUPS, verdict, volumeOf } from "../setups";
import { NoSound, play, recording, speakers, thud } from "../sound";
import type { Level, RoomView, Run, Voice } from "../types";
import { Wall } from "../wall/Wall";

export function Room({ code }: { code: string }) {
  const view = useQuery(api.rooms.view, { code });
  const hostKey = hostKeyFor(code);
  if (view === undefined) return <main className="screen loading" aria-busy="true" />;
  if (view === null || !hostKey) return <Gone />;
  return <Host view={view} hostKey={hostKey} />;
}

function Gone() {
  return (
    <main className="screen">
      <Wall pieces={[{ text: "This wall has been papered over.", index: null }]} heard={[]} reading="gone" as="h1" />
      <section className="shelf">
        <p className="lead">Rooms last a day, and only open in the browser that started them.</p>
        <div className="buttons">
          <button className="go" onClick={() => go("/")}>
            Start a new one
          </button>
        </div>
      </section>
    </main>
  );
}

/** Counts how long it has been since the phone last checked in, by this computer's own clock. */
function usePhoneHere(beats: number | null) {
  const [here, setHere] = useState(beats !== null);
  useEffect(() => {
    setHere(beats !== null);
    if (beats === null) return;
    const timer = setTimeout(() => setHere(false), 25_000);
    return () => clearTimeout(timer);
  }, [beats]);
  return here;
}

const isGoing = (run?: Run) => run !== undefined && run.status !== "done" && run.status !== "failed";

function Host({ view, hostKey }: { view: RoomView; hostKey: string }) {
  const { code } = view;
  const voices = useQuery(api.voices.urls);
  const start = useMutation(api.runs.start);
  const readingOver = useMutation(api.runs.readingOver);
  const stopRun = useMutation(api.runs.stop);
  const remove = useMutation(api.rooms.remove);

  const [pretend, setPretend] = useState(location.hash === "#pretend");
  const [cardId, setCardId] = useState(() => CARDS[Math.floor(Math.random() * CARDS.length)].id);
  const [level, setLevel] = useState<Level>("normal");
  const [voice, setVoice] = useState<Voice>("app");
  const [change, setChange] = useState<string>(SETUPS[0]);
  const [picked, setPicked] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [, refresh] = useState(0);

  const phoneHere = usePhoneHere(view.earBeats);
  const wall = pretend ? "practice" : "real";
  const runs = view.runs.filter((r) => r.wall === wall);
  const last = runs.at(-1);
  const going = isGoing(last);
  const finished = runs.filter((r) => r.status === "done");
  // Show the reading in progress, then the one you tapped, then the newest.
  const shown = going ? last : (finished.find((r) => r._id === picked) ?? (last?.cardId === cardId ? last : undefined));
  const card = cardById(shown?.cardId ?? cardId)!;
  const heard = useMemo(
    () => (shown && shown.status !== "failed" ? shown.heard.map((h) => h.index) : []),
    [shown],
  );

  const voiceUrl = voices?.find((v) => v.cardId === cardId)?.url ?? null;
  const noVoices = voices !== undefined && !voiceUrl;
  const reader: Voice = pretend ? "app" : noVoices ? "me" : voice;

  // The pretend wall listens right here, through the same service as a phone would.
  const pretendEar = useMemo(() => pretendSource(), []);
  // Another tab, or this one after a reload, can watch a reading but not take part in it.
  const mine = useRef(new Set<string>());
  const isMine = last !== undefined && mine.current.has(last._id);
  useEar(last?.wall === "practice" && isMine ? last : undefined, hostKey, () => pretendEar.source);

  const playing = useRef<{ id: string; stop: () => void } | null>(null);
  const runId = last?._id;
  const status = last?.status;
  useEffect(() => {
    if (!last || last.voice !== "app" || !isMine) return;
    if (status !== "reading") {
      if (status === "failed") playing.current?.stop();
      return;
    }
    if (playing.current?.id === last._id) return;
    const url = voices?.find((v) => v.cardId === last.cardId)?.url;
    if (!url) return;
    let stopped = false;
    playing.current = { id: last._id, stop: () => (stopped = true) };
    void (async () => {
      try {
        const sound = await recording(url);
        if (last.wall === "practice") pretendEar.feed(await throughPretendWall(sound, last.change, last.level));
        if (stopped) return;
        const { ended, stop } = play(sound, volumeOf(last.level));
        playing.current = { id: last._id, stop };
        const began = performance.now();
        await ended.catch(async (error) => {
          // The pretend wall listens to the recording itself, so it doesn't need the speakers.
          if (last.wall === "real") throw error;
          await new Promise((r) => setTimeout(r, sound.duration * 1000 - (performance.now() - began)));
        });
        await readingOver({ code, hostKey, runId: last._id });
      } catch (error) {
        if (error instanceof NoSound) setProblem("No sound is coming out of this computer. Check its speakers, or read it yourself.");
        else Sentry.captureException(error);
        await stopRun({ code, hostKey, runId: last._id });
      }
    })();
  }, [runId, status, voices, isMine]); // eslint-disable-line

  const begin = async () => {
    speakers();
    playing.current?.stop();
    setProblem("");
    setPicked(null);
    try {
      // Have the recording ready before the ear starts listening.
      if (reader === "app" && voiceUrl) await recording(voiceUrl);
      mine.current.add(await start({ code, hostKey, wall, cardId, level, voice: reader, change }));
      refresh((n) => n + 1);
    } catch (error) {
      setProblem(error instanceof ConvexError && typeof error.data === "string" ? error.data : "That didn't start. Try again.");
    }
  };

  // Thuds would leak through a real wall and spoil the test, so there the holes open silently.
  const onPunch = useCallback(() => void (pretend && thud()), [pretend]);

  const eavesdrop = async (run: Run) => {
    const url = voices?.find((v) => v.cardId === run.cardId)?.url;
    if (!url) return;
    speakers();
    playing.current?.stop();
    const { ended, stop } = play(await throughPretendWall(await recording(url), run.change, run.level), 1);
    playing.current = { id: run._id, stop };
    ended.catch(() => setProblem("No sound is coming out of this computer. Check its speakers."));
  };

  const switchWall = (to: boolean) => {
    setPretend(to);
    setPicked(null);
    history.replaceState(null, "", to ? "#pretend" : location.pathname);
  };

  const erase = async () => {
    await remove({ code, hostKey });
    forgetHostKey(code);
    go("/");
  };

  return (
    <main className="screen">
      <Wall pieces={card.pieces} heard={heard} reading={shown?._id ?? "blank"} onPunch={onPunch}>
        {finished.length > 0 && <Rail runs={finished} shown={shown?._id} pick={setPicked} locked={going} />}
      </Wall>

      <section className="shelf">
        {going ? (
          <Going
            run={last!}
            done={() => readingOver({ code, hostKey, runId: last!._id })}
            stop={() => stopRun({ code, hostKey, runId: last!._id })}
          />
        ) : !pretend && !phoneHere ? (
          <Invite code={code} lost={view.earBeats !== null} />
        ) : (
          <>
            <Result shown={shown} finished={finished} problem={problem || (last?.status === "failed" && !picked ? last.problem : "")} pretend={pretend} />
            <form
              className="setup"
              onSubmit={(e) => {
                e.preventDefault();
                void begin();
              }}
            >
              <Choice legend="What's different" value={change} options={SETUPS} onChange={setChange} own={!pretend} />
              <Choice
                legend="How loud"
                value={LEVELS.find((l) => l.id === level)!.label}
                options={LEVELS.map((l) => l.label)}
                onChange={(label) => setLevel(LEVELS.find((l) => l.label === label)!.id)}
              />
              {!pretend && !noVoices && (
                <Choice
                  legend="Who reads"
                  value={voice === "app" ? "This computer" : "Me"}
                  options={["This computer", "Me"]}
                  onChange={(v) => setVoice(v === "Me" ? "me" : "app")}
                />
              )}
              <div className="buttons">
                <button className="go" disabled={pretend && !voiceUrl}>
                  {finished.length === 0 ? "Read the secret" : "Read it again"}
                </button>
                <button
                  type="button"
                  className="quiet"
                  onClick={() => {
                    const at = CARDS.findIndex((c) => c.id === cardId);
                    setCardId(CARDS[(at + 1) % CARDS.length].id);
                    setPicked(null);
                  }}
                >
                  Different secret
                </button>
                {pretend && shown?.status === "done" && (
                  <button type="button" className="quiet" onClick={() => eavesdrop(shown)}>
                    Hear what they heard
                  </button>
                )}
              </div>
            </form>
          </>
        )}
        <footer className="small">
          {pretend ? (
            <button className="link" onClick={() => switchWall(false)} disabled={going}>
              Test a real wall with a phone
            </button>
          ) : (
            <button className="link" onClick={() => switchWall(true)} disabled={going}>
              Try a pretend wall
            </button>
          )}
          <button className="link" onClick={erase} disabled={going}>
            Delete this room
          </button>
        </footer>
      </section>
    </main>
  );
}

function Invite({ code, lost }: { code: string; lost: boolean }) {
  const address = `${location.origin}/e/${code}`;
  const modules = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(address);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { n, d };
  }, [address]);
  return (
    <div className="invite">
      <svg className="qr" viewBox={`-2 -2 ${modules.n + 4} ${modules.n + 4}`} role="img" aria-label="Code to scan with your phone">
        <path d={modules.d} />
      </svg>
      <div>
        <p className="lead">
          {lost ? "The phone has gone quiet. Open its page again, or scan this with another one." : "Point your phone's camera at this."}
        </p>
        <p>Then leave the phone in the next room, shut the door and come back here.</p>
        <p className="small">
          No camera? Open <b>{address.replace(/^https?:\/\//, "")}</b> on the phone.
        </p>
      </div>
    </div>
  );
}

function Going({ run, done, stop }: { run: Run; done: () => void; stop: () => void }) {
  // The form this replaces had the keyboard focus, so hand it on.
  const stopButton = useRef<HTMLButtonElement>(null);
  useEffect(() => stopButton.current?.focus({ preventScroll: true }), []);
  const loud = { whisper: "in a whisper", normal: "in your normal voice", loud: "loudly" }[run.level];
  const line =
    run.status === "opening"
      ? "Waking the ear up. When it's busy you may have to queue for up to a minute."
      : run.status === "finishing"
        ? "Listening for the last words."
        : run.voice === "me"
          ? `Read the secret out loud, ${loud}.`
          : "Reading it now. Shh.";
  return (
    <div className="going">
      <p className="lead" role="status">
        {line}
      </p>
      <div className="buttons">
        {run.status === "reading" && run.voice === "me" && (
          <button className="go" onClick={done}>
            I've read it
          </button>
        )}
        <button className="quiet" onClick={stop} ref={stopButton}>
          Stop
        </button>
      </div>
    </div>
  );
}

function Result({ shown, finished, problem, pretend }: { shown?: Run; finished: Run[]; problem?: string; pretend: boolean }) {
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) result.current?.focus({ preventScroll: true });
  }, []);
  if (problem) return <p className="lead" role="status">{problem}</p>;
  if (!shown || shown.status !== "done") {
    return (
      <p className="lead">
        {pretend
          ? "This wall is a computer's guess at a wall, so you can see how it works. The listening is real."
          : "The phone is listening from the other side. Ready when you are."}
      </p>
    );
  }
  const score = shown.heard.length;
  const before = finished[finished.findIndex((r) => r._id === shown._id) - 1];
  const fair = before && before.cardId === shown.cardId && before.level === shown.level && before.voice === shown.voice;
  const change = fair ? score - before.heard.length : 0;
  return (
    <div className="result" role="status" tabIndex={-1} ref={result}>
      <p className="score">
        {score} of {COUNTED} words got through{pretend ? " the pretend wall" : ""}.
      </p>
      <p>
        {verdict(score)}{" "}
        {fair &&
          (change === 0
            ? `Same as "${before.change}".`
            : `That's ${Math.abs(change)} ${change < 0 ? "fewer" : "more"} than "${before.change}".`)}
        {!before && " Change something and read it again."}
      </p>
      {score > 0 && (
        <p className="unseen">
          They heard: {cardById(shown.cardId)!.words.filter((_, i) => shown.heard.some((h) => h.index === i)).join(", ")}.
        </p>
      )}
    </div>
  );
}

/** Past readings, hung from the picture rail. */
function Rail({ runs, shown, pick, locked }: { runs: Run[]; shown?: string; pick: (id: Id<"runs">) => void; locked: boolean }) {
  return (
    <ul className="rail" aria-label="Readings so far">
      {runs.slice(-6).map((run) => (
        <li key={run._id}>
          <button className="frame" aria-pressed={run._id === shown} disabled={locked} onClick={() => pick(run._id)}>
            <svg viewBox="0 0 106 42" aria-hidden="true">
              {Array.from({ length: COUNTED }, (_, i) => (
                <rect key={i} x={2 + (i % 5) * 21} y={2 + Math.floor(i / 5) * 20} width="18" height="17" className={i < run.heard.length ? "out" : "in"} />
              ))}
            </svg>
            <span>
              <b>{run.heard.length}</b> {run.change}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

type ChoiceProps = { legend: string; value: string; options: readonly string[]; onChange: (v: string) => void; own?: boolean };

function Choice({ legend, value, options, onChange, own }: ChoiceProps) {
  const typed = !options.includes(value);
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="chips">
        {options.map((o) => (
          <label key={o}>
            <input type="radio" name={legend} checked={value === o} onChange={() => onChange(o)} />
            <span>{o}</span>
          </label>
        ))}
        {own && (
          <input
            className="own"
            aria-label="Something else you changed"
            placeholder="Something else"
            maxLength={40}
            value={typed ? value : ""}
            onChange={(e) => onChange(e.target.value || options[0])}
          />
        )}
      </div>
    </fieldset>
  );
}
