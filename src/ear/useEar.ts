import * as Sentry from "@sentry/react";
import { useAction, useMutation } from "convex/react";
import { useEffect, useRef } from "react";
import { api } from "../../convex/_generated/api";
import { cardById } from "../../shared/cards";
import { sameWord } from "../../shared/match";
import type { Run } from "../types";
import type { Source } from "./sources";
import { Incomplete, transcribe, type Transcription } from "./transcribe";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** How long to keep listening once the reading is over. */
const LAST_WORDS = 1200;

/** Only words on the card leave this device for our server. The rest of what was said is dropped here. */
const onCard = (run: Run, words: string[]) => {
  const card = cardById(run.cardId)!;
  return words.filter((heard) => card.words.some((printed) => sameWord(heard, printed)));
};

/**
 * Does the listening for one run at a time: opens a stream when a run is
 * waiting, reports words as they arrive, and settles the score at the end.
 */
export function useEar(run: Run | undefined, earKey: string | null, source: (run: Run) => Source | null) {
  const pass = useAction(api.runs.pass);
  const listening = useMutation(api.runs.listening);
  const hear = useMutation(api.runs.hear);
  const earDone = useMutation(api.runs.earDone);
  const current = useRef<{ id: string; over: boolean; stream: Transcription | null } | null>(null);
  const getSource = useRef(source);
  useEffect(() => void (getSource.current = source));

  const id = run?._id;
  const status = run?.status;

  useEffect(() => {
    if (!run || !earKey || status !== "opening" || current.current?.id === run._id) return;
    current.current?.stream?.abandon();
    const mine = { id: run._id, over: false, stream: null as Transcription | null };
    current.current = mine;
    const runId = run._id;
    const giveUp = (problem: string) => {
      if (mine.over) return;
      mine.over = true;
      void earDone({ runId, earKey, words: [], problem });
    };

    void (async () => {
      try {
        const sound = getSource.current(run);
        if (!sound) return giveUp("The microphone isn't on.");
        let token = import.meta.env.VITE_EAR_URL ? "test" : null;
        while (token === null) {
          const answer = await pass({ runId, earKey });
          if (mine.over) return;
          if ("problem" in answer) return giveUp(answer.problem);
          if ("token" in answer) token = answer.token;
          else await sleep(answer.wait + Math.random() * 500);
        }
        mine.stream = await transcribe(sound, token, {
          words(all) {
            const words = onCard(run, all);
            if (words.length) void hear({ runId, earKey, words });
          },
          lost(problem) {
            Sentry.captureMessage("A stream dropped in the middle of a reading");
            giveUp(problem);
          },
        });
        if (mine.over) return mine.stream.abandon();
        await listening({ runId, earKey });
      } catch (error) {
        Sentry.captureException(error);
        giveUp("The listening service didn't answer. Try again in a minute.");
      }
    })();
  }, [id, status, earKey]); // eslint-disable-line

  useEffect(() => {
    const mine = current.current;
    if (!mine || mine.over) return;
    if (mine.id !== id || !earKey || !run) {
      // The room was deleted or the ear switched off.
      mine.over = true;
      mine.stream?.abandon();
      return;
    }
    if (status === "failed") {
      mine.over = true;
      mine.stream?.abandon();
    } else if (status === "finishing") {
      mine.over = true;
      void (async () => {
        const runId = run._id;
        await sleep(LAST_WORDS);
        try {
          await earDone({ runId, earKey, words: onCard(run, await mine.stream!.finish()) });
        } catch (error) {
          Sentry.captureException(error);
          const problem = error instanceof Incomplete ? error.message : "The phone lost its connection. Try again.";
          await earDone({ runId, earKey, words: [], problem });
        }
      })();
    }
  }, [id, status, earKey]); // eslint-disable-line

  useEffect(
    () => () => {
      if (!current.current) return;
      current.current.over = true;
      current.current.stream?.abandon();
    },
    [],
  );
}
