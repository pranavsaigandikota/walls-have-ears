import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { openMicrophone, type Microphone } from "../ear/sources";
import { useEar } from "../ear/useEar";

type Stage = "ask" | "on" | "taken" | "ended";

/** The phone on the other side of the wall. */
export function EarScreen({ code }: { code: string }) {
  const view = useQuery(api.rooms.view, { code });
  const join = useMutation(api.rooms.join);
  const beat = useMutation(api.rooms.beat);
  const leave = useMutation(api.rooms.leave);
  const [stage, setStage] = useState<Stage>("ask");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [earKey, setEarKey] = useState<string | null>(null);
  const mic = useRef<Microphone | null>(null);

  const run = view?.runs.filter((r) => r.wall === "real").at(-1);
  useEar(stage === "on" ? run : undefined, earKey, () => mic.current);
  const listening = stage === "on" && (run?.status === "reading" || run?.status === "finishing");

  const off = (next: Stage) => {
    mic.current?.close();
    mic.current = null;
    setStage(next);
  };

  const begin = async () => {
    setBusy(true);
    await openEar();
    setBusy(false);
  };

  const openEar = async () => {
    setProblem("");
    try {
      mic.current = await openMicrophone(() => off("ended"));
    } catch {
      setProblem("The microphone is blocked. Allow it for this page in your browser's settings, then try again.");
      return;
    }
    const joined = await join({ code }).catch(() => null);
    if (!joined) {
      mic.current.close();
      mic.current = null;
      setProblem("That didn't connect. Check the phone's signal and try again.");
      return;
    }
    setEarKey(joined.earKey);
    setStage("on");
  };

  useEffect(() => {
    if (stage !== "on" || !earKey) return;
    const timer = setInterval(async () => {
      if ((await beat({ code, earKey })) === false) off("taken");
    }, 8000);
    // Phones that go to sleep stop listening.
    let lock: WakeLockSentinel | undefined;
    const stayAwake = () => {
      if (document.visibilityState === "visible") {
        mic.current?.resume();
        navigator.wakeLock?.request("screen").then((l) => (lock = l), () => {});
      }
    };
    stayAwake();
    document.addEventListener("visibilitychange", stayAwake);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", stayAwake);
      void lock?.release();
    };
  }, [stage, earKey, code, beat]);

  useEffect(() => () => mic.current?.close(), []);

  if (view === null) {
    return (
      <main className="ear-screen">
        <h1>There's no wall here.</h1>
        <p>It was deleted or it's more than a day old. Scan the code on the other screen again.</p>
      </main>
    );
  }

  if (stage === "ask") {
    return (
      <main className="ear-screen">
        <BigEar />
        <h1>This phone is about to be the ear.</h1>
        <p>
          Press the button, leave the phone in the next room and go back to the other screen. Sound only leaves this
          phone while a secret is being read, for a minute at most.
        </p>
        <p>
          During that minute it goes to a company called AssemblyAI, which turns speech into words and may use it to
          improve its product. Only words that are on the card get passed on to us. Tell anyone in the room, and leave
          real secrets out of it.
        </p>
        <button className="go" onClick={begin} disabled={busy || view === undefined}>
          Be the ear
        </button>
        {problem && <p role="alert">{problem}</p>}
      </main>
    );
  }

  if (stage !== "on") {
    return (
      <main className="ear-screen">
        <h1>{stage === "taken" ? "Another phone took over." : "The ear is off."}</h1>
        <p>The microphone is closed.</p>
        <button className="go" onClick={() => setStage("ask")}>
          Use this phone again
        </button>
      </main>
    );
  }

  return (
    <main className={listening ? "ear-screen hot" : "ear-screen"}>
      <BigEar mic={mic} />
      <h1 role="status">{listening ? "Listening" : "Put me in the next room"}</h1>
      <p>
        {listening
          ? "Somebody next door is reading a secret. Stay quiet."
          : "Say something. If the ear moves, it can hear you. Then leave me here, shut the door and go back to the other screen."}
      </p>
      <button
        className="quiet"
        onClick={() => {
          if (earKey) void leave({ code, earKey });
          off("ended");
        }}
      >
        Turn the ear off
      </button>
    </main>
  );
}

function BigEar({ mic }: { mic?: React.RefObject<Microphone | null> }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!mic) return;
    let frame = 0;
    let level = 0;
    const draw = () => {
      level = Math.max(mic.current?.loudness() ?? 0, level * 0.9);
      svg.current?.style.setProperty("--loud", level.toFixed(3));
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [mic]);
  return (
    <svg className="big-ear" ref={svg} viewBox="-100 -100 200 200" aria-hidden="true">
      <circle r="94" className="ring" />
      <circle r="74" className="ring" />
      <g className="lobe">
        <path d="M-36 -8C-36 -42 -16 -60 8 -60S46 -42 46 -14C46 12 30 18 24 30S20 46 16 54 0 72 -14 68 -30 56 -30 46" />
        <path d="M-13 -8C-13 -24 -4 -36 8 -36S26 -26 26 -14 8 -2 8 18" />
      </g>
    </svg>
  );
}
