import { describe, expect, it } from "vitest";
import { TestAdapter } from "./test";

describe("TestAdapter", () => {
  it("echoes non-streaming completions", async () => {
    const adapter = new TestAdapter();
    const res = await adapter.chatCompletion({
      model: "afaq-test/echo",
      messages: [{ role: "user", content: "hello horizons" }],
    });
    expect(res.choices[0]?.message.content).toContain("hello horizons");
    expect(res.usage?.estimated).toBe(true);
    expect(res.afaq?.backend).toBe("test");
  });

  it("streams chunks", async () => {
    const adapter = new TestAdapter();
    let content = "";
    for await (const chunk of adapter.streamChatCompletion({
      model: "afaq-test/echo",
      messages: [{ role: "user", content: "stream" }],
    })) {
      content += chunk.choices[0]?.delta.content ?? "";
    }
    expect(content).toContain("stream");
  });
});
