import { describe, expect, it } from "vite-plus/test";

import { GuestMessageId } from "@t3tools/contracts/baseSchemas";
import { ComposerContextId } from "@t3tools/contracts/composerContext";

import {
  applyPotetoModePrefix,
  readPotetoModeInvocation,
  resolveUserMessageDelivery,
  resolveUserMessageFileCards,
  resolveUserMessageGrouping,
  resolveUserMessagePresentation,
  withLiteralBareMarkers,
} from "./userMessage.ts";

describe("resolveUserMessageFileCards", () => {
  const file = {
    type: "file" as const,
    id: "report",
    name: "report.pdf",
    mimeType: "application/pdf",
    sizeBytes: 1024,
  };
  const record = {
    ...file,
    version: 1 as const,
    kind: "file" as const,
    contextId: ComposerContextId.make("report"),
    label: file.name,
    attachmentId: file.id,
  };
  const context = { version: 1 as const, records: [record] };
  const reference = "[report.pdf](t3-context://v1/file/report)";

  it("shows file cards for bare attachments and bound file references", () => {
    for (const text of ["", " \n", reference]) {
      expect(resolveUserMessageFileCards({ text, attachments: [file], context })).toEqual([file]);
    }
    expect(
      resolveUserMessageFileCards({
        text: `${reference}\n${reference}`,
        attachments: [file],
        context,
      }),
    ).toEqual([file]);
  });

  it("keeps words and unavailable or non-file references in the bubble", () => {
    for (const text of [
      `read ${reference}`,
      "[missing.pdf](t3-context://v1/file/missing)",
      "[report.pdf](t3-context://v1/mention/report)",
    ]) {
      expect(resolveUserMessageFileCards({ text, attachments: [file], context })).toBeNull();
    }
    expect(resolveUserMessageFileCards({ text: reference, attachments: [file] })).toBeNull();
    expect(
      resolveUserMessageFileCards({
        text: reference,
        attachments: [file],
        context: {
          version: 1,
          records: [
            {
              version: 1,
              kind: "file",
              contextId: record.contextId,
              label: file.name,
              payload: {},
            },
          ],
        },
      }),
    ).toBeNull();
    expect(
      resolveUserMessageFileCards({
        text: reference,
        attachments: [{ ...file, id: "other" }],
        context,
      }),
    ).toBeNull();
  });
});

describe("resolveUserMessagePresentation", () => {
  it("shows a guest's own words and name, not the attributed text the agent reads", () => {
    expect(
      resolveUserMessagePresentation({
        role: "user",
        createdBy: "user",
        text: "Message from guest Sam, sent by the owner:\n\nWhy?",
        context: {
          guest: {
            guestMessageId: GuestMessageId.make("guest-message:one"),
            name: "Sam",
            text: "Why?",
          },
        },
      }),
    ).toEqual({ text: "Why?", attribution: "guest", scheduledTaskId: undefined, guestName: "Sam" });
  });
});

describe("poteto mode prefix", () => {
  const invocation = "$pstack:poteto-mode";

  it("hides the injected prefix from the user's message", () => {
    const sent = applyPotetoModePrefix("Fix the flaky test", invocation);
    expect(sent).toBe("$pstack:poteto-mode\n\n\u2063Fix the flaky test");
    expect(resolveUserMessagePresentation({ role: "user", text: sent }).text).toBe(
      "Fix the flaky test",
    );
  });

  it("keeps a skill the user typed inline", () => {
    const text = "$pstack:poteto-mode do x";
    expect(resolveUserMessagePresentation({ role: "user", text }).text).toBe(text);
    expect(readPotetoModeInvocation(text)).toBeNull();
  });

  it("keeps a skill the user typed on its own line", () => {
    const text = "$pstack:poteto-mode\n\nFix the flaky test";
    expect(resolveUserMessagePresentation({ role: "user", text }).text).toBe(text);
    expect(readPotetoModeInvocation(text)).toBeNull();
  });

  it("is idempotent so a resend does not stack prefixes", () => {
    const sent = applyPotetoModePrefix("Ship it", invocation);
    expect(applyPotetoModePrefix(sent, invocation)).toBe(sent);
    expect(applyPotetoModePrefix(sent, "/poteto-mode")).toBe(sent);
  });

  it("leaves a leading slash command first", () => {
    expect(applyPotetoModePrefix("/compact", invocation)).toBe("/compact");
    expect(applyPotetoModePrefix("/review the diff", invocation)).toBe("/review the diff");
  });

  it("keeps Claude's ultrathink line on top and visible", () => {
    const sent = applyPotetoModePrefix("Ultrathink:\nRedesign the cache", invocation);
    expect(sent).toBe("Ultrathink:\n$pstack:poteto-mode\n\n\u2063Redesign the cache");
    expect(resolveUserMessagePresentation({ role: "user", text: sent }).text).toBe(
      "Ultrathink:\nRedesign the cache",
    );
    expect(readPotetoModeInvocation(sent)).toBe(invocation);
  });
});

describe("resolveUserMessageDelivery", () => {
  const steer = (status: "pending" | "completed") => ({
    role: "user",
    text: "steer",
    inputIntent: "steer" as const,
    projectedItem: { item: { status } },
  });

  it.each([
    { previous: "completed", label: { isSteer: true, state: "unread" } },
    { previous: "pending", label: null },
  ] as const)("labels an unread steer below a $previous one: $label", ({ previous, label }) => {
    const current = steer("pending");
    expect(
      resolveUserMessageDelivery({
        intent: current.inputIntent,
        status: current.projectedItem.item.status,
        continuesSteer: resolveUserMessageGrouping(current, steer(previous), undefined)
          .continuesSteer,
      }),
    ).toEqual(label);
  });
});

describe("withLiteralBareMarkers", () => {
  it("keeps an exclamation mark before a context link from turning it into an image", () => {
    const thread = "[Plan](t3-context://v1/thread/thread_1)";
    const image = "![shot](t3-context://v1/image/image_1)";
    expect(withLiteralBareMarkers(`!${thread}`)).toBe(`\\!${thread}`);
    const mixed = `Look!!${thread} ${image} \\!${thread} \`!${thread}\``;
    expect(withLiteralBareMarkers(mixed)).toBe(
      `Look!\\!${thread} ${image} \\!${thread} \`!${thread}\``,
    );
    const imageLink = "[shot](t3-context://v1/image/image_1)";
    expect(withLiteralBareMarkers(`!${imageLink}`, true)).toBe(`\\!${imageLink}`);
  });

  it.each([
    ["1.", "1\\."],
    ["-", "\\-"],
    ["##", "\\##"],
    [">", "\\>"],
    ["1.\r\n\n2)", "1\\.\r\n\n2\\)"],
  ])("keeps the typed marker of %j visible", (text, literal) => {
    expect(withLiteralBareMarkers(text)).toBe(literal);
  });

  it.each(["1. a\n2.", "# Title", "---"])("leaves %j as Markdown", (text) => {
    expect(withLiteralBareMarkers(text)).toBe(text);
  });
});
