"use client";

/** Voice input through the browser's Web Speech API (free, no server). */

import { useCallback, useEffect, useRef, useState } from "react";

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

function create(): Recognition | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

export function useSpeech(onText: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  const callback = useRef(onText);
  useEffect(() => {
    callback.current = onText;
  });

  useEffect(() => {
    const instance = create();
    recognition.current = instance;
    // Known only in the browser, after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(Boolean(instance));
    if (!instance) return;
    instance.lang = "tr-TR";
    instance.interimResults = false;
    instance.continuous = true;
    instance.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      if (last?.isFinal) callback.current(last[0].transcript.trim());
    };
    instance.onend = () => setListening(false);
    instance.onerror = () => setListening(false);
    return () => instance.stop();
  }, []);

  const toggle = useCallback(() => {
    const instance = recognition.current;
    if (!instance) return;
    if (listening) instance.stop();
    else {
      instance.start();
      setListening(true);
    }
  }, [listening]);

  return { supported, listening, toggle };
}
