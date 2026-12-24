import { useMutation } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Piece } from "../../shared/cards";
import { go } from "../App";
import { saveHostKey } from "../keys";
import { speakers } from "../sound";
import { Wall } from "../wall/Wall";

const QUESTION: Piece[] = [
  { text: "Can your", index: null },
  { text: "roommate", index: 0 },
  { text: "hear your", index: null },
  { text: "phone calls?", index: 1 },
];

export function Home() {
  const create = useMutation(api.rooms.create);
  const [heard, setHeard] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    const timers = [setTimeout(() => setHeard([0]), 900), setTimeout(() => setHeard([0, 1]), 1500)];
    return () => timers.forEach(clearTimeout);
  }, []);

  const open = async (pretend: boolean) => {
    speakers();
    setBusy(true);
    try {
      const { code, hostKey } = await create({});
      saveHostKey(code, hostKey);
      go(`/w/${code}${pretend ? "#pretend" : ""}`);
    } catch {
      setBusy(false);
      setProblem("That didn't work. Check your connection and try again.");
    }
  };

  return (
    <main className="screen">
      <Wall pieces={QUESTION} heard={heard} reading="home" as="h1" />
      <section className="shelf">
        <p className="lead">
          Leave your phone in the next room and shut the door. Come back and read a silly secret out loud. Every word
          the phone can hear punches a hole in this wall.
        </p>
        <div className="buttons">
          <button className="go" disabled={busy} onClick={() => open(false)}>
            Test my wall
          </button>
          <button className="quiet" disabled={busy} onClick={() => open(true)}>
            Try it on a pretend wall
          </button>
        </div>
        <p className="small" role="status">
          {problem || (busy && "Opening a room.") || "You need this screen and one phone. The pretend wall needs neither a phone nor a wall."}
        </p>
      </section>
    </main>
  );
}
