// lib/speech.test.ts – Unit tests for $0 Safari/Chrome browser speech helpers

import { describe, it, expect } from "vitest";
import {
  isNoveltyVoice,
  isSpeechInputSupported,
  isSpeechOutputSupported,
  pickNaturalVoice,
  prepareTextForSpeech,
  rankEnglishVoices,
  splitSpeechChunks,
} from "./speech";

describe("speech helpers", () => {
  it("normalizes symbols and abbreviations cleanly for natural speech", () => {
    const raw = "**Must Do**: Physics Lab → 2.5 h (8/10) — 75% load!\nStay focused.";
    const spoken = prepareTextForSpeech(raw);
    expect(spoken).toBe(
      "Must Do: Physics Lab, then 2.5 hours (8 out of 10), 75 percent load!. Stay focused."
    );
    expect(prepareTextForSpeech("Quick task — 1 h")).toBe("Quick task, 1 hour");
  });

  it("splits long text cleanly along sentence boundaries", () => {
    const text =
      "Good evening Deepak. You have 2 must-do tasks today. First finish Physics Lab due tomorrow. Second submit CPLT assignment on Friday. You are in control of your schedule.";
    const chunks = splitSpeechChunks(text, 85);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(85);
    }
  });

  it("filters out novelty/robotic macOS voices and duplicates while prioritizing natural voices", () => {
    expect(isNoveltyVoice("Zarvox")).toBe(true);
    expect(isNoveltyVoice("Albert")).toBe(true);
    expect(isNoveltyVoice("Samantha")).toBe(false);

    const voices = [
      { voiceURI: "zarvox", name: "Zarvox", lang: "en-US", localService: true },
      { voiceURI: "albert", name: "Albert", lang: "en-US", localService: true },
      { voiceURI: "rishi-1", name: "Rishi (English (India))", lang: "en-IN", localService: true },
      { voiceURI: "rishi-2", name: "Rishi (English (India))", lang: "en-IN", localService: true },
      { voiceURI: "samantha", name: "Samantha", lang: "en-US", localService: true },
      { voiceURI: "google-en", name: "Google UK English Female", lang: "en-GB", localService: false },
    ];

    const ranked = rankEnglishVoices(voices);
    expect(ranked.map((v) => v.name)).not.toContain("Zarvox");
    expect(ranked.map((v) => v.name)).not.toContain("Albert");
    // Duplicate Rishi collapsed to one
    expect(ranked.filter((v) => v.name.includes("Rishi"))).toHaveLength(1);
    // Natural Google voice ranks above plain local voices
    expect(ranked[0].name).toBe("Google UK English Female");
    expect(pickNaturalVoice(voices)).toBe(5);
  });

  it("reports false safely when running outside a browser window", () => {
    expect(isSpeechOutputSupported()).toBe(false);
    expect(isSpeechInputSupported()).toBe(false);
  });
});
