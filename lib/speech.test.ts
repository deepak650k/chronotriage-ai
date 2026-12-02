// lib/speech.test.ts – Unit tests for $0 browser speech helpers

import { describe, it, expect } from "vitest";
import {
  isSpeechInputSupported,
  isSpeechOutputSupported,
  pickNaturalVoice,
} from "./speech";

describe("speech helpers", () => {
  it("picks natural English voices cleanly over non-English voices", () => {
    const voices = [
      { lang: "fr-FR", name: "Thomas", localService: true },
      { lang: "en-US", name: "Albert", localService: true },
      { lang: "en-IN", name: "Rishi (Enhanced)", localService: true },
      { lang: "en-GB", name: "Daniel", localService: false },
    ];
    expect(pickNaturalVoice(voices)).toBe(2);
    expect(pickNaturalVoice([{ lang: "ja-JP", name: "Kyoko" }])).toBe(-1);
    expect(pickNaturalVoice([])).toBe(-1);
  });

  it("reports false safely when running outside a browser window", () => {
    expect(isSpeechOutputSupported()).toBe(false);
    expect(isSpeechInputSupported()).toBe(false);
  });
});
